import { inflateRawSync } from "node:zlib";
import { extractTemplateVariables } from "./document-template-studio-shared";

export * from "./document-template-studio-shared";

export function extractDocxText(bytes: Uint8Array): string {
  const buffer = Buffer.from(bytes);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return "";

  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  const cdEntries = buffer.readUInt16LE(eocdOffset + 10);
  let cursor = cdOffset;

  for (let idx = 0; idx < cdEntries && cursor + 46 <= buffer.length; idx += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) break;
    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    const fileName = buffer.toString("utf8", cursor + 46, cursor + 46 + nameLen);
    cursor += 46 + nameLen + extraLen + commentLen;

    if (fileName === "word/document.xml") {
      if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) return "";
      const lNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
      const xmlBytes = compressionMethod === 8 ? inflateRawSync(compressed) : compressionMethod === 0 ? compressed : null;
      if (!xmlBytes) return "";
      return xmlBytes
        .toString("utf8")
        .replace(/<\/w:p>/g, "\n\n")
        .replace(/<w:br\s*\/>/g, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    }
  }
  return "";
}

export function extractDocxVariables(bytes: Uint8Array): string[] {
  return extractTemplateVariables(extractDocxText(bytes));
}
