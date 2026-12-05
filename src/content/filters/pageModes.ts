import { hasAdvancedVideoFilters } from "../../shared/filterRules.ts";
import {
  CONTENT_TYPE_DEFINITIONS,
  type HelperSettings
} from "../../shared/settings.ts";

export function applyPageModes(settings: HelperSettings): void {
  const root = document.documentElement;
  const enabled = settings.enabled;

  root.toggleAttribute(
    "data-bili-helper-hide-charge-videos",
    enabled && settings.hideChargeVideos
  );
  root.toggleAttribute(
    "data-bili-helper-hide-sidebar-ads",
    enabled && settings.hideSidebarAds
  );
  root.toggleAttribute(
    "data-bili-helper-hide-activity-banners",
    enabled && settings.hideActivityBanners
  );
  root.toggleAttribute(
    "data-bili-helper-hide-login-prompts",
    enabled && settings.hideAutoLoginModal
  );
  root.toggleAttribute(
    "data-bili-helper-hide-home-ads",
    enabled && settings.hideHomeAds
  );
  root.toggleAttribute(
    "data-bili-helper-hide-promoted-videos",
    enabled && settings.hidePromotedVideos
  );
  root.toggleAttribute(
    "data-bili-helper-hide-advanced-videos",
    enabled && hasAdvancedVideoFilters(settings)
  );

  for (const def of CONTENT_TYPE_DEFINITIONS) {
    root.toggleAttribute(
      `data-bili-helper-hide-content-${def.type}`,
      enabled && Boolean(settings[def.settingKey])
    );
  }
}

export function setBlockLoginModalAttribute(active: boolean): void {
  document.documentElement.toggleAttribute(
    "data-bili-helper-block-login-modal",
    active
  );
}
