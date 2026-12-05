import type { DanmakuItem } from "./skipTypes.ts";

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

function readVarint(
  bytes: Uint8Array,
  offset: number
): { value: number; next: number } | null {
  let result = 0;
  let multiplier = 1;
  let pos = offset;

  while (pos < bytes.length && pos - offset < 10) {
    const byte = bytes[pos++];
    result += (byte & 0x7f) * multiplier;
    if ((byte & 0x80) === 0) {
      return { value: result, next: pos };
    }
    multiplier *= 128;
  }

  return null;
}

function skipField(
  bytes: Uint8Array,
  wireType: number,
  offset: number
): number {
  switch (wireType) {
    case 0: {
      const res = readVarint(bytes, offset);
      return res ? res.next : bytes.length;
    }
    case 1:
      return Math.min(bytes.length, offset + 8);
    case 2: {
      const lenRes = readVarint(bytes, offset);
      if (!lenRes) return bytes.length;
      return Math.min(bytes.length, lenRes.next + lenRes.value);
    }
    case 5:
      return Math.min(bytes.length, offset + 4);
    default:
      return bytes.length;
  }
}

function decodeDanmakuElem(
  bytes: Uint8Array,
  start: number,
  end: number
): DanmakuItem | null {
  let pos = start;
  let progressMs = -1;
  let midHash = "";
  let content = "";

  while (pos < end) {
    const tagRes = readVarint(bytes, pos);
    if (!tagRes) break;
    pos = tagRes.next;

    const fieldNumber = tagRes.value >>> 3;
    const wireType = tagRes.value & 0x07;

    if (fieldNumber === 2 && wireType === 0) {
      const valRes = readVarint(bytes, pos);
      if (!valRes) break;
      progressMs = valRes.value;
      pos = valRes.next;
    } else if (fieldNumber === 6 && wireType === 2) {
      const lenRes = readVarint(bytes, pos);
      if (!lenRes) break;
      const strEnd = Math.min(end, lenRes.next + lenRes.value);
      midHash = utf8Decoder.decode(bytes.subarray(lenRes.next, strEnd));
      pos = strEnd;
    } else if (fieldNumber === 7 && wireType === 2) {
      const lenRes = readVarint(bytes, pos);
      if (!lenRes) break;
      const strEnd = Math.min(end, lenRes.next + lenRes.value);
      content = utf8Decoder.decode(bytes.subarray(lenRes.next, strEnd));
      pos = strEnd;
    } else {
      pos = skipField(bytes, wireType, pos);
    }
  }

  if (progressMs < 0 || !content) return null;
  return {
    progressSec: progressMs / 1000,
    content,
    midHash
  };
}

export function decodeDanmakuSeg(bytes: Uint8Array): DanmakuItem[] {
  const items: DanmakuItem[] = [];
  let pos = 0;

  while (pos < bytes.length) {
    const tagRes = readVarint(bytes, pos);
    if (!tagRes) break;
    pos = tagRes.next;

    const fieldNumber = tagRes.value >>> 3;
    const wireType = tagRes.value & 0x07;

    if (fieldNumber === 1 && wireType === 2) {
      const lenRes = readVarint(bytes, pos);
      if (!lenRes) break;
      const msgStart = lenRes.next;
      const msgEnd = Math.min(bytes.length, msgStart + lenRes.value);
      const elem = decodeDanmakuElem(bytes, msgStart, msgEnd);
      if (elem) items.push(elem);
      pos = msgEnd;
    } else {
      pos = skipField(bytes, wireType, pos);
    }
  }

  return items;
}
