import { DOMParser } from "@xmldom/xmldom";
import { posix } from "node:path";
import { DocxArchiveError, MAX_DOCX_XML_BYTES, readDocxArchive } from "./docx-archive";

export { DocxArchiveError } from "./docx-archive";

export const WORD_NAMESPACE = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const STRICT_WORD_NAMESPACE = "http://purl.oclc.org/ooxml/wordprocessingml/main";
const COMPATIBILITY_NAMESPACE = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const RELATIONSHIPS_NAMESPACE = "http://schemas.openxmlformats.org/package/2006/relationships";
const hiddenContainers = new Set(["del", "moveFrom", "pPr", "rPr", "sectPr"]);

type Archive = ReturnType<typeof readDocxArchive>;
type ResumeParagraph = { element: Element; text: string; prefix: string; editable: boolean };

export function parseDocxXml(bytes: Buffer): Document {
  if (bytes.length > MAX_DOCX_XML_BYTES) throw new DocxArchiveError("这份 Word 文件展开后的内容过大。", 413);
  const encoding = bytes[0] === 0xff || (bytes[0] === 0x3c && bytes[1] === 0x00) ? "utf-16le"
    : bytes[0] === 0xfe || (bytes[0] === 0x00 && bytes[1] === 0x3c) ? "utf-16be" : "utf-8";
  const xml = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xml) || xml.includes("\0")) throw new DocxArchiveError("这份 Word 文件包含不支持的 XML 内容。");
  const invalid = () => { throw new DocxArchiveError("这份 Word 文件的 XML 格式不完整。"); };
  const document = new DOMParser({ errorHandler: { warning: invalid, error: invalid, fatalError: invalid } }).parseFromString(xml, "application/xml");
  if (!document.documentElement) invalid();
  return document;
}

function children(element: Element) {
  return Array.from(element.childNodes).filter((node): node is Element => node.nodeType === 1);
}

function visibleChildren(element: Element) {
  const elements = children(element);
  if (element.namespaceURI !== COMPATIBILITY_NAMESPACE || element.localName !== "AlternateContent") return elements;
  // Alternative branches often contain two representations of the same text box.
  const choice = elements.find((child) => child.localName === "Choice") ?? elements.find((child) => child.localName === "Fallback");
  return choice ? [choice] : [];
}

function relationships(archive: Archive, part: string) {
  const path = part ? posix.join(posix.dirname(part), "_rels", `${posix.basename(part)}.rels`) : "_rels/.rels";
  const bytes = archive.get(path);
  if (!bytes) return [];
  return Array.from(parseDocxXml(bytes).getElementsByTagNameNS(RELATIONSHIPS_NAMESPACE, "Relationship")).flatMap((element) => {
    const target = element.getAttribute("Target");
    if (!target || target.includes("\\") || element.getAttribute("TargetMode") === "External") return [];
    const located = target.startsWith("/") ? posix.normalize(target).slice(1) : posix.join(posix.dirname(part || "."), target);
    if (located === ".." || located.startsWith("../")) return [];
    return [{ id: element.getAttribute("Id"), type: element.getAttribute("Type")?.split("/").at(-1), path: located }];
  });
}

function child(element: Element | undefined, namespace: string, name: string) {
  return element && children(element).find((candidate) => candidate.namespaceURI === namespace && candidate.localName === name);
}

function bulletLevels(document: Document | null, namespace: string) {
  const levels = new Set<string>();
  if (!document?.documentElement) return levels;
  const numbering = children(document.documentElement).filter((element) => element.namespaceURI === namespace);
  const abstractLists = new Map(numbering.filter((element) => element.localName === "abstractNum")
    .map((element) => [element.getAttributeNS(namespace, "abstractNumId"), element]));
  for (const instance of numbering.filter((element) => element.localName === "num")) {
    const id = instance.getAttributeNS(namespace, "numId");
    const list = abstractLists.get(child(instance, namespace, "abstractNumId")?.getAttributeNS(namespace, "val") ?? null);
    if (!id || !list) continue;
    for (const level of children(list).filter((element) => element.localName === "lvl")) {
      const index = level.getAttributeNS(namespace, "ilvl");
      const override = children(instance).find((element) => element.localName === "lvlOverride" && element.getAttributeNS(namespace, "ilvl") === index);
      const format = child(child(override, namespace, "lvl") ?? level, namespace, "numFmt")?.getAttributeNS(namespace, "val");
      if (format === "bullet") levels.add(`${id}:${index}`);
    }
  }
  return levels;
}

