import { findAddedResumeFacts } from "./resume-review";

const emailPattern = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,}(?![\w-])/giu;
// Recognize international prefixes, mainland mobile numbers and common landline formats.
const phonePattern = /(?<![\w@/.])(?:\+\d(?:[ ().-]*\d){7,14}|(?:86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}|(?:\(0\d{2,3}\)|0\d{2,3})[ -]?(?:\d{7,8}|\d{3,4}[ -]\d{4})|(?:\([2-9]\d{2}\)|[2-9]\d{2})[ .-]*\d{3}[ .-]\d{4})(?![\w@/]|[.-]\d)/g;
const chinesePlaceholder = "待(?:补充|填写|完善|确认|更新|补|填)";
const placeholderPattern = new RegExp([
  String.raw`(?<=[(\[【「『])[ \t]*${chinesePlaceholder}[^()[\]【】「」『』@\r\n]{0,60}(?=[)\]】」』])`,
  String.raw`^[ \t]*${chinesePlaceholder}[^@\r\n]{0,60}(?=\r?$)`,
  String.raw`${chinesePlaceholder}(?![\p{L}\p{N}])`,
  String.raw`(?<![\p{L}\p{N}_@./+-])(?:TODO|TBD|TBC)(?![\p{L}\p{N}_@/+-]|\.[\p{L}\p{N}])`,
].join("|"), "gimu");

function withoutContactDetails(text: string) {
  return text.replace(emailPattern, " ").replace(phonePattern, " ");
}

function normalizeText(text: string) {
  return text.normalize("NFKC").replace(/[‐‑‒–—−]/g, "-");
}

export function checkResumeBeforeApplying(originalText: string, content: string) {
  const normalized = normalizeText(content);
  const draft = withoutContactDetails(normalized);
  const placeholders = [...new Set((draft.match(placeholderPattern) ?? []).map((text) => text.trim().toUpperCase()))];
  const original = withoutContactDetails(normalizeText(originalText)).replace(placeholderPattern, " ");
  const additions = originalText.trim()
    ? findAddedResumeFacts(original, draft.replace(placeholderPattern, " "))
    : { addedNumbers: [], addedTerms: [] };

  return { hasContact: draft !== normalized, placeholders, ...additions };
}
