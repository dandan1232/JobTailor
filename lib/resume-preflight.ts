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

function withoutContactDetails(text: string, preserveOffsets = false) {
  const mask = (match: string) => preserveOffsets ? " ".repeat(match.length) : " ";
  return text.replace(emailPattern, mask).replace(phonePattern, mask);
}

function normalizeText(text: string) {
  return text.normalize("NFKC").replace(/[‐‑‒–—−]/g, "-");
}

export function findPreflightRange(content: string, example: string): [number, number] {
  if (!example) return [0, 0];
  const normalized = normalizeText(content);
  const draft = withoutContactDetails(normalized, true);
  // The placeholder button refers to the first real match, not a substring like TODO_today.
  const first = draft.matchAll(placeholderPattern).next().value;
  const placeholder = first?.[0].trim();
  const isPlaceholder = first && placeholder?.toUpperCase() === example;
  const start = isPlaceholder ? first.index + first[0].indexOf(placeholder) : draft.indexOf(example);
  if (start < 0) return [0, 0];
  const end = start + (isPlaceholder ? placeholder.length : example.length);
  if (normalized === content) return [start, end];

  // NFKC can expand or combine characters. Textarea offsets refer to the original UTF-16 text.
  let offset = 0;
  let from = 0;
  for (const { segment, index } of new Intl.Segmenter().segment(content)) {
    if (offset <= start) from = index;
    offset += normalizeText(segment).length;
    if (offset >= end) return [from, index + segment.length];
  }
  return [0, 0];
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