export function isWordSoftBreak(element: Element, namespace: string) {
  const type = element.getAttributeNS(namespace, "type");
  const clear = element.getAttributeNS(namespace, "clear");
  return element.namespaceURI === namespace && (element.localName === "cr"
    || (element.localName === "br" && (!type || type === "textWrapping") && (!clear || clear === "none")));
}

export function wordParagraphText(element: Element, namespace = WORD_NAMESPACE) {
  function read(node: Element): string {
    if (node.namespaceURI === namespace) {
      if (hiddenContainers.has(node.localName) || node.localName === "p") return "";
      if (node.localName === "t") return node.textContent ?? "";
      if (node.localName === "tab") return "\t";
      if (node.localName === "br" || node.localName === "cr") return "\n";
      if (node.localName === "noBreakHyphen") return "‑";
    }
    return visibleChildren(node).map(read).join("");
  }
  return visibleChildren(element).map(read).join("");
}

function readParagraphs(container: Element, namespace: string, bullets: Set<string>, editable: boolean) {
  const paragraphs: ResumeParagraph[] = [];
  function visit(element: Element) {
    if (element.namespaceURI === namespace) {
      if (hiddenContainers.has(element.localName)) return;
      if (element.localName === "p") {
        const text = wordParagraphText(element, namespace);
        if (text.trim()) {
          const properties = child(child(element, namespace, "pPr"), namespace, "numPr");
          const numId = child(properties, namespace, "numId")?.getAttributeNS(namespace, "val");
          const level = child(properties, namespace, "ilvl")?.getAttributeNS(namespace, "val") ?? "0";
          paragraphs.push({ element, text, prefix: bullets.has(`${numId}:${level}`) ? "• " : "", editable });
        }
      }
    }
    for (const descendant of visibleChildren(element)) visit(descendant);
  }
  visit(container);
  return paragraphs;
}

export function readDocxResume(archive: Archive) {
  const documentPath = relationships(archive, "").find((part) => part.type === "officeDocument")?.path ?? "word/document.xml";
  const source = archive.get(documentPath);
  if (!source) throw new DocxArchiveError("这份 Word 文件没有可识别的正文。");
  const document = parseDocxXml(source);
  const namespace = document.documentElement.namespaceURI ?? "";
  const body = child(document.documentElement, namespace, "body");
  if (!body || ![WORD_NAMESPACE, STRICT_WORD_NAMESPACE].includes(namespace)) throw new DocxArchiveError("这份 Word 文件没有可识别的正文。");
  const bodyElement = body;
  const related = relationships(archive, documentPath);
  const numberingPath = related.find((part) => part.type === "numbering")?.path;
  const numbering = numberingPath ? archive.get(numberingPath) : undefined;
  const bullets = bulletLevels(numbering ? parseDocxXml(numbering) : null, namespace);

  function readMargin(kind: "header" | "footer") {
    const references = new Set(Array.from(bodyElement.getElementsByTagNameNS(namespace, `${kind}Reference`))
      .map((element) => Array.from(element.attributes).find((attribute) => attribute.namespaceURI?.endsWith("/relationships") && attribute.localName === "id")?.value));
    const paths = new Set(related.filter((part) => part.type === kind && part.id && references.has(part.id)).map((part) => part.path));
    const seen = new Set<string>();
    return [...paths].flatMap((path) => {
      const bytes = archive.get(path);
      if (!bytes) return [];
      const root = parseDocxXml(bytes).documentElement;
      const paragraphs = readParagraphs(root, namespace, bullets, false);
      const text = paragraphs.map(({ prefix, text }) => prefix + text).join("\n\n").trim();
      if (!text || seen.has(text)) return [];
      seen.add(text);
      return paragraphs;
    });
  }

  const bodyParagraphs = readParagraphs(body, namespace, bullets, true);
  // The first body paragraph is the opening line used for summary suggestions.
  const paragraphs = [...bodyParagraphs.slice(0, 1), ...readMargin("header"), ...bodyParagraphs.slice(1), ...readMargin("footer")];
  return { document, body: bodyParagraphs, paragraphs };
}

export function docxResumeText(resume: ReturnType<typeof readDocxResume>) {
  return resume.paragraphs.map(({ prefix, text }) => prefix + text)
    .join("\n\n");
}

export function extractDocxText(buffer: Buffer) {
  return docxResumeText(readDocxResume(readDocxArchive(buffer)));
}
