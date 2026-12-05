import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAdvancedVideoRules,
  classifyRcmdItem,
  filterRcmdResponsePayload,
  matchesKeywordRule,
  parseBlockedUploaders,
  parseDurationSeconds,
  resolveContentTypeFromLabel,
  resolveContentTypeFromUrl,
  resolveContentTypesFromLabel,
  shouldFilterRcmdItem
} from "../src/shared/filterRules.ts";
import { DEFAULT_SETTINGS } from "../src/shared/settings.ts";

test("resolveContentTypeFromLabel maps 11 known categories and aliases", () => {
  assert.equal(resolveContentTypeFromLabel("直播"), "live");
  assert.equal(resolveContentTypeFromLabel("直播中"), "live");
  assert.equal(resolveContentTypeFromLabel("纪录片"), "documentary");
  assert.equal(resolveContentTypeFromLabel("记录片"), "documentary");
  assert.equal(resolveContentTypeFromLabel("课堂"), "course");
  assert.equal(resolveContentTypeFromLabel("付费课程"), "course");
  assert.equal(resolveContentTypeFromLabel("漫画"), "manga");
  assert.equal(resolveContentTypeFromLabel("赛事"), "match");
  assert.equal(resolveContentTypeFromLabel("小游戏"), "game");
  assert.equal(resolveContentTypeFromLabel("未知分区", false), null);
  assert.equal(resolveContentTypeFromLabel("未知分区", true), "other");
});

test("resolveContentTypesFromLabel extracts multiple matching categories", () => {
  assert.deepEqual(resolveContentTypesFromLabel("游戏赛事"), ["match", "game"]);
  assert.deepEqual(resolveContentTypesFromLabel("直播中"), ["live"]);
  assert.deepEqual(resolveContentTypesFromLabel("未知分区", true), ["other"]);
});

test("resolveContentTypeFromUrl identifies special Bilibili domains and paths", () => {
  assert.equal(resolveContentTypeFromUrl("https://live.bilibili.com/12345"), "live");
  assert.equal(resolveContentTypeFromUrl("https://www.bilibili.com/cheese/play/ss100"), "course");
  assert.equal(resolveContentTypeFromUrl("https://manga.bilibili.com/detail/mc123"), "manga");
  assert.equal(resolveContentTypeFromUrl("https://game.bilibili.com/test"), "game");
  assert.equal(resolveContentTypeFromUrl("https://www.bilibili.com/match/home"), "match");
  assert.equal(resolveContentTypeFromUrl("https://www.bilibili.com/video/BV1xx"), null);
});

test("parseBlockedUploaders supports space URLs, UID prefixes, and names", () => {
  const result = parseBlockedUploaders(
    "https://space.bilibili.com/123456\nUID: 654321, @测试UP主; 654321"
  );
  assert.deepEqual(result, [
    { uid: "123456", name: "" },
    { uid: "654321", name: "" },
    { uid: "", name: "测试up主" }
  ]);
});

test("matchesKeywordRule handles OR and AND logic", () => {
  assert.equal(matchesKeywordRule("AI 编程实战教程", ["ai", "做饭"], "or"), true);
  assert.equal(matchesKeywordRule("AI 编程实战教程", ["ai", "做饭"], "and"), false);
  assert.equal(matchesKeywordRule("AI 编程实战教程", ["ai", "编程"], "and"), true);
});

test("parseDurationSeconds parses mm:ss and hh:mm:ss", () => {
  assert.equal(parseDurationSeconds("12:34"), 754);
  assert.equal(parseDurationSeconds("01:02:03"), 3723);
  assert.equal(parseDurationSeconds("无效文本"), null);
});

test("classifyRcmdItem and filterRcmdResponsePayload filter ads, categories, and duration", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    hideHomeAds: true,
    hidePromotedVideos: true,
    hideChargeVideos: true,
    hideCourseContent: true,
    hideDocumentaryContent: true,
    hideOtherFloorContent: true,
    titleKeywords: "标题党",
    minVideoDuration: 2,
    maxVideoDuration: 10
  };

  const payload = {
    code: 0,
    data: {
      business_card: { id: 1 },
      floor_info: { name: "专栏精选" },
      item: [
        {
          id: 1,
          goto: "av",
          title: "正常技术分享",
          duration: 300,
          owner: { mid: 1001, name: "正常UP" }
        },
        {
          id: 2,
          goto: "ad",
          is_ad: true,
          title: "商业广告",
          duration: 30,
          owner: { mid: 1002, name: "广告商" }
        },
        {
          id: 3,
          goto: "av",
          uri: "https://cm.bilibili.com/cm/api/fees/pc",
          title: "小火箭推广视频",
          duration: 240,
          owner: { mid: 1003, name: "推广UP" }
        },
        {
          id: 4,
          goto: "av",
          is_upower_exclusive: true,
          title: "充电专属内容",
          duration: 300,
          owner: { mid: 1004, name: "充电UP" }
        },
        {
          id: 5,
          goto: "cheese",
          title: "付费课堂",
          duration: 600,
          owner: { mid: 1005, name: "讲师" }
        },
        {
          id: 6,
          goto: "ogv",
          ogv_info: { season_type: 3 },
          title: "自然纪录片",
          duration: 300,
          owner: { mid: 1006, name: "纪录片" }
        },
        {
          id: 7,
          goto: "av",
          title: "震惊！标题党视频",
          duration: 300,
          owner: { mid: 1007, name: "普通UP" }
        },
        {
          id: 8,
          goto: "av",
          title: "太短的视频",
          duration: 45,
          owner: { mid: 1008, name: "普通UP" }
        }
      ]
    }
  };

  assert.equal(classifyRcmdItem(payload.data.item[5]).contentType, "documentary");

  const rules = buildAdvancedVideoRules(settings);
  assert.equal(shouldFilterRcmdItem(payload.data.item[0], settings, rules), false);
  assert.equal(shouldFilterRcmdItem(payload.data.item[1], settings, rules), true);

  const { payload: filtered, removedCount } = filterRcmdResponsePayload(
    payload,
    settings
  );
  assert.equal(filtered.data.business_card, null);
  assert.equal(filtered.data.floor_info, null);
  assert.equal(filtered.data.item.length, 1);
  assert.equal(filtered.data.item[0].id, 1);
  assert.equal(removedCount, 9);
});

test("DEFAULT_SETTINGS provides conservative non-intrusive factory defaults", () => {
  assert.equal(DEFAULT_SETTINGS.hideHomeAds, true);
  assert.equal(DEFAULT_SETTINGS.hidePromotedVideos, true);
  assert.equal(DEFAULT_SETTINGS.hideSidebarAds, true);
  assert.equal(DEFAULT_SETTINGS.hideChargeVideos, false);
  assert.equal(DEFAULT_SETTINGS.hideActivityBanners, false);
  assert.equal(DEFAULT_SETTINGS.hideAutoLoginModal, false);
  assert.equal(DEFAULT_SETTINGS.enableAutoSkip, true);
  assert.equal(DEFAULT_SETTINGS.skipSponsorMode, "auto");
  assert.equal(DEFAULT_SETTINGS.skipSelfPromoMode, "show");
  assert.equal(DEFAULT_SETTINGS.skipIntroMode, "show");
  assert.equal(DEFAULT_SETTINGS.skipOutroMode, "show");
  assert.equal(DEFAULT_SETTINGS.showPoiHighlight, true);
  assert.equal(DEFAULT_SETTINGS.enableSubtitleDetect, true);
});
