(() => {
  "use strict";

  const DEFAULT_SETTINGS = {
    enabled: true,
    showFloatingPanel: true,
    rememberPlaybackRate: true,
    playbackRate: 1,
    hideDanmaku: false,
    hideChargeVideos: true,
    hideHomeAds: true,
    hidePromotedVideos: true,
    hideSidebarAds: true,
    hideLiveContent: false,
    hideBangumiContent: false,
    hideMovieContent: false,
    hideTvContent: false,
    hideGuochuangContent: false,
    hideVarietyContent: false,
    titleKeywords: "",
    titleKeywordLogic: "or",
    uploaderKeywords: "",
    uploaderKeywordLogic: "or",
    blockedUploaders: "",
    minVideoDuration: 0,
    maxVideoDuration: 0,
    focusMode: false,
    panelCollapsed: false
  };

  const RATE_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
  const ROOT_ID = "bili-helper-root";
  const CHARGE_LABEL_PATTERN =
    /(?:充电(?:专属|专享|限定|视频)|专属充电|需充电(?:后)?观看)/;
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
    ".video-list-item",
    ".video-item",
    ".small-item",
    ".rank-item",
    ".card-box",
    ".floor-single-card"
  ].join(",");
  const FILTER_MUTATION_SELECTOR = [
    ".bili-video-card",
    ".floor-single-card",
    ".video-page-card-small",
    ".video-page-special-card-small",
    ".feed-card",
    ".bili-feed-card",
    ".bili-dyn-card-video",
    ".video-list-item",
    ".video-item",
    ".small-item",
    ".rank-item",
    ".card-box"
  ].join(",");
  const CONTENT_TYPE_SETTINGS = {
    hideLiveContent: "live",
    hideBangumiContent: "bangumi",
    hideMovieContent: "movie",
    hideTvContent: "tv",
    hideGuochuangContent: "guochuang",
    hideVarietyContent: "variety"
  };
  const CONTENT_TYPE_LABELS = {
    直播: "live",
    番剧: "bangumi",
    电影: "movie",
    电视剧: "tv",
    国创: "guochuang",
    综艺: "variety"
  };
  const boundVideos = new WeakSet();
  const filterScanRoots = new Set();
  const pendingPanelSettingTimers = new Map();

  let settings = { ...DEFAULT_SETTINGS };
  let currentVideo = null;
  let lastUrl = location.href;
  let discoverTimer = null;
  let toastTimer = null;
  let persistRateTimer = null;
  let filterScanTimer = null;
  let panelPosition = null;
  let panelDragState = null;
  let suppressPanelToggle = false;
  let settingsPanelOpen = false;

  function storageGet(defaults) {
    return new Promise((resolve) => chrome.storage.sync.get(defaults, resolve));
  }

  function storageSet(values) {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.set(values, () => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
          return;
        }
        resolve();
      });
    });
  }

  function localStorageGet(defaults) {
    return new Promise((resolve) => chrome.storage.local.get(defaults, resolve));
  }

  function localStorageSet(values) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(values, () => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
          return;
        }
        resolve();
      });
    });
  }

  function isVideoRoute() {
    return (
      location.pathname.startsWith("/video/") ||
      location.pathname.startsWith("/bangumi/play/") ||
      location.pathname.startsWith("/list/watchlater")
    );
  }

  function isHomeRoute() {
    return location.pathname === "/" || location.pathname === "/index.html";
  }

  function getPlayerVideo() {
    const videos = [...document.querySelectorAll("video")];
    if (!videos.length) return null;

    return videos.sort((a, b) => {
      const aRect = a.getBoundingClientRect();
      const bRect = b.getBoundingClientRect();
      return bRect.width * bRect.height - aRect.width * aRect.height;
    })[0];
  }

  function buildPageState() {
    const video = getPlayerVideo();
    return {
      connected: true,
      isHomePage: isHomeRoute(),
      isVideoPage: isVideoRoute() || Boolean(video),
      videoFound: Boolean(video),
      currentTime: video ? Math.floor(video.currentTime || 0) : 0,
      playbackRate: video ? video.playbackRate : settings.playbackRate,
      settings: { ...settings }
    };
  }

  function applyPageModes() {
    const root = document.documentElement;
    root.toggleAttribute(
      "data-bili-helper-hide-danmaku",
      settings.enabled && settings.hideDanmaku
    );
    root.toggleAttribute(
      "data-bili-helper-focus-mode",
      settings.enabled && settings.focusMode
    );
    root.toggleAttribute(
      "data-bili-helper-hide-charge-videos",
      settings.enabled && settings.hideChargeVideos
    );
    root.toggleAttribute(
      "data-bili-helper-hide-sidebar-ads",
      settings.enabled && settings.hideSidebarAds
    );
    root.toggleAttribute(
      "data-bili-helper-hide-home-ads",
      settings.enabled && settings.hideHomeAds
    );
    root.toggleAttribute(
      "data-bili-helper-hide-promoted-videos",
      settings.enabled && settings.hidePromotedVideos
    );
    root.toggleAttribute(
      "data-bili-helper-hide-advanced-videos",
      settings.enabled && hasAdvancedVideoFilters()
    );

    for (const [settingKey, type] of Object.entries(CONTENT_TYPE_SETTINGS)) {
      root.toggleAttribute(
        `data-bili-helper-hide-content-${type}`,
        settings.enabled && settings[settingKey]
      );
    }
  }

  function shouldShowPanel() {
    return (
      settings.enabled &&
      settings.showFloatingPanel &&
      (isVideoRoute() || isHomeRoute())
    );
  }

  function panelMarkup() {
    return `
      <div class="bh-shell">
        <button class="bh-brand" type="button" data-action="toggle-panel" title="拖动调整位置，点击收起或展开">
          <span class="bh-brand-mark">哔</span>
          <span class="bh-brand-text">视频助手</span>
          <span class="bh-brand-arrow">◀</span>
        </button>
        <div class="bh-actions">
          <button class="bh-action bh-video-action" type="button" data-action="cycle-rate" title="切换播放速度（Alt+Shift+R）">
            <span class="bh-action-icon" data-role="rate">1×</span>
            <span>播放倍速</span>
          </button>
          <button class="bh-action bh-video-action" type="button" data-action="copy-timestamp" title="复制当前时间链接（Alt+Shift+C）">
            <span class="bh-action-icon">链</span>
            <span>时间链接</span>
          </button>
          <button class="bh-action bh-video-action" type="button" data-action="screenshot" title="保存当前视频画面（Alt+Shift+S）">
            <span class="bh-action-icon">截</span>
            <span>视频截帧</span>
          </button>
          <button class="bh-action bh-video-action" type="button" data-action="toggle-danmaku" title="显示或隐藏弹幕（Alt+Shift+D）">
            <span class="bh-action-icon">弹</span>
            <span>隐藏弹幕</span>
          </button>
          <button class="bh-action bh-video-action" type="button" data-action="toggle-focus" title="隐藏推荐栏和评论区（Alt+Shift+F）">
            <span class="bh-action-icon">净</span>
            <span>专注模式</span>
          </button>
          <button class="bh-action" type="button" data-action="toggle-settings" title="打开广告与内容过滤设置">
            <span class="bh-action-icon">设</span>
            <span>过滤设置</span>
          </button>
        </div>
      </div>
      <section class="bh-settings" data-role="settings-panel" aria-label="过滤设置" hidden>
        <div class="bh-settings-header">
          <div>
            <strong>过滤设置</strong>
            <small>开关打开表示屏蔽，高级规则自动生效</small>
          </div>
          <button class="bh-settings-close" type="button" data-action="close-settings" title="关闭设置">×</button>
        </div>
        <div class="bh-settings-list">
          <label class="bh-setting-row">
            <span><strong>首页广告</strong><small>带“广告”标识的卡片</small></span>
            <input type="checkbox" data-setting="hideHomeAds" />
          </label>
          <label class="bh-setting-row">
            <span><strong>小火箭推广</strong><small>商业推广视频</small></span>
            <input type="checkbox" data-setting="hidePromotedVideos" />
          </label>
          <label class="bh-setting-row">
            <span><strong>播放页广告</strong><small>右侧推荐区广告</small></span>
            <input type="checkbox" data-setting="hideSidebarAds" />
          </label>
          <label class="bh-setting-row">
            <span><strong>充电专属视频</strong><small>首页和推荐列表内容</small></span>
            <input type="checkbox" data-setting="hideChargeVideos" />
          </label>
        </div>
        <div class="bh-settings-subtitle">首页内容类型</div>
        <div class="bh-filter-chips">
          <label><input type="checkbox" data-setting="hideLiveContent" /><span>直播</span></label>
          <label><input type="checkbox" data-setting="hideBangumiContent" /><span>番剧</span></label>
          <label><input type="checkbox" data-setting="hideMovieContent" /><span>电影</span></label>
          <label><input type="checkbox" data-setting="hideTvContent" /><span>电视剧</span></label>
          <label><input type="checkbox" data-setting="hideGuochuangContent" /><span>国创</span></label>
          <label><input type="checkbox" data-setting="hideVarietyContent" /><span>综艺</span></label>
        </div>
        <div class="bh-settings-subtitle">高级视频过滤</div>
        <div class="bh-advanced-filter">
          <label class="bh-filter-field">
            <span>标题关键词</span>
            <textarea data-setting="titleKeywords" rows="2" maxlength="1000" placeholder="每行一个，也可用逗号分隔" spellcheck="false"></textarea>
          </label>
          <label class="bh-filter-field bh-filter-field-inline">
            <span>标题匹配逻辑</span>
            <select data-setting="titleKeywordLogic">
              <option value="or">OR · 任一命中</option>
              <option value="and">AND · 全部命中</option>
            </select>
          </label>
          <label class="bh-filter-field">
            <span>UP 名称 / UID 关键词</span>
            <textarea data-setting="uploaderKeywords" rows="2" maxlength="1000" placeholder="支持名称或 UID 的部分匹配" spellcheck="false"></textarea>
          </label>
          <label class="bh-filter-field bh-filter-field-inline">
            <span>UP 关键词逻辑</span>
            <select data-setting="uploaderKeywordLogic">
              <option value="or">OR · 任一命中</option>
              <option value="and">AND · 全部命中</option>
            </select>
          </label>
          <label class="bh-filter-field">
            <span>指定 UP（精确匹配）</span>
            <textarea data-setting="blockedUploaders" rows="2" maxlength="800" placeholder="每行填写 UP 名称、UID 或空间链接" spellcheck="false"></textarea>
          </label>
          <div class="bh-duration-fields">
            <label class="bh-filter-field">
              <span>最短（分钟）</span>
              <input type="number" data-setting="minVideoDuration" min="0" max="10000" step="1" placeholder="0" />
            </label>
            <label class="bh-filter-field">
              <span>最长（分钟）</span>
              <input type="number" data-setting="maxVideoDuration" min="0" max="10000" step="1" placeholder="0" />
            </label>
          </div>
          <small class="bh-filter-help">留空或填 0 表示不限；不同类别规则任一命中即屏蔽。</small>
        </div>
      </section>
      <div class="bh-toast" role="status" aria-live="polite"></div>
    `;
  }

  function clamp(value, minimum, maximum) {
    return Math.min(Math.max(value, minimum), maximum);
  }

  function updateSettingsPanelSide(root = document.getElementById(ROOT_ID)) {
    if (!root || root.hidden) return;
    const rootRect = root.getBoundingClientRect();
    const panel = root.querySelector('[data-role="settings-panel"]');
    const panelWidth = panel?.offsetWidth || 306;
    root.classList.toggle(
      "bh-settings-open-right",
      rootRect.left < panelWidth + 18
    );

    if (!panel || panel.hidden) return;
    const inset = 8;
    const panelTop = clamp(
      rootRect.top,
      inset,
      Math.max(inset, window.innerHeight - panel.offsetHeight - inset)
    );
    panel.style.top = `${Math.round(panelTop - rootRect.top)}px`;
  }

  function applyPanelPosition(root = document.getElementById(ROOT_ID)) {
    if (!root || root.hidden || !panelPosition) return;
    if (
      !Number.isFinite(panelPosition.x) ||
      !Number.isFinite(panelPosition.y)
    ) {
      panelPosition = null;
      return;
    }

    const inset = 8;
    const maxLeft = Math.max(inset, window.innerWidth - root.offsetWidth - inset);
    const maxTop = Math.max(inset, window.innerHeight - root.offsetHeight - inset);
    const left = inset + (maxLeft - inset) * clamp(panelPosition.x, 0, 1);
    const top = inset + (maxTop - inset) * clamp(panelPosition.y, 0, 1);

    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
    root.style.right = "auto";
    root.style.bottom = "auto";
    updateSettingsPanelSide(root);
  }

  function saveCurrentPanelPosition(root) {
    const inset = 8;
    const rect = root.getBoundingClientRect();
    const maxLeft = Math.max(inset, window.innerWidth - root.offsetWidth - inset);
    const maxTop = Math.max(inset, window.innerHeight - root.offsetHeight - inset);
    const xRange = Math.max(1, maxLeft - inset);
    const yRange = Math.max(1, maxTop - inset);

    panelPosition = {
      x: clamp((rect.left - inset) / xRange, 0, 1),
      y: clamp((rect.top - inset) / yRange, 0, 1)
    };
    void localStorageSet({ panelPosition }).catch(() => {});
  }

  function startPanelDrag(event) {
    if (event.button !== 0) return;
    const root = document.getElementById(ROOT_ID);
    if (!root || root.hidden) return;

    const rect = root.getBoundingClientRect();
    panelDragState = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      moved: false
    };
    root.classList.add("bh-dragging");
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function movePanelDrag(event) {
    if (!panelDragState || panelDragState.pointerId !== event.pointerId) return;
    const root = document.getElementById(ROOT_ID);
    if (!root) return;

    const deltaX = event.clientX - panelDragState.startX;
    const deltaY = event.clientY - panelDragState.startY;
    if (!panelDragState.moved && Math.hypot(deltaX, deltaY) < 4) return;

    panelDragState.moved = true;
    event.preventDefault();
    const inset = 8;
    const maxLeft = Math.max(inset, window.innerWidth - root.offsetWidth - inset);
    const maxTop = Math.max(inset, window.innerHeight - root.offsetHeight - inset);

    root.style.left = `${Math.round(
      clamp(panelDragState.startLeft + deltaX, inset, maxLeft)
    )}px`;
    root.style.top = `${Math.round(
      clamp(panelDragState.startTop + deltaY, inset, maxTop)
    )}px`;
    root.style.right = "auto";
    root.style.bottom = "auto";
    updateSettingsPanelSide(root);
  }

  function endPanelDrag(event) {
    if (!panelDragState || panelDragState.pointerId !== event.pointerId) return;
    const root = document.getElementById(ROOT_ID);
    const moved = panelDragState.moved;
    panelDragState = null;
    root?.classList.remove("bh-dragging");

    if (moved && root) {
      suppressPanelToggle = true;
      saveCurrentPanelPosition(root);
      setTimeout(() => {
        suppressPanelToggle = false;
      }, 0);
    }
  }

  function setupPanelDragging(root) {
    const handle = root.querySelector(".bh-brand");
    handle?.addEventListener("pointerdown", startPanelDrag);
    handle?.addEventListener("pointermove", movePanelDrag);
    handle?.addEventListener("pointerup", endPanelDrag);
    handle?.addEventListener("pointercancel", endPanelDrag);
  }

  function getSettingControlValue(control) {
    if (control.matches('input[type="checkbox"]')) return control.checked;
    if (control.matches('input[type="number"]')) {
      return Math.max(0, Number(control.value) || 0);
    }
    return control.value;
  }

  function ensurePanel() {
    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement("aside");
      root.id = ROOT_ID;
      root.setAttribute("aria-label", "哔哩哔哩视频助手");
      root.innerHTML = panelMarkup();
      root.addEventListener("click", (event) => {
        const button =
          event.target instanceof Element
            ? event.target.closest("[data-action]")
            : null;
        if (!button) return;
        if (
          button.dataset.action === "toggle-panel" &&
          suppressPanelToggle
        ) {
          event.preventDefault();
          return;
        }
        void performAction(button.dataset.action);
      });
      root.addEventListener("change", (event) => {
        const control =
          event.target instanceof Element
            ? event.target.closest("[data-setting]")
            : null;
        const settingKey = control?.dataset.setting;
        if (!settingKey || !(settingKey in DEFAULT_SETTINGS)) return;
        clearTimeout(pendingPanelSettingTimers.get(settingKey));
        pendingPanelSettingTimers.delete(settingKey);
        void saveSettings({
          [settingKey]: getSettingControlValue(control)
        });
      });
      root.addEventListener("input", (event) => {
        const control =
          event.target instanceof Element
            ? event.target.closest("[data-setting]")
            : null;
        const settingKey = control?.dataset.setting;
        if (
          !settingKey ||
          !(settingKey in DEFAULT_SETTINGS) ||
          !control.matches('textarea, input[type="number"]')
        ) {
          return;
        }
        clearTimeout(pendingPanelSettingTimers.get(settingKey));
        const timer = setTimeout(() => {
          pendingPanelSettingTimers.delete(settingKey);
          void saveSettings({
            [settingKey]: getSettingControlValue(control)
          });
        }, 300);
        pendingPanelSettingTimers.set(settingKey, timer);
      });
      setupPanelDragging(root);
      document.documentElement.appendChild(root);
    }

    root.hidden = !shouldShowPanel();
    renderPanel();
    return root;
  }

  function renderPanel() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;

    root.hidden = !shouldShowPanel();
    const homeMode = isHomeRoute();
    root.classList.toggle("bh-home-mode", homeMode);
    root.classList.toggle("bh-collapsed", settings.panelCollapsed);
    root.setAttribute(
      "aria-label",
      homeMode ? "哔哩哔哩首页过滤助手" : "哔哩哔哩视频助手"
    );

    const brandText = root.querySelector(".bh-brand-text");
    if (brandText) brandText.textContent = homeMode ? "首页过滤" : "视频助手";

    const rate = currentVideo?.playbackRate || settings.playbackRate || 1;
    const rateNode = root.querySelector('[data-role="rate"]');
    if (rateNode) rateNode.textContent = `${formatRate(rate)}×`;

    const danmakuButton = root.querySelector('[data-action="toggle-danmaku"]');
    const focusButton = root.querySelector('[data-action="toggle-focus"]');
    const settingsButton = root.querySelector('[data-action="toggle-settings"]');
    danmakuButton?.classList.toggle("is-active", settings.hideDanmaku);
    focusButton?.classList.toggle("is-active", settings.focusMode);
    settingsButton?.classList.toggle("is-active", settingsPanelOpen);

    const settingsPanel = root.querySelector('[data-role="settings-panel"]');
    if (settingsPanel) settingsPanel.hidden = !settingsPanelOpen;
    for (const control of root.querySelectorAll("[data-setting]")) {
      const value = settings[control.dataset.setting];
      if (control.matches('input[type="checkbox"]')) {
        control.checked = Boolean(value);
      } else if (document.activeElement !== control) {
        control.value = String(value ?? "");
      }
    }

    const arrow = root.querySelector(".bh-brand-arrow");
    if (arrow) arrow.textContent = settings.panelCollapsed ? "▶" : "◀";
    requestAnimationFrame(() => {
      applyPanelPosition(root);
      updateSettingsPanelSide(root);
    });
  }

  function bindVideo(video) {
    currentVideo = video;

    if (!boundVideos.has(video)) {
      boundVideos.add(video);

      video.addEventListener("loadedmetadata", () => {
        applyRateToVideo(video);
        renderPanel();
      });

      video.addEventListener("ratechange", () => {
        renderPanel();
        if (!settings.enabled || !settings.rememberPlaybackRate) return;

        const nextRate = Number(video.playbackRate);
        if (!Number.isFinite(nextRate) || nextRate <= 0) return;

        settings.playbackRate = nextRate;
        clearTimeout(persistRateTimer);
        persistRateTimer = setTimeout(() => {
          void storageSet({ playbackRate: nextRate });
        }, 250);
      });
    }

    applyRateToVideo(video);
    ensurePanel();
  }

  function applyRateToVideo(video) {
    if (!settings.enabled || !settings.rememberPlaybackRate) return;
    const rate = Number(settings.playbackRate);
    if (!Number.isFinite(rate) || rate <= 0) return;
    if (Math.abs(video.playbackRate - rate) > 0.001) {
      video.playbackRate = rate;
    }
  }

  function discoverVideo() {
    discoverTimer = null;
    const video = getPlayerVideo();
    if (video) bindVideo(video);
    else currentVideo = null;
    ensurePanel();
  }

  function scheduleDiscover() {
    if (discoverTimer) return;
    discoverTimer = setTimeout(discoverVideo, 180);
  }

  function hasVideoLink(element) {
    return Boolean(
      element.matches?.('a[href*="/video/"], a[href*="/bangumi/play/"]') ||
        element.querySelector?.(
          'a[href*="/video/"], a[href*="/bangumi/play/"]'
        )
    );
  }

  function cardHasChargeLabel(card) {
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

  function collectCards(scope, selector) {
    const cards = new Set();
    if (scope.nodeType === 1) {
      if (scope.matches(selector)) cards.add(scope);
      const ownerCard = scope.closest(selector);
      if (ownerCard) cards.add(ownerCard);
    }
    scope
      .querySelectorAll?.(selector)
      .forEach((card) => cards.add(card));
    return cards;
  }

  function getFilterContainer(card) {
    if (!card.matches(".bili-video-card")) return card;
    return (
      card.closest(".feed-card") ||
      card.closest(".bili-feed-card") ||
      card
    );
  }

  function clearCardMarker(card, attributeName) {
    card.removeAttribute(attributeName);
    card.closest(".bili-feed-card")?.removeAttribute(attributeName);
    card.closest(".feed-card")?.removeAttribute(attributeName);
  }

  function markChargeCards(scope) {
    for (const card of collectCards(scope, CHARGE_CARD_SELECTOR)) {
      const container = getFilterContainer(card);
      clearCardMarker(card, "data-bili-helper-charge-video");
      if (card.closest(`#${ROOT_ID}`) || !hasVideoLink(card)) {
        continue;
      }
      container.toggleAttribute(
        "data-bili-helper-charge-video",
        cardHasChargeLabel(card)
      );
    }
  }

  function markCommercialCards(scope) {
    for (const card of collectCards(scope, ".bili-video-card")) {
      const container = getFilterContainer(card);
      const commercialLink = card.querySelector(
        'a[href*="cm.bilibili.com/cm/"]'
      );
      const text = (card.textContent || "").replace(/\s+/g, "");
      const isAdvertisement = Boolean(commercialLink && text.includes("广告"));
      const isPromotedVideo = Boolean(commercialLink && !isAdvertisement);

      clearCardMarker(card, "data-bili-helper-home-ad");
      clearCardMarker(card, "data-bili-helper-promoted-video");
      container.toggleAttribute("data-bili-helper-home-ad", isAdvertisement);
      container.toggleAttribute(
        "data-bili-helper-promoted-video",
        isPromotedVideo
      );
    }
  }

  function markContentTypeCards(scope) {
    for (const card of collectCards(scope, ".floor-single-card")) {
      const label = (
        card.querySelector(".badge .floor-title")?.textContent || ""
      ).trim();
      const type = CONTENT_TYPE_LABELS[label];
      if (type) card.setAttribute("data-bili-helper-content-type", type);
      else card.removeAttribute("data-bili-helper-content-type");
    }
  }

  function normalizeFilterText(value) {
    return String(value ?? "")
      .normalize("NFKC")
      .toLocaleLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function splitFilterEntries(value) {
    return String(value ?? "")
      .split(/[\r\n,，;；]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function parseKeywordList(value) {
    return [
      ...new Set(splitFilterEntries(value).map(normalizeFilterText).filter(Boolean))
    ];
  }

  function normalizeKeywordLogic(value) {
    return value === "and" ? "and" : "or";
  }

  function parseBlockedUploaders(value) {
    const uploaders = [];
    const seen = new Set();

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

  function buildAdvancedVideoRules() {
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

  function hasAdvancedVideoFilters() {
    return Boolean(
      String(settings.titleKeywords || "").trim() ||
        String(settings.uploaderKeywords || "").trim() ||
        String(settings.blockedUploaders || "").trim() ||
        Number(settings.minVideoDuration) > 0 ||
        Number(settings.maxVideoDuration) > 0
    );
  }

  function matchesKeywordRule(text, keywords, logic) {
    if (!keywords.length) return false;
    const normalizedText = normalizeFilterText(text);
    if (!normalizedText) return false;
    return logic === "and"
      ? keywords.every((keyword) => normalizedText.includes(keyword))
      : keywords.some((keyword) => normalizedText.includes(keyword));
  }

  function getCardTitleText(card) {
    const titles = new Set();
    const addTitle = (value) => {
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

  function getCardUploaderData(card) {
    const names = new Set();
    const uids = new Set();
    const addName = (value) => {
      const name = normalizeFilterText(value);
      if (name && name.length <= 200) names.add(name);
    };

    for (const link of card.querySelectorAll(
      'a[href*="space.bilibili.com/"]'
    )) {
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

  function parseDurationSeconds(value) {
    const text = String(value || "");
    const tokens =
      text.match(/\d{1,3}:[0-5]\d:[0-5]\d|\d{1,4}:[0-5]\d/g) || [];

    for (const token of tokens) {
      const parts = token.split(":").map(Number);
      if (parts.some((part) => !Number.isFinite(part))) continue;
      if (parts.length === 3) {
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
      if (parts.length === 2) return parts[0] * 60 + parts[1];
    }

    return null;
  }

  function getCardDurationSeconds(card) {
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

  function getAdvancedFilterReason(card, rules) {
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

  function markAdvancedFilterCards(scope) {
    const rules = buildAdvancedVideoRules();
    const containers = new Set();
    for (const card of collectCards(scope, FILTERABLE_VIDEO_CARD_SELECTOR)) {
      containers.add(getFilterContainer(card));
    }

    for (const container of containers) {
      container.removeAttribute("data-bili-helper-advanced-filter");
      if (container.closest(`#${ROOT_ID}`) || !hasVideoLink(container)) {
        continue;
      }
      const reason = getAdvancedFilterReason(container, rules);
      if (reason) {
        container.setAttribute("data-bili-helper-advanced-filter", reason);
      }
    }
  }

  function hasContentTypeFilters() {
    return Object.keys(CONTENT_TYPE_SETTINGS).some((key) => settings[key]);
  }

  function filtersNeedScanning() {
    return (
      settings.enabled &&
      (settings.hideChargeVideos ||
        settings.hideHomeAds ||
        settings.hidePromotedVideos ||
        hasAdvancedVideoFilters() ||
        hasContentTypeFilters())
    );
  }

  function scanFilteredCards(scope) {
    if (!filtersNeedScanning()) return;
    if (!scope || ![1, 9].includes(scope.nodeType)) return;

    if (settings.hideChargeVideos) markChargeCards(scope);
    if (settings.hideHomeAds || settings.hidePromotedVideos) {
      markCommercialCards(scope);
    }
    if (hasAdvancedVideoFilters()) markAdvancedFilterCards(scope);
    if (hasContentTypeFilters()) markContentTypeCards(scope);
  }

  function scheduleFilterScan(scope = document) {
    if (!filtersNeedScanning()) return;
    const root = [1, 9].includes(scope?.nodeType) ? scope : scope?.parentElement;
    if (!root) return;

    filterScanRoots.add(root);
    if (filterScanTimer) return;
    filterScanTimer = setTimeout(() => {
      filterScanTimer = null;
      const roots = [...filterScanRoots];
      filterScanRoots.clear();
      for (const scanRoot of roots) scanFilteredCards(scanRoot);
    }, 140);
  }

  function showToast(message) {
    const root = document.getElementById(ROOT_ID);
    const toast = root?.querySelector(".bh-toast");
    if (!toast || root.hidden) return;

    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1800);
  }

  function requireVideo() {
    const video = getPlayerVideo();
    if (!video) throw new Error("没有找到正在播放的视频");
    currentVideo = video;
    return video;
  }

  function formatRate(value) {
    return Number(value).toFixed(2).replace(/\.00$/, "").replace(/0$/, "");
  }

  function formatTime(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = seconds % 60;
    return [hours, minutes, rest]
      .filter((_, index) => hours > 0 || index > 0)
      .map((part) => String(part).padStart(2, "0"))
      .join(":");
  }

  async function saveSettings(values) {
    Object.assign(settings, values);
    applyPageModes();
    scheduleFilterScan(document);
    if (settings.enabled) {
      const video = getPlayerVideo();
      if (video) bindVideo(video);
      ensurePanel();
    } else {
      currentVideo = null;
      const root = document.getElementById(ROOT_ID);
      if (root) root.hidden = true;
    }
    renderPanel();
    await storageSet(values);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      const input = document.createElement("textarea");
      input.value = text;
      input.setAttribute("readonly", "");
      input.style.cssText = "position:fixed;left:-9999px;top:-9999px";
      document.documentElement.appendChild(input);
      input.select();
      const copied = document.execCommand("copy");
      input.remove();
      if (!copied) throw new Error("浏览器拒绝了剪贴板操作");
    }
  }

  async function cycleRate() {
    const video = requireVideo();
    const current = video.playbackRate;
    const exactIndex = RATE_OPTIONS.findIndex(
      (rate) => Math.abs(rate - current) < 0.01
    );
    const nextRate =
      exactIndex >= 0
        ? RATE_OPTIONS[(exactIndex + 1) % RATE_OPTIONS.length]
        : RATE_OPTIONS.find((rate) => rate > current) || RATE_OPTIONS[0];

    video.playbackRate = nextRate;
    settings.playbackRate = nextRate;
    if (settings.rememberPlaybackRate) {
      await storageSet({ playbackRate: nextRate });
    }
    renderPanel();
    showToast(`播放速度：${formatRate(nextRate)}×`);
    return { rate: nextRate };
  }

  async function copyTimestamp() {
    const video = requireVideo();
    const seconds = Math.max(0, Math.floor(video.currentTime));
    const url = new URL(location.href);
    url.searchParams.set("t", String(seconds));
    await copyText(url.toString());
    showToast(`已复制 ${formatTime(seconds)} 的链接`);
    return { url: url.toString(), seconds };
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("无法生成截图文件"));
        }, "image/png");
      } catch (error) {
        reject(error);
      }
    });
  }

  async function screenshotVideo() {
    const video = requireVideo();
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error("视频画面还没有加载完成");
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("当前浏览器不支持视频截帧");

    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await canvasToBlob(canvas);
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const pageId = location.pathname
        .split("/")
        .filter(Boolean)
        .pop()
        ?.replace(/[^a-zA-Z0-9_-]/g, "-");
      link.href = blobUrl;
      link.download = `bilibili-${pageId || "video"}-${Math.floor(
        video.currentTime
      )}s.png`;
      document.documentElement.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (error) {
      if (error?.name === "SecurityError") {
        throw new Error("视频源限制了截帧，请刷新页面后重试");
      }
      throw error;
    }

    showToast("视频画面已保存");
    return { width: canvas.width, height: canvas.height };
  }

  async function performAction(action) {
    try {
      let data = {};
      switch (action) {
        case "toggle-panel":
          if (!settings.panelCollapsed) settingsPanelOpen = false;
          await saveSettings({ panelCollapsed: !settings.panelCollapsed });
          break;
        case "toggle-settings":
          settingsPanelOpen = !settingsPanelOpen;
          renderPanel();
          break;
        case "close-settings":
          settingsPanelOpen = false;
          renderPanel();
          break;
        case "cycle-rate":
          data = await cycleRate();
          break;
        case "copy-timestamp":
          data = await copyTimestamp();
          break;
        case "screenshot":
          data = await screenshotVideo();
          break;
        case "toggle-danmaku":
          await saveSettings({ hideDanmaku: !settings.hideDanmaku });
          showToast(settings.hideDanmaku ? "弹幕已隐藏" : "弹幕已显示");
          break;
        case "toggle-focus":
          await saveSettings({ focusMode: !settings.focusMode });
          showToast(settings.focusMode ? "专注模式已开启" : "专注模式已关闭");
          break;
        default:
          throw new Error("未知操作");
      }
      return { ok: true, ...data, state: buildPageState() };
    } catch (error) {
      const message = error?.message || "操作失败";
      showToast(message);
      return { ok: false, error: message, state: buildPageState() };
    }
  }

  function handleShortcut(event) {
    if (!settings.enabled || !event.altKey || !event.shiftKey) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    ) {
      return;
    }

    const actions = {
      KeyR: "cycle-rate",
      KeyC: "copy-timestamp",
      KeyS: "screenshot",
      KeyD: "toggle-danmaku",
      KeyF: "toggle-focus"
    };
    const action = actions[event.code];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    void performAction(action);
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "GET_PAGE_STATE") {
      sendResponse(buildPageState());
      return false;
    }

    if (message?.type === "RUN_ACTION") {
      void performAction(message.action).then(sendResponse);
      return true;
    }

    return false;
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local") {
      if (changes.panelPosition) {
        panelPosition = changes.panelPosition.newValue || null;
        applyPanelPosition();
      }
      return;
    }
    if (areaName !== "sync") return;
    for (const [key, change] of Object.entries(changes)) {
      if (key in DEFAULT_SETTINGS) settings[key] = change.newValue;
    }
    applyPageModes();
    scheduleFilterScan(document);
    const video = getPlayerVideo();
    if (video) bindVideo(video);
    ensurePanel();
    renderPanel();
  });

  document.addEventListener("keydown", handleShortcut, true);

  const observer = new MutationObserver((records) => {
    let shouldDiscoverVideo = false;

    for (const record of records) {
      if (record.type === "childList") {
        shouldDiscoverVideo = true;
        if (filtersNeedScanning()) {
          for (const node of record.addedNodes) {
            scheduleFilterScan(node);
          }
        }
        continue;
      }

      if (!filtersNeedScanning()) continue;
      const element =
        record.target.nodeType === 1
          ? record.target
          : record.target.parentElement;
      if (element?.closest(FILTER_MUTATION_SELECTOR)) {
        scheduleFilterScan(element);
      }
    }

    if (shouldDiscoverVideo) scheduleDiscover();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["href", "class", "title", "aria-label", "alt"]
  });

  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      currentVideo = null;
      scheduleDiscover();
      scheduleFilterScan(document);
    }
  }, 800);

  window.addEventListener("resize", () => applyPanelPosition());

  void (async function init() {
    const [savedSettings, localSettings] = await Promise.all([
      storageGet(DEFAULT_SETTINGS),
      localStorageGet({ panelPosition: null })
    ]);
    settings = savedSettings;
    panelPosition = localSettings.panelPosition;
    applyPageModes();
    scheduleFilterScan(document);
    discoverVideo();
  })();
})();
