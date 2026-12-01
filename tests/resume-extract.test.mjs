import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import PDFDocument from "pdfkit";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const route = {};
vm.runInNewContext(ts.transpileModule(readFileSync(join(root, "app/api/resume/extract/route.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, {
  exports: route, Buffer, File, Response, Uint8Array, console,
  require: (name) => name === "@/lib/api-protection"
    ? { withApiProtection: (request, _operation, handler) => handler(request) }
    : require(name),
});

async function uploadPdf(pdf) {
  const chunks = [];
  pdf.on("data", (chunk) => chunks.push(chunk));
  const completed = new Promise((resolve, reject) => {
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
  });
  pdf.end();
  const form = new FormData();
  form.append("file", new File([await completed], "resume.pdf", { type: "application/pdf" }));
  return route.POST(new Request("http://localhost/api/resume/extract", { method: "POST", body: form }));
}

test("real multipage PDF extraction preserves document footers without adding library page labels", async () => {
  const pages = [
    ["Alex Chen", "Software engineer building reliable order and payment services.", "Page 1 of 2"],
    ["Work Experience", "Example Company - maintained APIs and improved database query performance.", "Page 2 of 2"],
  ];
  const pdf = new PDFDocument({ size: "A4" });
  pages.forEach(([title, body, footer], index) => {
    if (index) pdf.addPage();
    pdf.font("Helvetica").fontSize(18).text(title, 72, 72);
    pdf.fontSize(11).text(body, 72, 110);
    pdf.fontSize(9).text(footer, 72, 740);
  });
  const response = await uploadPdf(pdf);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.filename, "resume.pdf");
  assert.equal(result.characters, result.text.length);
  assert.equal(result.text.replace(/\s/g, ""), pages.flat().join("").replace(/\s/g, ""));
  for (const line of pages.flat()) assert.ok(result.text.includes(line), `document text must remain: ${line}`);
  assert.doesNotMatch(result.text, /--\s*\d+\s+of\s+\d+\s*--/);
});

test("PDF upload refuses to truncate extracted text over 30000 characters", async () => {
  const pdf = new PDFDocument({ size: "A4" });
  pdf.font("Helvetica").fontSize(10).text("Maintained backend order services and documented their integration. ".repeat(480));
  const response = await uploadPdf(pdf);
  assert.equal(response.status, 413);
  const result = await response.json();
  assert.match(result.detail, /超过 30000 字/);
  assert.equal("text" in result, false);
});
