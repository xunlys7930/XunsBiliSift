export interface VideoRequestContext {
  bvid: string;
  p: number;
  cid: string;
  aid: string;
  youtubeId: string;
  contextVersion: number;
  upstreamReqSeq: number;
}

export interface ExpectedRequestContext {
  bvid: string;
  p: number;
  cid?: string;
  aid?: string;
  youtubeId?: string;
  contextVersion?: number;
  upstreamReqSeq?: number;
}

export function isContextMatch(
  expected: ExpectedRequestContext,
  current: VideoRequestContext
): boolean {
  if (
    expected.contextVersion !== undefined &&
    expected.contextVersion !== current.contextVersion
  ) {
    return false;
  }

  if (
    expected.upstreamReqSeq !== undefined &&
    expected.upstreamReqSeq !== current.upstreamReqSeq
  ) {
    return false;
  }

  if (expected.bvid) {
    if (!current.bvid) return false;
    if (expected.bvid.toLowerCase() !== current.bvid.toLowerCase()) {
      return false;
    }
  }

  if (expected.p !== current.p) {
    return false;
  }

  if (expected.cid && current.cid && expected.cid !== current.cid) {
    return false;
  }

  if (expected.aid && current.aid && expected.aid !== current.aid) {
    return false;
  }

  if (
    expected.youtubeId !== undefined &&
    expected.youtubeId !== current.youtubeId
  ) {
    return false;
  }

  return true;
}

export interface BridgePayloadDescriptor {
  kind: "view" | "danmaku" | "player" | "reply";
  requestBvid?: string;
  requestP?: number;
  bvid?: string;
  cid?: string;
  oid?: string;
}

export interface BridgeCurrentVideoState {
  urlBvid: string;
  urlP: number;
  metaBvid: string;
  metaP: number;
  metaCid: string;
  metaAid: string;
}

export function isBridgePayloadForCurrentVideo(
  payload: BridgePayloadDescriptor,
  current: BridgeCurrentVideoState
): boolean {
  const activeBvid = current.urlBvid || current.metaBvid;
  const activeP = current.urlP || current.metaP;

  if (
    payload.requestBvid &&
    activeBvid &&
    payload.requestBvid.toLowerCase() !== activeBvid.toLowerCase()
  ) {
    return false;
  }

  if (payload.requestP && activeP && payload.requestP !== activeP) {
    return false;
  }

  if (payload.kind === "view") {
    if (
      payload.bvid &&
      activeBvid &&
      payload.bvid.toLowerCase() !== activeBvid.toLowerCase()
    ) {
      return false;
    }
    return true;
  }

  if (payload.kind === "danmaku") {
    if (current.metaCid) {
      return Boolean(payload.oid && payload.oid === current.metaCid);
    }
    return Boolean(
      payload.requestBvid &&
        activeBvid &&
        payload.requestBvid.toLowerCase() === activeBvid.toLowerCase() &&
        payload.requestP === activeP
    );
  }

  if (payload.kind === "player") {
    if (
      payload.bvid &&
      activeBvid &&
      payload.bvid.toLowerCase() !== activeBvid.toLowerCase()
    ) {
      return false;
    }
    if (payload.cid && current.metaCid && payload.cid !== current.metaCid) {
      return false;
    }
    return true;
  }

  if (payload.kind === "reply") {
    if (payload.oid && current.metaAid && payload.oid !== current.metaAid) {
      return false;
    }
    return true;
  }

  return true;
}
