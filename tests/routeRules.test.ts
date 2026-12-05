import assert from "node:assert/strict";
import test from "node:test";
import { isHomePathname, isVideoPathname } from "../src/shared/routeRules.ts";

test("isHomePathname matches root, index.html, and localized home paths", () => {
  assert.equal(isHomePathname("/"), true);
  assert.equal(isHomePathname("/index.html"), true);
  assert.equal(isHomePathname("/zh-Hans"), true);
  assert.equal(isHomePathname("/zh-Hans/"), true);
  assert.equal(isHomePathname("/zh-Hans/index.html"), true);
  assert.equal(isHomePathname("/zh-Hant"), true);
  assert.equal(isHomePathname("/zh-CN/"), true);
  assert.equal(isHomePathname("/en"), true);
  assert.equal(isHomePathname("/en/"), true);
  assert.equal(isHomePathname("/ja"), true);

  assert.equal(isHomePathname("/video/BV1xx"), false);
  assert.equal(isHomePathname("/anime"), false);
  assert.equal(isHomePathname("/", "search.bilibili.com"), false);
});

test("isVideoPathname identifies supported player routes", () => {
  assert.equal(isVideoPathname("/video/BV1vesS68Ea3/"), true);
  assert.equal(isVideoPathname("/bangumi/play/ep123"), true);
  assert.equal(isVideoPathname("/list/watchlater"), true);
  assert.equal(isVideoPathname("/festival/2026"), true);
  assert.equal(isVideoPathname("/zh-Hans"), false);
});
