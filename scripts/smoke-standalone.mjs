import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const samplePdfText = "Example resume with experience maintaining order and payment services.";
const sampleChineseText = "维护订单系统并优化查询性能";
const port = process.env.PORT || "3000";
const origin = `http://127.0.0.1:${port}${process.env.NEXT_PUBLIC_BASE_PATH || ""}`;

function samplePdf() {
  const content = `BT /F1 12 Tf 72 720 Td (${samplePdfText}) Tj ET\n`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];
  // The fixture is ASCII, so string offsets are also byte offsets in the cross-reference table.
  let document = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = document.length;
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  return new Blob([
    document,
    `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}`,
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${document.length}\n%%EOF\n`,
  ], { type: "application/pdf" });
}

async function waitForServer(server) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error("The standalone server exited during startup.");
    }
    const health = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(1_000) }).catch(() => null);
    await health?.body?.cancel();
    if (health?.ok) return;
    await delay(250);
  }
  throw new Error("The standalone server did not become ready in 20 seconds.");
}

async function request(path, options, label) {
  let response;
  try {
    response = await fetch(`${origin}${path}`, { ...options, signal: AbortSignal.timeout(45_000) });
  } catch (error) {
    throw new Error(`${label} request did not complete.`, { cause: error });
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`${label} returned HTTP ${response.status}. ${detail}`);
  }
  return response;
}

async function extract(filename, file) {
  const form = new FormData();
  form.set("file", file, filename);
  const response = await request("/api/resume/extract", { method: "POST", body: form }, `Extracting ${filename}`);
  return (await response.json()).text;
}

const server = spawn(process.execPath, ["server.js"], {
  env: { ...process.env, HOSTNAME: "127.0.0.1", PORT: port, AI_BASE_URL: "", AI_API_KEY: "", AI_MODEL: "" },
  stdio: ["ignore", "inherit", "inherit"],
});

try {
  await waitForServer(server);
  const sample = await extract("sample.pdf", samplePdf());
  assert.ok(sample.replace(/\s+/g, " ").includes(samplePdfText), "The sample PDF text should survive extraction.");

  const exports = [
    { format: "pdf", type: "application/pdf", signature: "%PDF-" },
    { format: "docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", signature: "PK\x03\x04" },
  ];
  for (const { format, type, signature } of exports) {
    const response = await request("/api/resume/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: `示例用户\n\n工作经历\n${sampleChineseText}\n${samplePdfText}`, filename: "示例简历", format }),
    }, `Exporting ${format}`);
    assert.equal(response.headers.get("content-type"), type, `${format} should use the download media type.`);
    const file = await response.blob();
    const header = Buffer.from(await file.slice(0, signature.length).arrayBuffer()).toString("ascii");
    assert.equal(header, signature, `${format} should have the expected file signature.`);
    const extracted = await extract(`exported.${format}`, file);
    assert.ok(extracted.replace(/\s/g, "").includes(sampleChineseText), `${format} should preserve the Chinese text.`);
  }
  console.log("Resume checks passed for PDF extraction and Chinese PDF/DOCX export.");
} finally {
  server.kill();
}
