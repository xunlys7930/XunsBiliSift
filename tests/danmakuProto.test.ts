import assert from "node:assert/strict";
import test from "node:test";
import { decodeDanmakuSeg } from "../src/shared/danmakuProto.ts";

function encodeVarint(value: number): number[] {
  const out: number[] = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
  return out;
}

function encodeStringField(fieldNumber: number, text: string): number[] {
  const utf8 = [...new TextEncoder().encode(text)];
  return [
    ...encodeVarint((fieldNumber << 3) | 2),
    ...encodeVarint(utf8.length),
    ...utf8
  ];
}

function encodeVarintField(fieldNumber: number, val: number): number[] {
  return [...encodeVarint((fieldNumber << 3) | 0), ...encodeVarint(val)];
}

function encodeDanmakuElem(params: {
  id: number;
  progressMs: number;
  mode?: number;
  midHash: string;
  content: string;
}): number[] {
  const inner = [
    ...encodeVarintField(1, params.id),
    ...encodeVarintField(2, params.progressMs),
    ...encodeVarintField(3, params.mode ?? 1),
    ...encodeStringField(6, params.midHash),
    ...encodeStringField(7, params.content)
  ];
  return [...encodeVarint((1 << 3) | 2), ...encodeVarint(inner.length), ...inner];
}

test("decodeDanmakuSeg decodes progressSec, midHash, and content while skipping unknown fields", () => {
  const packet = new Uint8Array([
    ...encodeDanmakuElem({
      id: 1001,
      progressMs: 75500,
      midHash: "abc123",
      content: "空降 02:30"
    }),
    ...encodeDanmakuElem({
      id: 1002,
      progressMs: 151000,
      midHash: "def456",
      content: "感谢指路"
    })
  ]);

  const items = decodeDanmakuSeg(packet);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    progressSec: 75.5,
    midHash: "abc123",
    content: "空降 02:30"
  });
  assert.deepEqual(items[1], {
    progressSec: 151,
    midHash: "def456",
    content: "感谢指路"
  });
});

test("decodeDanmakuSeg handles truncated bytes gracefully", () => {
  const valid = encodeDanmakuElem({
    id: 1,
    progressMs: 12000,
    midHash: "u1",
    content: "正常弹幕"
  });
  const truncated = new Uint8Array([...valid, 0x0a, 0x20, 0x10]);
  const items = decodeDanmakuSeg(truncated);
  assert.equal(items.length, 1);
  assert.equal(items[0].content, "正常弹幕");
});
