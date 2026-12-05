import {
  CHARGE_LABEL_PATTERN,
  type AdvancedVideoRules,
  buildAdvancedVideoRules,
  hasAdvancedVideoFilters,
  hasContentTypeFilters,
  isContentTypeHidden,
  matchesKeywordRule,
  normalizeFilterText,
  parseDurationSeconds,
  resolveContentTypeFromUrl,
  resolveContentTypesFromLabel
} from "../../shared/filterRules.ts";
import type { ContentTypeKey, HelperSettings } from "../../shared/settings.ts";
import { isPureSkeletonCard } from "./homeRefill.ts";

export const ROOT_ID = "bili-helper-root";

const CHARGE_CARD_SELECTOR = [
  ".bili-video-card",
  ".video-page-card-small",
  ".video-page-special-card-small",
  ".feed-card",
  ".bili-dyn-card-video",
  ".video-list-item",
  ".video-item",
  ".small-item",
  ".rank-item",
  ".card-box",
  "li"
].join(",");

const FILTERABLE_VIDEO_CARD_SELECTOR = [
  ".bili-video-card",
  ".video-page-card-small",
  ".video-page-special-card-small",
  ".feed-card",
  ".bili-feed-card",
  ".bili-dyn-card-video",
  ".bili-dyn-list__item",
  ".video-list-item",
  ".video-item",
  ".small-item",
  ".rank-item",
  ".card-box",
  ".floor-single-card"
].join(",");

const HOME_GRID_CONTAINER_SELECTORS = [
  ".recommended-container_floor-aside .container",
  ".feed2 .container",
  ".video-list"
];

export function filtersNeedScanning(
  settings: HelperSettings,
  isVideoPage: boolean
): boolean {
  if (!settings.enabled) return false;
  return (
    settings.hideChargeVideos ||
    settings.hideHomeAds ||
    settings.hidePromotedVideos ||
    hasAdvancedVideoFilters(settings) ||
    hasContentTypeFilters(settings) ||
    (isVideoPage && (settings.hideSidebarAds || settings.hideActivityBanners))
  );
}

function hasVideoLink(element: Element): boolean {
  return Boolean(
    element.matches?.('a[href*="/video/"], a[href*="/bangumi/play/"]') ||
      element.querySelector?.('a[href*="/video/"], a[href*="/bangumi/play/"]')
  );
}

function collectCards(scope: ParentNode, selector: string): Set<Element> {
  const cards = new Set<Element>();
  if (scope instanceof Element) {
    if (scope.matches(selector)) cards.add(scope);
    const ownerCard = scope.closest(selector);
    if (ownerCard) cards.add(ownerCard);
  }
  scope.querySelectorAll?.(selector).forEach((card) => cards.add(card));
  return cards;
}

function isExplicitHomeListContainer(element: Element | null): boolean {
  if (!element) return false;
  for (const selector of HOME_GRID_CONTAINER_SELECTORS) {
    if (element.matches(selector)) return true;
  }
  return false;
}

export function getFilterContainer(card: Element): Element {
  const dynItem = card.closest(".bili-dyn-list__item");
  if (dynItem) return dynItem;

  let current: Element | null = card;
  let depth = 0;
  while (current && current.parentElement && depth < 5) {
    const parent: Element = current.parentElement;
    if (isExplicitHomeListContainer(parent)) {
      return current;
    }
    current = parent;
    depth += 1;
  }

  return (
    card.closest(".feed-card") ||
    card.closest(".bili-feed-card") ||
    card.closest(".floor-single-card") ||
    card
  );
}

function clearCardMarker(card: Element, attributeName: string): void {
  card.removeAttribute(attributeName);
  const container = getFilterContainer(card);
  if (container !== card) container.removeAttribute(attributeName);
  card.closest(".bili-feed-card")?.removeAttribute(attributeName);
  card.closest(".feed-card")?.removeAttribute(attributeName);
}

function cardHasChargeLabel(card: Element): boolean {
  const visibleText = (card.textContent || "").replace(/\s+/g, "");
  if (CHARGE_LABEL_PATTERN.test(visibleText)) return true;

  const indicator = card.querySelector(
    '[title*="充电"], [aria-label*="充电"], img[alt*="充电"]'
  );
  if (!indicator) return false;

  const hint = [
    indicator.getAttribute("title"),
    indicator.getAttribute("aria-label"),
    indicator.getAttribute("alt")
  ]
    .filter(Boolean)
    .join("")
    .replace(/\s+/g, "");
  return CHARGE_LABEL_PATTERN.test(hint);
}

