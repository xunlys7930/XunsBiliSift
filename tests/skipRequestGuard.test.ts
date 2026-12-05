import assert from "node:assert/strict";
import test from "node:test";
import {
  isBridgePayloadForCurrentVideo,
  isContextMatch,
  type VideoRequestContext
} from "../src/shared/skipRequestGuard.ts";

const baseCurrent: VideoRequestContext = {
  bvid: "BV1BBBBBBBBB",
  p: 2,
  cid: "2002",
  aid: "9002",
  youtubeId: "ytVideoBBBB",
  contextVersion: 3,
  upstreamReqSeq: 5
};

test("isContextMatch rejects late responses from video A after switching to video B", () => {
  assert.equal(
    isContextMatch(
      {
        bvid: "BV1AAAAAAAAA",
        p: 1,
        cid: "1001",
        youtubeId: "ytVideoAAAA",
        contextVersion: 1,
        upstreamReqSeq: 2
      },
      baseCurrent
    ),
    false
  );
});

test("isContextMatch rejects responses when only part P or YouTube ID or reqSeq changed", () => {
  assert.equal(
    isContextMatch(
      { ...baseCurrent, p: 1 },
      baseCurrent
    ),
    false
  );
  assert.equal(
    isContextMatch(
      { ...baseCurrent, youtubeId: "ytOldAAAAAA" },
      baseCurrent
    ),
    false
  );
  assert.equal(
    isContextMatch(
      { ...baseCurrent, upstreamReqSeq: 4 },
      baseCurrent
    ),
    false
  );
  assert.equal(
    isContextMatch(
      { ...baseCurrent, contextVersion: 2 },
      baseCurrent
    ),
    false
  );
});

test("isContextMatch accepts matching latest context", () => {
  assert.equal(
    isContextMatch(
      {
        bvid: "bv1bbbbbbbbb",
        p: 2,
        cid: "2002",
        youtubeId: "ytVideoBBBB",
        contextVersion: 3,
        upstreamReqSeq: 5
      },
      baseCurrent
    ),
    true
  );
});

test("isBridgePayloadForCurrentVideo drops late A payloads even when B cid is not yet resolved", () => {
  const justSwitchedToB = {
    urlBvid: "BV1BBBBBBBBB",
    urlP: 1,
    metaBvid: "BV1BBBBBBBBB",
    metaP: 1,
    metaCid: "",
    metaAid: ""
  };

  assert.equal(
    isBridgePayloadForCurrentVideo(
      {
        kind: "danmaku",
        oid: "1001",
        requestBvid: "BV1AAAAAAAAA",
        requestP: 1
      },
      justSwitchedToB
    ),
    false
  );

  assert.equal(
    isBridgePayloadForCurrentVideo(
      {
        kind: "view",
        bvid: "BV1AAAAAAAAA",
        requestBvid: "BV1AAAAAAAAA",
        requestP: 1
      },
      justSwitchedToB
    ),
    false
  );

  assert.equal(
    isBridgePayloadForCurrentVideo(
      {
        kind: "player",
        bvid: "BV1AAAAAAAAA",
        requestBvid: "BV1AAAAAAAAA",
        requestP: 1
      },
      justSwitchedToB
    ),
    false
  );

  assert.equal(
    isBridgePayloadForCurrentVideo(
      {
        kind: "reply",
        oid: "9001",
        requestBvid: "BV1AAAAAAAAA",
        requestP: 1
      },
      justSwitchedToB
    ),
    false
  );

  assert.equal(
    isBridgePayloadForCurrentVideo(
      {
        kind: "danmaku",
        oid: "2001",
        requestBvid: "BV1BBBBBBBBB",
        requestP: 1
      },
      justSwitchedToB
    ),
    true
  );
});
