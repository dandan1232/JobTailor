import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import { Document, Footer, Header, Packer, Paragraph, TextRun } from "docx";

const require = createRequire(import.meta.url);
const sources = new Map();

function load(relative, from = import.meta.url) {
  const url = new URL(relative, from);
  if (sources.has(url.href)) return sources.get(url.href);
  const exports = {};
  sources.set(url.href, exports);
  const source = ts.transpileModule(readFileSync(url, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(source, {
    exports, Buffer, File, Response, Uint8Array, TextDecoder, console,
    require: (name) => {
      if (name === "@/lib/api-protection") return { withApiProtection: (request, _operation, handler) => handler(request) };
      if (name.startsWith("@/")) return load(`../${name.slice(2)}.ts`);
      if (name.startsWith("./")) return load(`${name}.ts`, url);
      return require(name);
    },
  });
  return exports;
}

const { POST } = load("../app/api/resume/extract/route.ts");
const paragraph = (text) => new Paragraph(text);

async function upload(sections) {
  const buffer = await Packer.toBuffer(new Document({ sections }));
  const form = new FormData();
  form.set("file", new File([buffer], "resume.docx"));
  const response = await POST(new Request("http://localhost/api/resume/extract", { method: "POST", body: form }));
  return { status: response.status, data: await response.json() };
}

test("DOCX upload keeps visible contact information, ordinary line breaks and bullet markers", async () => {
  const header = () => new Header({ children: [paragraph("alex@example.com | 139 0000 0000")] });
  const footer = () => new Footer({ children: [paragraph("https://example.com/portfolio")] });
  const result = await upload([
    {
      headers: { default: header() }, footers: { default: footer() },
      children: [
        new Paragraph({ children: [new TextRun("Alex Chen"), new TextRun({ break: 1, text: "Backend engineer" })] }),
        new Paragraph({ text: "Built order services.", bullet: { level: 0 } }),
      ],
    },
    { headers: { default: header() }, footers: { default: footer() }, children: [paragraph("Maintained PostgreSQL.")] },
  ]);
  assert.equal(result.status, 200);
  assert.equal(result.data.filename, "resume.docx");
  assert.equal(result.data.text, [
    "Alex Chen\nBackend engineer",
    "alex@example.com | 139 0000 0000",
    "• Built order services.",
    "Maintained PostgreSQL.",
    "https://example.com/portfolio",
  ].join("\n\n"));
  assert.equal(result.data.characters, result.data.text.length);
});

test("DOCX uploads accept the 30000-character boundary and reject longer text explicitly", async () => {
  const text = "a".repeat(29_999) + "Z";
  const accepted = await upload([{ children: [paragraph(text)] }]);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.text, text);

  const rejected = await upload([{ children: [paragraph(`${text}!`)] }]);
  assert.equal(rejected.status, 413);
  assert.match(rejected.data.detail, /超过 30000 字/);
  assert.equal("text" in rejected.data, false);
});