function markChargeCards(scope: ParentNode): void {
  for (const card of collectCards(scope, CHARGE_CARD_SELECTOR)) {
    const container = getFilterContainer(card);
    clearCardMarker(card, "data-bili-helper-charge-video");
    if (
      card.closest(`#${ROOT_ID}`) ||
      isPureSkeletonCard(card) ||
      !hasVideoLink(card)
    ) {
      continue;
    }
    if (cardHasChargeLabel(card)) {
      container.setAttribute("data-bili-helper-charge-video", "");
    }
  }
}

function isAdBadgeText(text: string): boolean {
  const trimmed = text.replace(/\s+/g, "");
  return trimmed === "广告" || trimmed === "商业广告";
}

function hasCommercialAdSignal(card: Element): {
  isAd: boolean;
  isPromoted: boolean;
} {
  const commercialLink = card.querySelector('a[href*="cm.bilibili.com"]');
  const adInfoNode = card.querySelector(
    '.bili-video-card__info--ad, [data-is-ad="true"], .bili-video-card__info--creative-ad, .ad-mark'
  );
  const badgeNodes = card.querySelectorAll(
    ".bili-video-card__info--ad, .ad-mark, .badge, .bili-video-card__stats--text, span"
  );
  let hasExplicitAdBadge = Boolean(
    card.matches('[data-is-ad="true"]') ||
      card.querySelector('[data-is-ad="true"]')
  );

  if (!hasExplicitAdBadge) {
    for (const node of badgeNodes) {
      if (node.children.length === 0 && isAdBadgeText(node.textContent || "")) {
        hasExplicitAdBadge = true;
        break;
      }
    }
  }

  const hasRocket = Boolean(
    card.querySelector('svg use[xlink\\:href*="rocket"], svg[class*="rocket"], .bili-video-card__info--ad-icon')
  );

  if (!commercialLink && !adInfoNode && !hasExplicitAdBadge && !hasRocket) {
    return { isAd: false, isPromoted: false };
  }

  if (hasExplicitAdBadge) {
    return { isAd: true, isPromoted: false };
  }

  return { isAd: false, isPromoted: true };
}

function markCommercialCards(scope: ParentNode): void {
  for (const card of collectCards(scope, ".bili-video-card, .bili-feed-card, .feed-card")) {
    if (card.closest(`#${ROOT_ID}`)) continue;
    const container = getFilterContainer(card);
    clearCardMarker(card, "data-bili-helper-home-ad");
    clearCardMarker(card, "data-bili-helper-promoted-video");
    if (isPureSkeletonCard(card)) continue;

    const { isAd, isPromoted } = hasCommercialAdSignal(card);
    if (isAd) container.setAttribute("data-bili-helper-home-ad", "");
    if (isPromoted) container.setAttribute("data-bili-helper-promoted-video", "");
  }
}

function detectCardContentTypes(card: Element): ContentTypeKey[] {
  const types = new Set<ContentTypeKey>();

  if (card.matches(".bili-live-card") || card.querySelector(".bili-live-card")) {
    types.add("live");
  }

  for (const link of card.querySelectorAll("a[href]")) {
    const typeFromUrl = resolveContentTypeFromUrl(link.getAttribute("href"));
    if (typeFromUrl) types.add(typeFromUrl);
  }

  const labelSelectors = [
    ".badge .floor-title",
    ".floor-title",
    ".badge",
    ".bili-video-card__info--tag",
    ".bili-video-card__info--icon-text",
    ".bili-video-card__cover .tag",
    ".bili-video-card__stats--text",
    ".bili-video-card__stats--left .bili-video-card__stats--item",
    ".bili-video-card__mask .bili-video-card__stats--item",
    '.bili-live-card [class*="badge"]',
    '[class*="tag"]',
    '[class*="stats"] span'
  ];

  for (const selector of labelSelectors) {
    for (const node of card.querySelectorAll(selector)) {
      if (node.children.length > 0 && !node.matches(".badge, .floor-title")) {
        continue;
      }
      const label = (node.textContent || "").trim();
      if (!label || label.length > 12) continue;
      for (const matched of resolveContentTypesFromLabel(label, false)) {
        types.add(matched);
      }
    }
  }

  if (card.matches(".floor-single-card") && types.size === 0) {
    const floorLabel = (
      card.querySelector(".badge .floor-title, .badge")?.textContent || ""
    ).trim();
    for (const matched of resolveContentTypesFromLabel(floorLabel, true)) {
      types.add(matched);
    }
    if (types.size === 0) types.add("other");
  }

  return [...types];
}

function markContentTypeCards(
  scope: ParentNode,
  settings: HelperSettings
): void {
  const selector = ".floor-single-card, .bili-live-card, .bili-video-card";
  for (const card of collectCards(scope, selector)) {
    if (card.closest(`#${ROOT_ID}`)) continue;
    const container = getFilterContainer(card);
    clearCardMarker(card, "data-bili-helper-content-type");
    if (card.closest(".load-more-anchor") || isPureSkeletonCard(card)) continue;

    const types = detectCardContentTypes(card);
    if (types.length === 0) continue;

    const blockedType = types.find((type) => isContentTypeHidden(settings, type));
    container.setAttribute(
      "data-bili-helper-content-type",
      blockedType || types[0]
    );
  }

  for (const anchor of document.querySelectorAll(".load-more-anchor")) {
    anchor.removeAttribute("data-bili-helper-content-type");
  }
}

