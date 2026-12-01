import { aiIsConfigured, analyzeResume, requestAiAnalysisStream } from "@/lib/analysis";
import { createAnalysisGrounding } from "@/lib/analysis-grounding";
import { AnalysisSseDecoder } from "@/lib/analysis-stream";
import { MAX_LOCAL_SUMMARY_ITEMS } from "@/lib/analysis-validation";
import { readJsonObject, validText, withApiProtection } from "@/lib/api-protection";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const purpose = new URL(request.url).searchParams.get("purpose") === "draft" ? "draft" : "initial";
  const useAi = aiIsConfigured();
  const operation = purpose === "draft"
    ? (useAi ? "analyzeDraft" : "localAnalyzeDraft")
    : (useAi ? "analyze" : "localAnalyze");
  return withApiProtection(request, operation, async (request) => {
    const body = await readJsonObject(request);
    if (!validText(body.resume_text, purpose === "draft" ? 60_000 : 30_000) || (purpose === "initial" && body.resume_text.trim().length < 40)) {
      return Response.json({
        detail: purpose === "draft" ? "草稿正文不能为空，且不能超过 60000 个字符。" : "简历文本长度必须在 40 到 30000 个字符之间",
      }, { status: 422 });
    }
    if (!validText(body.job_description, 20_000) || body.job_description.trim().length < 30) return Response.json({ detail: "职位描述长度必须在 30 到 20000 个字符之间" }, { status: 422 });
  try {
    const resumeText = body.resume_text.trim();
    const jobDescription = body.job_description.trim();

    if (!useAi) {
      const { revisions, ...summary } = analyzeResume(resumeText, jobDescription, purpose);
      const requirementsCount = summary.requirements.length;
      if (requirementsCount > MAX_LOCAL_SUMMARY_ITEMS) {
        summary.requirements = summary.requirements.slice(0, MAX_LOCAL_SUMMARY_ITEMS);
        const displayNote = `共识别 ${requirementsCount} 项岗位要求，当前展示前 ${MAX_LOCAL_SUMMARY_ITEMS} 项，必需要求优先。`;
        summary.scope_note = summary.scope_note ? `${summary.scope_note} ${displayNote}` : displayNote;
      }
      const events = [
        JSON.stringify({ type: "summary", data: purpose === "draft" ? summary : { ...summary, revisions: [] } }),
        ...revisions.map((revision) => JSON.stringify({ type: "revision", data: revision })),
        JSON.stringify({ type: "done" }),
      ];
      return new Response(`${events.join("\n")}\n`, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8" } });
    }

    const modelController = new AbortController();
    const upstream = await requestAiAnalysisStream(resumeText, jobDescription, AbortSignal.any([request.signal, modelController.signal]), purpose);
    if (!upstream?.body) throw new Error("模型没有返回可读取的数据流。");
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    const ground = createAnalysisGrounding(resumeText, purpose);
    const sseDecoder = new AnalysisSseDecoder((event) => purpose === "draft" && event.type === "revision" ? null : ground(event));
    const reader = upstream.body.getReader();
    let cancelled = false;
    let receivedBytes = 0;

    const stream = new ReadableStream({
      async start(controller) {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            receivedBytes += value.byteLength;
            if (receivedBytes > 512 * 1024) throw new Error("模型返回内容过长，请缩短输入后重试。");
            const text = decoder.decode(value, { stream: true });
            for (const row of sseDecoder.push(text)) controller.enqueue(encoder.encode(`${row}\n`));
          }
          const tail = decoder.decode();
          for (const row of [...sseDecoder.push(tail), ...sseDecoder.finish()]) controller.enqueue(encoder.encode(`${row}\n`));
          controller.enqueue(encoder.encode(`${JSON.stringify({ type: "done" })}\n`));
        } catch (error) {
          modelController.abort(error);
          await reader.cancel(error).catch(() => {});
          if (!cancelled) controller.enqueue(encoder.encode(`${JSON.stringify({ type: "error", detail: error instanceof Error ? error.message : "流式分析失败" })}\n`));
        } finally {
          if (!cancelled) controller.close();
          reader.releaseLock();
        }
      },
      async cancel(reason) {
        cancelled = true;
        modelController.abort(reason);
        await reader.cancel(reason);
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return Response.json({ detail: error instanceof Error ? error.message : "分析服务暂时不可用" }, { status: 502 });
  }
  });
}
