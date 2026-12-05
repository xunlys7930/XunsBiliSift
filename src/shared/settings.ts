import type { SkipBehavior, SkipSegment } from "./skipTypes.ts";

export type KeywordLogic = "or" | "and";

export type ContentTypeKey =
  | "live"
  | "bangumi"
  | "movie"
  | "tv"
  | "guochuang"
  | "variety"
  | "documentary"
  | "course"
  | "manga"
  | "match"
  | "game"
  | "other";

export type ContentTypeSettingKey =
  | "hideLiveContent"
  | "hideBangumiContent"
  | "hideMovieContent"
  | "hideTvContent"
  | "hideGuochuangContent"
  | "hideVarietyContent"
  | "hideDocumentaryContent"
  | "hideCourseContent"
  | "hideMangaContent"
  | "hideMatchContent"
  | "hideGameContent"
  | "hideOtherFloorContent";

export interface ContentTypeDefinition {
  settingKey: ContentTypeSettingKey;
  type: ContentTypeKey;
  label: string;
  aliases: readonly string[];
}

export const CONTENT_TYPE_DEFINITIONS: readonly ContentTypeDefinition[] = [
  { settingKey: "hideLiveContent", type: "live", label: "直播", aliases: ["直播", "直播中"] },
  { settingKey: "hideBangumiContent", type: "bangumi", label: "番剧", aliases: ["番剧", "连载动画"] },
  { settingKey: "hideMovieContent", type: "movie", label: "电影", aliases: ["电影"] },
  { settingKey: "hideTvContent", type: "tv", label: "电视剧", aliases: ["电视剧", "剧集"] },
  { settingKey: "hideGuochuangContent", type: "guochuang", label: "国创", aliases: ["国创", "国产动画"] },
  { settingKey: "hideVarietyContent", type: "variety", label: "综艺", aliases: ["综艺"] },
  {
    settingKey: "hideDocumentaryContent",
    type: "documentary",
    label: "纪录片",
    aliases: ["纪录片", "记录片"]
  },
  {
    settingKey: "hideCourseContent",
    type: "course",
    label: "课堂",
    aliases: ["课堂", "课程", "付费课程"]
  },
  { settingKey: "hideMangaContent", type: "manga", label: "漫画", aliases: ["漫画"] },
  {
    settingKey: "hideMatchContent",
    type: "match",
    label: "赛事",
    aliases: ["赛事", "电竞", "赛事直播"]
  },
  {
    settingKey: "hideGameContent",
    type: "game",
    label: "游戏",
    aliases: ["游戏", "小游戏", "游戏中心"]
  },
  {
    settingKey: "hideOtherFloorContent",
    type: "other",
    label: "其他推广",
    aliases: ["专题", "活动", "推广", "会员购", "专栏", "新歌"]
  }
] as const;

export interface HelperSettings {
  enabled: boolean;
  showFloatingPanel: boolean;
  rememberPlaybackRate: boolean;
  playbackRate: number;
  hideChargeVideos: boolean;
  hideHomeAds: boolean;
  hidePromotedVideos: boolean;
  hideSidebarAds: boolean;
  hideActivityBanners: boolean;
  hideAutoLoginModal: boolean;
  hideLiveContent: boolean;
  hideBangumiContent: boolean;
  hideMovieContent: boolean;
  hideTvContent: boolean;
  hideGuochuangContent: boolean;
  hideVarietyContent: boolean;
  hideDocumentaryContent: boolean;
  hideCourseContent: boolean;
  hideMangaContent: boolean;
  hideMatchContent: boolean;
  hideGameContent: boolean;
  hideOtherFloorContent: boolean;
  titleKeywords: string;
  titleKeywordLogic: KeywordLogic;
  uploaderKeywords: string;
  uploaderKeywordLogic: KeywordLogic;
  blockedUploaders: string;
  minVideoDuration: number;
  maxVideoDuration: number;
  panelCollapsed: boolean;
  enableAutoSkip: boolean;
  skipSponsorMode: SkipBehavior;
  skipSelfPromoMode: SkipBehavior;
  skipIntroMode: SkipBehavior;
  skipOutroMode: SkipBehavior;
  showPoiHighlight: boolean;
  enableUpstreamSB: boolean;
  enableSubtitleDetect: boolean;
  showSkipNotice: boolean;
}

export const DEFAULT_SETTINGS: HelperSettings = {
  enabled: true,
  showFloatingPanel: true,
  rememberPlaybackRate: true,
  playbackRate: 1,
  hideChargeVideos: true,
  hideHomeAds: true,
  hidePromotedVideos: true,
  hideSidebarAds: true,
  hideActivityBanners: true,
  hideAutoLoginModal: true,
  hideLiveContent: false,
  hideBangumiContent: false,
  hideMovieContent: false,
  hideTvContent: false,
  hideGuochuangContent: false,
  hideVarietyContent: false,
  hideDocumentaryContent: false,
  hideCourseContent: false,
  hideMangaContent: false,
  hideMatchContent: false,
  hideGameContent: false,
  hideOtherFloorContent: false,
  titleKeywords: "",
  titleKeywordLogic: "or",
  uploaderKeywords: "",
  uploaderKeywordLogic: "or",
  blockedUploaders: "",
  minVideoDuration: 0,
  maxVideoDuration: 0,
  panelCollapsed: false,
  enableAutoSkip: true,
  skipSponsorMode: "auto",
  skipSelfPromoMode: "manual",
  skipIntroMode: "manual",
  skipOutroMode: "manual",
  showPoiHighlight: true,
  enableUpstreamSB: true,
  enableSubtitleDetect: true,
  showSkipNotice: true
};

export const RATE_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3] as const;

export interface PanelPosition {
  x: number;
  y: number;
}

export interface LocalStorageSchema {
  panelPosition: PanelPosition | null;
  localSkipSegments: Record<string, SkipSegment[]>;
  youtubeBindings: Record<string, string>;
  savedSecondsTotal: number;
}

export const DEFAULT_LOCAL_STORAGE: LocalStorageSchema = {
  panelPosition: null,
  localSkipSegments: {},
  youtubeBindings: {},
  savedSecondsTotal: 0
};

export interface PageState {
  connected: boolean;
  isHomePage: boolean;
  isVideoPage: boolean;
  videoFound: boolean;
  currentTime: number;
  playbackRate: number;
  settings: HelperSettings;
}