function getCardTitleText(card: Element): string {
  const titles = new Set<string>();
  const addTitle = (value: unknown) => {
    const title = String(value || "").replace(/\s+/g, " ").trim();
    if (title && title.length <= 500) titles.add(title);
  };

  for (const link of card.querySelectorAll(
    'a[href*="/video/"], a[href*="/bangumi/play/"]'
  )) {
    addTitle(link.getAttribute("title"));
    addTitle(link.getAttribute("aria-label"));
    addTitle(link.textContent);
  }

  for (const node of card.querySelectorAll(
    [
      ".bili-video-card__info--tit",
      ".video-page-card-small .title",
      ".video-page-special-card-small .title",
      ".bili-dyn-card-video__title",
      ".video-item-title",
      ".video-name",
      ".small-item .title",
      ".rank-item .title",
      "h3"
    ].join(",")
  )) {
    addTitle(node.getAttribute("title"));
    addTitle(node.textContent);
  }

  return [...titles].join(" ");
}

function getCardUploaderData(card: Element): {
  names: string[];
  uids: string[];
  searchText: string;
} {
  const names = new Set<string>();
  const uids = new Set<string>();
  const addName = (value: unknown) => {
    const name = normalizeFilterText(value);
    if (name && name.length <= 200) names.add(name);
  };

  for (const link of card.querySelectorAll('a[href*="space.bilibili.com/"]')) {
    const href = link.getAttribute("href") || "";
    const uid = href.match(/space\.bilibili\.com\/(\d+)/i)?.[1];
    if (uid) uids.add(uid);
    addName(link.getAttribute("title"));
    addName(link.getAttribute("aria-label"));
    addName(link.textContent);
  }

  for (const node of card.querySelectorAll(
    [
      ".bili-video-card__info--author",
      ".bili-video-card__info--owner",
      ".bili-dyn-card-video__author",
      ".bili-dyn-title",
      ".upname",
      ".author"
    ].join(",")
  )) {
    addName(node.getAttribute("title"));
    addName(node.textContent);
  }

  return {
    names: [...names],
    uids: [...uids],
    searchText: [...names, ...uids].join(" ")
  };
}

function getCardDurationSeconds(card: Element): number | null {
  const selector = [
    ".bili-video-card__stats__duration",
    ".duration",
    '[class*="duration"]',
    '[aria-label*="时长"]',
    '[title*="时长"]'
  ].join(",");

  for (const node of card.querySelectorAll(selector)) {
    const values = [
      node.textContent,
      node.getAttribute("aria-label"),
      node.getAttribute("title")
    ];
    for (const value of values) {
      const seconds = parseDurationSeconds(value);
      if (seconds !== null) return seconds;
    }
  }

  return null;
}

function getAdvancedFilterReason(
  card: Element,
  rules: AdvancedVideoRules
): string {
  if (
    rules.titleKeywords.length &&
    matchesKeywordRule(
      getCardTitleText(card),
      rules.titleKeywords,
      rules.titleLogic
    )
  ) {
    return "title-keyword";
  }

  const needsUploader =
    rules.uploaderKeywords.length || rules.blockedUploaders.length;
  const uploader = needsUploader
    ? getCardUploaderData(card)
    : { names: [], uids: [], searchText: "" };

  if (
    rules.uploaderKeywords.length &&
    matchesKeywordRule(
      uploader.searchText,
      rules.uploaderKeywords,
      rules.uploaderLogic
    )
  ) {
    return "uploader-keyword";
  }

  if (
    rules.blockedUploaders.some((blocked) =>
      blocked.uid
        ? uploader.uids.includes(blocked.uid)
        : uploader.names.includes(blocked.name)
    )
  ) {
    return "blocked-uploader";
  }

  if (rules.minDurationSeconds > 0 || rules.maxDurationSeconds > 0) {
    const duration = getCardDurationSeconds(card);
    if (duration !== null) {
      if (
        rules.minDurationSeconds > 0 &&
        duration < rules.minDurationSeconds
      ) {
        return "duration-too-short";
      }
      if (
        rules.maxDurationSeconds > 0 &&
        duration > rules.maxDurationSeconds
      ) {
        return "duration-too-long";
      }
    }
  }

  return "";
}

