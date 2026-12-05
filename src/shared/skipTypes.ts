export type SkipCategory =
  | "sponsor"
  | "selfpromo"
  | "intro"
  | "outro"
  | "poi_highlight";

export type SkipBehavior = "auto" | "manual" | "show" | "off";

export type ConfidenceTier = "high" | "medium" | "low";

export type SegmentSource =
  | "local"
  | "upstream_sb"
  | "comment_desc"
  | "hybrid"
  | "danmaku"
  | "subtitle";

export interface SkipCategoryMeta {
  label: string;
  color: string;
}

export const SKIP_CATEGORY_META: Record<SkipCategory, SkipCategoryMeta> = {
  sponsor: { label: "恰饭广告", color: "#00d400" },
  selfpromo: { label: "无偿/自推", color: "#ffff00" },
  intro: { label: "片头/开场", color: "#00ffff" },
  outro: { label: "片尾/鸣谢", color: "#0202ed" },
  poi_highlight: { label: "精彩空降点", color: "#ff1684" }
};

export interface SkipSegment {
  id: string;
  start: number;
  end: number;
  category: SkipCategory;
  actionType: "skip" | "poi";
  confidence: ConfidenceTier;
  score: number;
  source: SegmentSource;
  label: string;
}

export interface DanmakuItem {
  progressSec: number;
  content: string;
  midHash: string;
}

export interface VideoViewPoint {
  from: number;
  to: number;
  content: string;
}

export interface VideoCommentItem {
  text: string;
  likes: number;
  isTop: boolean;
}

export interface SubtitleCue {
  from: number;
  to: number;
  content: string;
}

export interface VideoContextMeta {
  bvid: string;
  aid: string;
  cid: string;
  p: number;
  title: string;
  desc: string;
  duration: number;
  requestBvid?: string;
  requestP?: number;
}

export type UpstreamQueryStatus =
  | "idle"
  | "loading"
  | "found"
  | "empty"
  | "error";

export interface SkipRuntimeState {
  videoKey: string;
  bvid: string;
  cid: string;
  segments: SkipSegment[];
  danmakuCount: number;
  subtitleCueCount: number;
  youtubeId: string;
  upstreamStatus: UpstreamQueryStatus;
  upstreamSegmentCount: number;
  upstreamError: string;
}
