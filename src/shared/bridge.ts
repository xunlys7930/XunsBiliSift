export const BRIDGE_EVENTS = {
  SETTINGS_SYNC: "xbs:settings-sync",
  ROUTE_CHANGE: "xbs:route-change",
  NETWORK_PAYLOAD: "xbs:network-payload",
  REQUEST_VIDEO_META: "xbs:request-video-meta",
  VIDEO_META: "xbs:video-meta",
  DANMAKU_SEG: "xbs:danmaku-seg",
  PLAYER_CHAPTERS: "xbs:player-chapters",
  PLAYER_SUBTITLES: "xbs:player-subtitles",
  REPLY_LIST: "xbs:reply-list"
} as const;

export const MAIN_WORLD_SETTINGS_KEY = "xbs_settings_snapshot";

export type NetworkPayloadKind = "view" | "player" | "danmaku";

export interface NetworkPayloadDetail {
  kind: NetworkPayloadKind;
  url: string;
}
