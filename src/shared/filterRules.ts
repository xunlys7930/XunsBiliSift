import {
  CONTENT_TYPE_DEFINITIONS,
  type ContentTypeKey,
  type HelperSettings,
  type KeywordLogic
} from "./settings.ts";

export const CHARGE_LABEL_PATTERN =
  /(?:充电(?:专属|专享|限定|视频)|专属充电|需充电(?:后)?观看)/;

export interface BlockedUploader {
  uid: string;
  name: string;
}

export interface AdvancedVideoRules {
  titleKeywords: string[];
  titleLogic: KeywordLogic;
  uploaderKeywords: string[];
  uploaderLogic: KeywordLogic;
  blockedUploaders: BlockedUploader[];
  minDurationSeconds: number;
  maxDurationSeconds: number;
}

export interface RcmdItemClassification {
  isAd: boolean;
  isPromoted: boolean;
  isCharge: boolean;
  contentType: ContentTypeKey | null;
}

const CONTENT_TYPE_SETTING_BY_TYPE: Record<ContentTypeKey, keyof HelperSettings> =
  Object.fromEntries(
    CONTENT_TYPE_DEFINITIONS.map((def) => [def.type, def.settingKey])
  ) as Record<ContentTypeKey, keyof HelperSettings>;

const OGV_SEASON_TYPE_MAP: Record<number, ContentTypeKey> = {
  1: "bangumi",
  2: "movie",
  3: "documentary",
  4: "guochuang",
  5: "tv",
  7: "variety"
};

