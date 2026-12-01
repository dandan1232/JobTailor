import { inflateRawSync } from "node:zlib";

const MAX_DOCX_BYTES = 5 * 1024 * 1024;
export const MAX_DOCX_XML_BYTES = 2 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 32 * 1024 * 1024;

export class DocxArchiveError extends Error {
  constructor(message: string, readonly status = 422) {
    super(message);
  }
}

type ArchiveEntry = { name: string; unpacked: number; method: number; data: Buffer };

function refuse(message: string, status?: number): never {
  throw new DocxArchiveError(message, status);
}

function isXmlPart(name: string) {
  return /\.(xml|rels)$/i.test(name);
}

// Check the ZIP directory and each entry's local data range before expanding it.
function checkArchive(buffer: Buffer) {
  if (buffer.length > MAX_DOCX_BYTES) refuse("原 Word 文件不能超过 5MB。", 413);
  let end = -1;
  for (let index = buffer.length - 22; index >= Math.max(0, buffer.length - 65_557); index--) {
    if (buffer.readUInt32LE(index) === 0x06054b50 && index + 22 + buffer.readUInt16LE(index + 20) === buffer.length) { end = index; break; }
  }
  if (end < 0 || buffer.readUInt16LE(end + 4) || buffer.readUInt16LE(end + 6)) refuse("无法读取这份 Word 文件。");
  const count = buffer.readUInt16LE(end + 10);
  const size = buffer.readUInt32LE(end + 12);
  let offset = buffer.readUInt32LE(end + 16);
  if (!count || count > 512 || buffer.readUInt16LE(end + 8) !== count || offset + size !== end) refuse("这份 Word 文件结构过于复杂或已经损坏。");
  let expanded = 0;
  const names = new Set<string>();
  const entries: ArchiveEntry[] = [];
  const directoryStart = offset;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || buffer.readUInt32LE(offset) !== 0x02014b50) refuse("这份 Word 文件已经损坏。");
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const packed = buffer.readUInt32LE(offset + 20);
    const unpacked = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const entryLength = 46 + nameLength + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
    if (offset + entryLength > end || flags & 1) refuse("不支持加密或目录损坏的 Word 文件。");
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (!name || name.includes("\0") || name.includes("\\") || name.startsWith("/") || name.split("/").includes("..") || names.has(name)) refuse("这份 Word 文件包含无法安全处理的路径。");
    names.add(name);
    expanded += unpacked;
    if (expanded > MAX_EXPANDED_BYTES || (isXmlPart(name) && unpacked > MAX_DOCX_XML_BYTES)) refuse("这份 Word 文件展开后的内容过大。", 413);
    const local = buffer.readUInt32LE(offset + 42);
    if (local + 30 > directoryStart || buffer.readUInt32LE(local) !== 0x04034b50 || buffer.readUInt16LE(local + 8) !== method || buffer.readUInt16LE(local + 6) & 1 || ![0, 8].includes(method)) refuse("这份 Word 文件的压缩结构暂不支持。");
    const localNameLength = buffer.readUInt16LE(local + 26);
    const dataStart = local + 30 + localNameLength + buffer.readUInt16LE(local + 28);
    if (dataStart + packed > directoryStart || buffer.subarray(local + 30, local + 30 + localNameLength).toString("utf8") !== name) refuse("这份 Word 文件的压缩目录与正文不一致。");
    entries.push({ name, unpacked, method, data: buffer.subarray(dataStart, dataStart + packed) });
    offset += entryLength;
  }
  if (offset !== end) refuse("这份 Word 文件的目录不完整。");
  return entries;
}

function readBounded(entry: ArchiveEntry, remaining: number) {
  const maximum = Math.min(remaining, isXmlPart(entry.name) ? MAX_DOCX_XML_BYTES : MAX_EXPANDED_BYTES);
  let bytes: Buffer;
  try {
    // The native inflater enforces the ceiling during decompression.
    bytes = entry.method === 0 ? entry.data : inflateRawSync(entry.data, { maxOutputLength: Math.max(1, maximum) });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") refuse("这份 Word 文件展开后的内容过大。", 413);
    return refuse("这份 Word 文件的压缩内容已损坏。");
  }
  if (bytes.length > maximum) refuse("这份 Word 文件展开后的内容过大。", 413);
  if (bytes.length !== entry.unpacked) refuse("这份 Word 文件的实际大小与压缩目录不一致。");
  return bytes;
}

export function readDocxArchive(buffer: Buffer) {
  const archive = new Map<string, Buffer>();
  let remaining = MAX_EXPANDED_BYTES;
  for (const entry of checkArchive(buffer)) {
    const bytes = readBounded(entry, remaining);
    remaining -= bytes.length;
    archive.set(entry.name, bytes);
  }
  return archive;
}
