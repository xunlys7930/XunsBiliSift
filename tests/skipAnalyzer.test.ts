import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeDanmaku,
  analyzeTextSources,
  extractYouTubeVideoId,
  mergeAndResolveSegments
} from "../src/shared/skipAnalyzer.ts";
import type { DanmakuItem, SkipSegment } from "../src/shared/skipTypes.ts";

test("extractYouTubeVideoId supports watch, short, shorts URLs and plain 11-char IDs", () => {
  assert.equal(
    extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10"),
    "dQw4w9WgXcQ"
  );
  assert.equal(
    extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ"),
    "dQw4w9WgXcQ"
  );
  assert.equal(extractYouTubeVideoId("dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(extractYouTubeVideoId("invalid"), null);
});

test("analyzeDanmaku detects high-confidence sponsor segment with landing markers", () => {
  const danmakus: DanmakuItem[] = [
    { progressSec: 61, content: "猝不及防恰饭", midHash: "s1" },
    { progressSec: 62, content: "丝滑商单", midHash: "s2" },
    { progressSec: 65, content: "恰饭空降 02:15", midHash: "u1" },
    { progressSec: 67, content: "空降 02:15", midHash: "u2" },
    { progressSec: 70, content: "指路 02:16", midHash: "u3" },
    { progressSec: 73, content: "跳过广告 02:14", midHash: "u4" },
    { progressSec: 75, content: "正片 02:15", midHash: "u5" },
    { progressSec: 136, content: "感谢指路", midHash: "l1" },
    { progressSec: 137, content: "空降成功", midHash: "l2" },
    { progressSec: 138, content: "安全着陆", midHash: "l3" },
    ...Array.from({ length: 10 }, (_, idx) => ({
      progressSec: 150 + idx,
      content: "哈哈哈",
      midHash: `n${idx}`
    }))
  ];

  const segments = analyzeDanmaku({
    danmakus,
    duration: 600,
    commercialPrior: true,
    commentTargets: [135]
  });

  assert.equal(segments.length, 1);
  assert.equal(segments[0].category, "sponsor");
  assert.equal(segments[0].actionType, "skip");
  assert.equal(segments[0].confidence, "high");
  assert.ok(segments[0].start >= 58 && segments[0].start <= 68);
  assert.ok(segments[0].end >= 134 && segments[0].end <= 136);
});

test("analyzeDanmaku classifies hype highlights as poi_highlight instead of auto-skip", () => {
  const danmakus: DanmakuItem[] = [
    { progressSec: 20, content: "空降 03:00", midHash: "h1" },
    { progressSec: 22, content: "前方高能指路 03:00", midHash: "h2" },
    { progressSec: 24, content: "直接空降 03:01", midHash: "h3" },
    { progressSec: 180, content: "前方高能 awsl", midHash: "h4" },
    { progressSec: 181, content: "名场面笑死", midHash: "h5" },
    { progressSec: 182, content: "太强了神回", midHash: "h6" },
    ...Array.from({ length: 12 }, (_, idx) => ({
      progressSec: 200 + idx,
      content: "普通弹幕",
      midHash: `m${idx}`
    }))
  ];

  const segments = analyzeDanmaku({
    danmakus,
    duration: 600,
    commercialPrior: false,
    commentTargets: []
  });

  assert.equal(segments.length, 1);
  assert.equal(segments[0].category, "poi_highlight");
  assert.equal(segments[0].actionType, "poi");
});

test("analyzeDanmaku ignores backward jumps and overly long segments", () => {
  const danmakus: DanmakuItem[] = [
    { progressSec: 200, content: "空降 01:00", midHash: "b1" },
    { progressSec: 205, content: "空降 01:00", midHash: "b2" },
    { progressSec: 10, content: "恰饭空降 08:00", midHash: "l1" },
    { progressSec: 12, content: "恰饭空降 08:00", midHash: "l2" },
    ...Array.from({ length: 14 }, (_, idx) => ({
      progressSec: 50 + idx,
      content: "弹幕",
      midHash: `x${idx}`
    }))
  ];

  const segments = analyzeDanmaku({
    danmakus,
    duration: 600,
    commercialPrior: true,
    commentTargets: []
  });

  assert.equal(segments.length, 0);
});

test("analyzeTextSources extracts viewPoints and comment timelines and resolves priority", () => {
  const textRes = analyzeTextSources({
    desc: "本期为品牌推广，评论区置顶有专属优惠券",
    viewPoints: [{ from: 60, to: 140, content: "好物推荐恰饭" }],
    comments: [
      {
        text: "00:00 开场\n01:00 恰饭广告\n02:20 正片开始",
        likes: 200,
        isTop: true
      }
    ],
    duration: 500
  });

  assert.equal(textRes.commercialPrior, true);
  assert.ok(textRes.segments.length >= 1);

  const localSeg: SkipSegment = {
    id: "local_1",
    start: 62,
    end: 138,
    category: "sponsor",
    actionType: "skip",
    confidence: "high",
    score: 1,
    source: "local",
    label: "本地标记"
  };

  const merged = mergeAndResolveSegments([[localSeg], textRes.segments]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].category, "intro");
  assert.equal(merged[1].category, "sponsor");
  assert.equal(merged[1].source, "local");
});
