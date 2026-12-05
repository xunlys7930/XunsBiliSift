import assert from "node:assert/strict";
import test from "node:test";
import type { SubtitleCue } from "../src/shared/skipTypes.ts";
import {
  analyzeSubtitles,
  selectBestSubtitleUrl
} from "../src/shared/subtitleAnalyzer.ts";

test("selectBestSubtitleUrl prefers manual Chinese subtitle over AI Chinese and normalizes protocol", () => {
  const url = selectBestSubtitleUrl([
    { lan: "en", subtitle_url: "//aisubtitle.hdslb.com/en.json" },
    { lan: "ai-zh", subtitle_url: "//aisubtitle.hdslb.com/ai.json" },
    { lan: "zh-CN", subtitle_url: "//aisubtitle.hdslb.com/zh.json" }
  ]);
  assert.equal(url, "https://aisubtitle.hdslb.com/zh.json");

  const aiOnly = selectBestSubtitleUrl([
    { lan: "ai-zh", subtitle_url: "//aisubtitle.hdslb.com/ai.json" }
  ]);
  assert.equal(aiOnly, "https://aisubtitle.hdslb.com/ai.json");
});

test("analyzeSubtitles caps single-source subtitle segments at medium confidence to avoid false auto-skip", () => {
  const cues: SubtitleCue[] = [
    { from: 10, to: 15, content: "大家好欢迎来到本期评测" },
    { from: 60, to: 65, content: "非常感谢某品牌对本期视频的大力支持" },
    { from: 66, to: 72, content: "点击下方评论区置顶链接即可领取专属优惠券" },
    { from: 73, to: 79, content: "现在下单立减五十还有买一送一活动" },
    { from: 140, to: 146, content: "好了我们回到正片继续测试" }
  ];

  const medRes = analyzeSubtitles({
    cues,
    duration: 500,
    commercialPrior: false
  });
  assert.equal(medRes.length, 1);
  assert.equal(medRes[0].category, "sponsor");
  assert.equal(medRes[0].confidence, "medium");
  assert.equal(medRes[0].source, "subtitle");

  const priorRes = analyzeSubtitles({
    cues,
    duration: 500,
    commercialPrior: true
  });
  assert.equal(priorRes.length, 1);
  assert.equal(priorRes[0].confidence, "medium");
  assert.ok(priorRes[0].score > medRes[0].score);
});

test("analyzeSubtitles ignores normal review dialogue without strong ad conversion signals", () => {
  const cues: SubtitleCue[] = [
    { from: 20, to: 26, content: "这台手机现在的价格还是很有优惠的" },
    { from: 90, to: 96, content: "屏幕素质我也很推荐大家去线下看看" },
    { from: 180, to: 186, content: "总体来说性价比很高" }
  ];

  const res = analyzeSubtitles({
    cues,
    duration: 400,
    commercialPrior: false
  });
  assert.equal(res.length, 0);
});