export function normalizeFilterText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function splitFilterEntries(value: unknown): string[] {
  return String(value ?? "")
    .split(/[\r\n,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function parseKeywordList(value: unknown): string[] {
  return [
    ...new Set(
      splitFilterEntries(value).map(normalizeFilterText).filter(Boolean)
    )
  ];
}

export function normalizeKeywordLogic(value: unknown): KeywordLogic {
  return value === "and" ? "and" : "or";
}

export function parseBlockedUploaders(value: unknown): BlockedUploader[] {
  const uploaders: BlockedUploader[] = [];
  const seen = new Set<string>();

  for (const rawValue of splitFilterEntries(value)) {
    const spaceUid = rawValue.match(/space\.bilibili\.com\/(\d+)/i)?.[1];
    const plainUid = rawValue.match(/^(?:uid\s*[:：]?\s*)?(\d+)$/i)?.[1];
    const uid = spaceUid || plainUid || "";
    const name = uid
      ? ""
      : normalizeFilterText(rawValue.replace(/^@/, ""));
    const key = uid ? `uid:${uid}` : `name:${name}`;
    if ((!uid && !name) || seen.has(key)) continue;
    seen.add(key);
    uploaders.push({ uid, name });
  }

  return uploaders;
}

export function buildAdvancedVideoRules(
  settings: Pick<
    HelperSettings,
    | "titleKeywords"
    | "titleKeywordLogic"
    | "uploaderKeywords"
    | "uploaderKeywordLogic"
    | "blockedUploaders"
    | "minVideoDuration"
    | "maxVideoDuration"
  >
): AdvancedVideoRules {
  let minDuration = Math.max(0, Number(settings.minVideoDuration) || 0);
  let maxDuration = Math.max(0, Number(settings.maxVideoDuration) || 0);
  if (minDuration > 0 && maxDuration > 0 && minDuration > maxDuration) {
    [minDuration, maxDuration] = [maxDuration, minDuration];
  }

  return {
    titleKeywords: parseKeywordList(settings.titleKeywords),
    titleLogic: normalizeKeywordLogic(settings.titleKeywordLogic),
    uploaderKeywords: parseKeywordList(settings.uploaderKeywords),
    uploaderLogic: normalizeKeywordLogic(settings.uploaderKeywordLogic),
    blockedUploaders: parseBlockedUploaders(settings.blockedUploaders),
    minDurationSeconds: minDuration * 60,
    maxDurationSeconds: maxDuration * 60
  };
}

export function hasAdvancedVideoFilters(
  settings: Pick<
    HelperSettings,
    | "titleKeywords"
    | "uploaderKeywords"
    | "blockedUploaders"
    | "minVideoDuration"
    | "maxVideoDuration"
  >
): boolean {
  return Boolean(
    String(settings.titleKeywords || "").trim() ||
      String(settings.uploaderKeywords || "").trim() ||
      String(settings.blockedUploaders || "").trim() ||
      Number(settings.minVideoDuration) > 0 ||
      Number(settings.maxVideoDuration) > 0
  );
}

export function hasContentTypeFilters(settings: HelperSettings): boolean {
  return CONTENT_TYPE_DEFINITIONS.some((def) => Boolean(settings[def.settingKey]));
}

export function matchesKeywordRule(
  text: string,
  keywords: string[],
  logic: KeywordLogic
): boolean {
  if (!keywords.length) return false;
  const normalizedText = normalizeFilterText(text);
  if (!normalizedText) return false;
  return logic === "and"
    ? keywords.every((keyword) => normalizedText.includes(keyword))
    : keywords.some((keyword) => normalizedText.includes(keyword));
}

export function parseDurationSeconds(value: unknown): number | null {
  const text = String(value ?? "");
  const tokens =
    text.match(/\d{1,3}:[0-5]\d:[0-5]\d|\d{1,4}:[0-5]\d/g) || [];

  for (const token of tokens) {
    const parts = token.split(":").map(Number);
    if (parts.some((part) => !Number.isFinite(part))) continue;
    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    }
  }

  return null;
}

export function resolveContentTypesFromLabel(
  rawLabel: unknown,
  fallbackToOther = false
): ContentTypeKey[] {
  const normalized = normalizeFilterText(rawLabel);
  if (!normalized) return [];

  const matched: ContentTypeKey[] = [];
  for (const def of CONTENT_TYPE_DEFINITIONS) {
    if (def.type === "other") continue;
    for (const alias of def.aliases) {
      const normalizedAlias = normalizeFilterText(alias);
      if (
        normalized === normalizedAlias ||
        normalized.includes(normalizedAlias)
      ) {
        if (!matched.includes(def.type)) {
          matched.push(def.type);
        }
        break;
      }
    }
  }

  if (matched.length === 0 && fallbackToOther) {
    matched.push("other");
  }

  return matched;
}

export function resolveContentTypeFromLabel(
  rawLabel: unknown,
  fallbackToOther = false
): ContentTypeKey | null {
  return resolveContentTypesFromLabel(rawLabel, fallbackToOther)[0] ?? null;
}

export function resolveContentTypeFromUrl(rawHref: unknown): ContentTypeKey | null {
  const href = String(rawHref ?? "").toLowerCase();
  if (!href) return null;

  if (href.includes("live.bilibili.com")) return "live";
  if (href.includes("/cheese/")) return "course";
  if (href.includes("manga.bilibili.com")) return "manga";
  if (href.includes("game.bilibili.com")) return "game";
  if (href.includes("/match/") || href.includes("bilibili.com/v/game/match")) {
    return "match";
  }
  if (href.includes("/bangumi/play/")) return "bangumi";

  return null;
}

export function isContentTypeHidden(
  settings: HelperSettings,
  type: ContentTypeKey | null
): boolean {
  if (!type) return false;
  const settingKey = CONTENT_TYPE_SETTING_BY_TYPE[type];
  return Boolean(settingKey && settings[settingKey]);
}

function getRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

export function classifyRcmdItem(
  item: Record<string, unknown>
): RcmdItemClassification {
  const goto = String(item.goto ?? "").toLowerCase();
  const uri = String(item.uri ?? "");
  const businessInfo = getRecord(item.business_info);
  const rcmdReason = getRecord(item.rcmd_reason);
  const badgeInfo = getRecord(item.badge_info);
  const ogvInfo = getRecord(item.ogv_info);

  const badgeText = String(badgeInfo?.text ?? item.badge ?? "");
  const reasonText = String(rcmdReason?.content ?? "");
  const adMark = String(businessInfo?.ad_mark ?? "");
  const hasCommercialLink = uri.includes("cm.bilibili.com");

  const isAd = Boolean(
    item.is_ad ||
      item.ad_info ||
      businessInfo?.is_ad ||
      goto === "ad" ||
      (hasCommercialLink &&
        (adMark.includes("广告") ||
          badgeText.includes("广告") ||
          reasonText.includes("广告")))
  );

  const isPromoted = Boolean(
    !isAd && (hasCommercialLink || (businessInfo && !businessInfo.is_upower))
  );

  const isCharge = Boolean(
    item.is_upower_exclusive ||
      item.upower_exclusive ||
      businessInfo?.is_upower ||
      CHARGE_LABEL_PATTERN.test(reasonText) ||
      CHARGE_LABEL_PATTERN.test(badgeText)
  );

  let contentType: ContentTypeKey | null = null;
  const seasonType = Number(ogvInfo?.season_type);
  if (Number.isFinite(seasonType) && seasonType in OGV_SEASON_TYPE_MAP) {
    contentType = OGV_SEASON_TYPE_MAP[seasonType];
  } else if (goto === "live") {
    contentType = "live";
  } else if (goto === "bangumi" || goto === "pgc") {
    contentType = "bangumi";
  } else if (goto === "cheese" || goto === "course") {
    contentType = "course";
  } else if (goto === "manga") {
    contentType = "manga";
  } else if (goto === "game") {
    contentType = "game";
  } else if (goto === "match") {
    contentType = "match";
  }

  if (!contentType) {
    contentType =
      resolveContentTypeFromUrl(uri) ||
      resolveContentTypeFromLabel(badgeText) ||
      resolveContentTypeFromLabel(reasonText);
  }

  if (
    !contentType &&
    goto &&
    !["av", "ad", "picture"].includes(goto)
  ) {
    contentType = "other";
  }

  return { isAd, isPromoted, isCharge, contentType };
}

export function shouldFilterRcmdItem(
  item: Record<string, unknown>,
  settings: HelperSettings,
  rules: AdvancedVideoRules = buildAdvancedVideoRules(settings)
): boolean {
  if (!settings.enabled) return false;

  const classification = classifyRcmdItem(item);
  if (settings.hideHomeAds && classification.isAd) return true;
  if (settings.hidePromotedVideos && classification.isPromoted) return true;
  if (settings.hideChargeVideos && classification.isCharge) return true;
  if (isContentTypeHidden(settings, classification.contentType)) return true;

  const title = String(item.title ?? "");
  if (
    rules.titleKeywords.length &&
    matchesKeywordRule(title, rules.titleKeywords, rules.titleLogic)
  ) {
    return true;
  }

  const owner = getRecord(item.owner);
  const ownerName = normalizeFilterText(owner?.name ?? "");
  const ownerMid = owner?.mid != null ? String(owner.mid) : "";
  const ownerSearchText = [ownerName, ownerMid].filter(Boolean).join(" ");

  if (
    rules.uploaderKeywords.length &&
    matchesKeywordRule(
      ownerSearchText,
      rules.uploaderKeywords,
      rules.uploaderLogic
    )
  ) {
    return true;
  }

  if (
    rules.blockedUploaders.some((blocked) =>
      blocked.uid ? blocked.uid === ownerMid : blocked.name === ownerName
    )
  ) {
    return true;
  }

  if (rules.minDurationSeconds > 0 || rules.maxDurationSeconds > 0) {
    const duration = Number(item.duration);
    if (Number.isFinite(duration) && duration > 0) {
      if (
        rules.minDurationSeconds > 0 &&
        duration < rules.minDurationSeconds
      ) {
        return true;
      }
      if (
        rules.maxDurationSeconds > 0 &&
        duration > rules.maxDurationSeconds
      ) {
        return true;
      }
    }
  }

  return false;
}

export function filterRcmdResponsePayload<T extends Record<string, unknown>>(
  payload: T,
  settings: HelperSettings
): { payload: T; removedCount: number } {
  if (!settings.enabled) return { payload, removedCount: 0 };

  const data = getRecord(payload?.data);
  if (!data) return { payload, removedCount: 0 };

  let removedCount = 0;
  const nextData: Record<string, unknown> = { ...data };
  const rules = buildAdvancedVideoRules(settings);

  if (Array.isArray(data.item)) {
    const filteredItems = data.item.filter((entry) => {
      const record = getRecord(entry);
      if (!record) return true;
      const blocked = shouldFilterRcmdItem(record, settings, rules);
      if (blocked) removedCount += 1;
      return !blocked;
    });
    nextData.item = filteredItems;
  }

  if (
    data.business_card &&
    (settings.hideHomeAds || settings.hidePromotedVideos)
  ) {
    nextData.business_card = null;
    removedCount += 1;
  }

  const floorInfo = getRecord(data.floor_info);
  if (floorInfo) {
    const floorTitle = String(floorInfo.name ?? floorInfo.title ?? "");
    const floorType = resolveContentTypeFromLabel(floorTitle, true);
    if (isContentTypeHidden(settings, floorType)) {
      nextData.floor_info = null;
      removedCount += 1;
    }
  }

  return {
    payload: {
      ...payload,
      data: nextData
    },
    removedCount
  };
}