function markAdvancedFilterCards(
  scope: ParentNode,
  settings: HelperSettings
): void {
  const rules = buildAdvancedVideoRules(settings);
  const containers = new Set<Element>();
  for (const card of collectCards(scope, FILTERABLE_VIDEO_CARD_SELECTOR)) {
    if (isPureSkeletonCard(card)) continue;
    containers.add(getFilterContainer(card));
  }

  for (const container of containers) {
    container.removeAttribute("data-bili-helper-advanced-filter");
    if (
      container.closest(`#${ROOT_ID}`) ||
      isPureSkeletonCard(container) ||
      !hasVideoLink(container)
    ) {
      continue;
    }
    const reason = getAdvancedFilterReason(container, rules);
    if (reason) {
      container.setAttribute("data-bili-helper-advanced-filter", reason);
    }
  }
}

function markVideoPageAds(scope: ParentNode, settings: HelperSettings): void {
  if (settings.hideSidebarAds) {
    const rightCardSelector = [
      ".right-container .video-page-card-small",
      ".right-container .video-page-special-card-small",
      ".right-container .video-page-game-card-small",
      ".right-container .rec-list > *"
    ].join(",");

    for (const card of collectCards(scope, rightCardSelector)) {
      card.removeAttribute("data-bili-helper-sidebar-ad");
      if (card.closest(`#${ROOT_ID}`)) continue;

      const text = (card.textContent || "").replace(/\s+/g, "");
      const hasAdHref = Boolean(
        card.querySelector(
          'a[href*="cm.bilibili.com"], a[href*="game.bilibili.com"], a[href*="blackboard/era"], a[href*="member.bilibili.com"]'
        )
      );
      const hasAdFlag = Boolean(
        card.matches(
          '[data-is-ad="true"], .video-page-game-card-small, .video-page-special-card-small'
        ) ||
          card.querySelector('[data-is-ad="true"], .ad-mark') ||
          text.includes("点击即玩")
      );

      let hasAdBadge = false;
      if (!hasAdHref && !hasAdFlag) {
        for (const span of card.querySelectorAll("span, div")) {
          if (span.children.length === 0 && isAdBadgeText(span.textContent || "")) {
            hasAdBadge = true;
            break;
          }
        }
      }

      if (hasAdHref || hasAdFlag || hasAdBadge) {
        card.setAttribute("data-bili-helper-sidebar-ad", "");
      }
    }

    const underPlayerContainers = document.querySelectorAll(
      ".left-container-under-player > *, .left-container > *"
    );
    for (const block of underPlayerContainers) {
      if (
        block.closest(`#${ROOT_ID}`) ||
        block.matches("#commentapp, bili-comments, #v_desc, .video-info-container, .video-tag-container")
      ) {
        continue;
      }

      if (block.querySelector("#commentapp, bili-comments, video")) {
        continue;
      }

      const hasCommercial = Boolean(
        block.matches('#bannerAd, .video-ad-creative-card, .strip-ad, .ad-report, [data-is-ad="true"]') ||
          block.querySelector('a[href*="cm.bilibili.com"], .video-ad-creative-card, [data-is-ad="true"]')
      );
      if (hasCommercial) {
        block.setAttribute("data-bili-helper-sidebar-ad", "");
      }
    }
  }

  if (settings.hideActivityBanners) {
    const activityBlocks = document.querySelectorAll(
      ".activity-m-v1, #activity_vote, .video-activity-banner, .video-resource-list, .left-container-under-player > *"
    );
    for (const block of activityBlocks) {
      if (
        block.closest(`#${ROOT_ID}`) ||
        block.matches("#commentapp, bili-comments, #v_desc, .video-info-container, .video-tag-container")
      ) {
        continue;
      }
      if (block.querySelector("#commentapp, bili-comments, video")) {
        continue;
      }

      const text = (block.textContent || "").replace(/\s+/g, "");
      const isActivity = Boolean(
        block.matches(
          ".activity-m-v1, #activity_vote, .video-activity-banner, .video-resource-list"
        ) ||
          (text.includes("本视频参加了") && text.includes("活动")) ||
          (text.includes("本视频参加过") && text.includes("活动"))
      );
      if (isActivity) {
        block.setAttribute("data-bili-helper-activity-banner", "");
      }
    }
  }
}

export function scanFilteredCards(
  scope: ParentNode,
  settings: HelperSettings,
  isVideoPage: boolean
): void {
  if (!filtersNeedScanning(settings, isVideoPage)) return;
  if (!scope || (scope.nodeType !== 1 && scope.nodeType !== 9)) return;

  if (settings.hideChargeVideos) markChargeCards(scope);
  if (settings.hideHomeAds || settings.hidePromotedVideos) {
    markCommercialCards(scope);
  }
  if (hasContentTypeFilters(settings)) markContentTypeCards(scope, settings);
  if (hasAdvancedVideoFilters(settings)) {
    markAdvancedFilterCards(scope, settings);
  }
  if (isVideoPage) {
    markVideoPageAds(scope, settings);
  }
}
