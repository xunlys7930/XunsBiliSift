import {
  CONTENT_TYPE_DEFINITIONS,
  DEFAULT_SETTINGS,
  type HelperSettings,
  type PanelPosition
} from "../../shared/settings.ts";
import {
  SKIP_CATEGORY_META,
  type SkipCategory,
  type SkipRuntimeState,
  type UpstreamQueryStatus
} from "../../shared/skipTypes.ts";
import { ROOT_ID } from "../filters/domFilter.ts";
import { formatRate, formatTime } from "../player/videoController.ts";

interface PanelDragState {
  pointerId: number;
  startX: number;
  startY: number;
  startLeft: number;
  startTop: number;
  moved: boolean;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function getSettingControlValue(control: Element): unknown {
  if (control instanceof HTMLInputElement && control.type === "checkbox") {
    return control.checked;
  }
  if (control instanceof HTMLInputElement && control.type === "number") {
    return Math.max(0, Number(control.value) || 0);
  }
  if (
    control instanceof HTMLTextAreaElement ||
    control instanceof HTMLSelectElement ||
    control instanceof HTMLInputElement
  ) {
    return control.value;
  }
  return "";
}

function renderContentTypeChipsMarkup(): string {
  return CONTENT_TYPE_DEFINITIONS.map(
    (def) =>
      `<label><input type="checkbox" data-setting="${def.settingKey}" /><span>${def.label}</span></label>`
  ).join("");
}

function panelMarkup(): string {
  return `
    <div class="bh-shell">
      <button class="bh-brand" type="button" data-action="toggle-panel" title="拖动调整位置，点击收起或展开">
        <span class="bh-brand-mark">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
            <path d="M4 6.5v11l7.5-5.5L4 6.5zm8.5 0v11L20 12l-7.5-5.5z"/>
          </svg>
        </span>
        <span class="bh-brand-text">视频助手</span>
        <span class="bh-brand-arrow">◀</span>
      </button>
      <div class="bh-actions">
        <button class="bh-action bh-video-action" type="button" data-action="cycle-rate" title="切换播放速度（Alt+Shift+R）">
          <span class="bh-action-icon bh-rate-badge" data-role="rate">1×</span>
          <span>播放倍速</span>
        </button>
        <button class="bh-action bh-video-action" type="button" data-action="copy-timestamp" title="复制当前时间链接（Alt+Shift+C）">
          <span class="bh-action-icon">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
            </svg>
          </span>
          <span>时间链接</span>
        </button>
        <button class="bh-action bh-video-action" type="button" data-action="screenshot" title="保存当前视频画面（Alt+Shift+S）">
          <span class="bh-action-icon">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
              <circle cx="12" cy="13" r="4"/>
            </svg>
          </span>
          <span>视频截帧</span>
        </button>
        <button class="bh-action bh-video-action" type="button" data-action="toggle-skip-panel" title="查看空降片段与本地打点">
          <span class="bh-action-icon">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polygon points="13 19 22 12 13 5 13 19"/>
              <polygon points="2 19 11 12 2 5 2 19"/>
            </svg>
          </span>
          <span>空降助手</span>
          <span class="bh-count-pill" data-role="skip-count">0</span>
        </button>
        <button class="bh-action" type="button" data-action="toggle-settings" title="打开广告与内容过滤设置">
          <span class="bh-action-icon">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/>
              <line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/>
              <line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>
              <line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>
            </svg>
          </span>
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
          <span><strong>播放页广告</strong><small>右侧轮播、游戏推广与视频下方广告</small></span>
          <input type="checkbox" data-setting="hideSidebarAds" />
        </label>
        <label class="bh-setting-row">
          <span><strong>活动推广横幅</strong><small>视频下方官方活动征集横幅</small></span>
          <input type="checkbox" data-setting="hideActivityBanners" />
        </label>
        <label class="bh-setting-row">
          <span><strong>自动登录弹窗</strong><small>未登录自动弹窗与引导条</small></span>
          <input type="checkbox" data-setting="hideAutoLoginModal" />
        </label>
        <label class="bh-setting-row">
          <span><strong>充电专属视频</strong><small>首页和推荐列表内容</small></span>
          <input type="checkbox" data-setting="hideChargeVideos" />
        </label>
      </div>
      <div class="bh-settings-subtitle">首页内容类型</div>
      <div class="bh-filter-chips">
        ${renderContentTypeChipsMarkup()}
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
    <section class="bh-settings bh-skip-drawer" data-role="skip-panel" aria-label="空降助手" hidden>
      <div class="bh-settings-header">
        <div>
          <strong>自动空降助手</strong>
          <small data-role="skip-summary">正在采样弹幕与简介…</small>
        </div>
        <button class="bh-settings-close" type="button" data-action="close-skip-panel" title="关闭面板">×</button>
      </div>
      <div class="bh-settings-list">
        <label class="bh-setting-row">
          <span><strong>启用自动空降</strong><small>进度条标出并跳过恰饭/片头片尾</small></span>
          <input type="checkbox" data-setting="enableAutoSkip" />
        </label>
        <div class="bh-setting-row">
          <span><strong>跳过恰饭广告</strong><small>高置信自动跳，疑似弹按钮</small></span>
          <select class="bh-setting-select" data-setting="skipSponsorMode" aria-label="跳过恰饭广告">
            <option value="auto">自动跳高置信</option>
            <option value="manual">仅手动提示</option>
            <option value="show">仅进度条</option>
            <option value="off">关闭</option>
          </select>
        </div>
        <label class="bh-setting-row">
          <span><strong>AI / CC 字幕识别恰饭</strong><small>少弹幕视频自动识别口播推广</small></span>
          <input type="checkbox" data-setting="enableSubtitleDetect" />
        </label>
      </div>
      <div class="bh-settings-subtitle">当前视频片段</div>
      <div class="bh-skip-list" data-role="skip-segment-list"></div>
      <div class="bh-settings-subtitle">本地打点标记</div>
      <div class="bh-advanced-filter">
        <div class="bh-skip-mark-row">
          <button type="button" class="bh-mini-btn" data-skip-ui="mark-start">设起点</button>
          <span class="bh-skip-mark-time" data-role="mark-start-label">00:00</span>
          <button type="button" class="bh-mini-btn" data-skip-ui="mark-end">设终点</button>
          <span class="bh-skip-mark-time" data-role="mark-end-label">00:00</span>
        </div>
        <div class="bh-skip-mark-row">
          <select class="bh-skip-select" data-role="mark-category">
            <option value="sponsor">恰饭广告</option>
            <option value="selfpromo">无偿/自推</option>
            <option value="intro">片头/开场</option>
            <option value="outro">片尾/鸣谢</option>
            <option value="poi_highlight">精彩空降点</option>
          </select>
          <button type="button" class="bh-mini-btn is-primary" data-skip-ui="save-mark">保存到本地</button>
        </div>
      </div>
      <div class="bh-settings-subtitle">搬运视频 YouTube 匹配</div>
      <div class="bh-advanced-filter">
        <div class="bh-skip-mark-row">
          <input type="text" class="bh-skip-input" data-role="yt-input" placeholder="填入 YouTube 链接或 11 位 ID" spellcheck="false" />
          <button type="button" class="bh-mini-btn" data-skip-ui="bind-yt">匹配</button>
        </div>
        <small class="bh-filter-help" data-role="yt-status">简介含 YouTube 链接时会自动查询 SponsorBlock</small>
      </div>
    </section>
    <div class="bh-toast" role="status" aria-live="polite"></div>
  `;
}

export interface SkipPanelHandlers {
  getState: () => SkipRuntimeState;
  getCurrentTime: () => number;
  seekTo: (sec: number) => void;
  addLocalSegment: (params: {
    start: number;
    end: number;
    category: SkipCategory;
  }) => Promise<void>;
  removeLocalSegment: (id: string) => Promise<void>;
  bindYouTubeId: (raw: string) => Promise<{
    youtubeId: string;
    status: UpstreamQueryStatus;
    segmentCount: number;
    error: string;
  }>;
}

export class FloatingPanel {
  public settingsPanelOpen = false;
  public skipPanelOpen = false;
  public panelPosition: PanelPosition | null = null;
  private markStartSec = 0;
  private markEndSec = 0;
  private dragState: PanelDragState | null = null;
  private suppressToggle = false;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly pendingSettingTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();

  private readonly getSettings: () => HelperSettings;
  private readonly shouldShow: () => boolean;
  private readonly isVideoMode: () => boolean;
  private readonly getPlaybackRate: () => number;
  private readonly onAction: (action: string) => Promise<unknown>;
  private readonly onSaveSettings: (values: Partial<HelperSettings>) => Promise<void>;
  private readonly onSavePosition: (position: PanelPosition) => Promise<void>;
  private readonly skipHandlers: SkipPanelHandlers;

  constructor(options: {
    getSettings: () => HelperSettings;
    shouldShow: () => boolean;
    isVideoMode: () => boolean;
    getPlaybackRate: () => number;
    onAction: (action: string) => Promise<unknown>;
    onSaveSettings: (values: Partial<HelperSettings>) => Promise<void>;
    onSavePosition: (position: PanelPosition) => Promise<void>;
    skipHandlers: SkipPanelHandlers;
  }) {
    this.getSettings = options.getSettings;
    this.shouldShow = options.shouldShow;
    this.isVideoMode = options.isVideoMode;
    this.getPlaybackRate = options.getPlaybackRate;
    this.onAction = options.onAction;
    this.onSaveSettings = options.onSaveSettings;
    this.onSavePosition = options.onSavePosition;
    this.skipHandlers = options.skipHandlers;
  }

  public ensure(): HTMLElement {
    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement("aside");
      root.id = ROOT_ID;
      root.setAttribute("aria-label", "哔哩哔哩视频助手");
      root.innerHTML = panelMarkup();
      this.bindEvents(root);
      document.documentElement.appendChild(root);
    }

    root.hidden = !this.shouldShow();
    this.render();
    return root;
  }

  public hide(): void {
    const root = document.getElementById(ROOT_ID);
    if (root) root.hidden = true;
  }

  public render(): void {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;

    const settings = this.getSettings();
    const visible = this.shouldShow();
    root.hidden = !visible;

    const compactMode = !this.isVideoMode();
    root.classList.toggle("bh-home-mode", compactMode);
    root.classList.toggle("bh-collapsed", settings.panelCollapsed);
    root.setAttribute(
      "aria-label",
      compactMode ? "哔哩哔哩内容过滤助手" : "哔哩哔哩视频助手"
    );

    const brandText = root.querySelector(".bh-brand-text");
    if (brandText) brandText.textContent = compactMode ? "内容过滤" : "视频助手";

    const rate = this.getPlaybackRate();
    const rateNode = root.querySelector('[data-role="rate"]');
    if (rateNode) rateNode.textContent = `${formatRate(rate)}×`;

    const settingsButton = root.querySelector('[data-action="toggle-settings"]');
    const skipButton = root.querySelector('[data-action="toggle-skip-panel"]');
    settingsButton?.classList.toggle("is-active", this.settingsPanelOpen);
    skipButton?.classList.toggle("is-active", this.skipPanelOpen && !compactMode);

    const settingsPanel = root.querySelector<HTMLElement>(
      '[data-role="settings-panel"]'
    );
    if (settingsPanel) settingsPanel.hidden = !this.settingsPanelOpen;

    const skipPanel = root.querySelector<HTMLElement>('[data-role="skip-panel"]');
    if (skipPanel) skipPanel.hidden = !this.skipPanelOpen || compactMode;

    this.renderSkipInfo(root);

    for (const control of root.querySelectorAll("[data-setting]")) {
      const settingKey = (control as HTMLElement).dataset
        .setting as keyof HelperSettings;
      const value = settings[settingKey];
      if (control instanceof HTMLInputElement && control.type === "checkbox") {
        control.checked = Boolean(value);
      } else if (
        document.activeElement !== control &&
        (control instanceof HTMLTextAreaElement ||
          control instanceof HTMLSelectElement ||
          control instanceof HTMLInputElement)
      ) {
        control.value = String(value ?? "");
      }
    }

    const arrow = root.querySelector(".bh-brand-arrow");
    if (arrow) arrow.textContent = settings.panelCollapsed ? "▶" : "◀";

    requestAnimationFrame(() => {
      this.applyPosition(root);
      this.updateSettingsPanelSide(root);
    });
  }

  public applyPosition(root: HTMLElement | null = document.getElementById(ROOT_ID)): void {
    if (!root || root.hidden || !this.panelPosition) return;
    if (
      !Number.isFinite(this.panelPosition.x) ||
      !Number.isFinite(this.panelPosition.y)
    ) {
      this.panelPosition = null;
      return;
    }

    const inset = 8;
    const maxLeft = Math.max(inset, window.innerWidth - root.offsetWidth - inset);
    const maxTop = Math.max(inset, window.innerHeight - root.offsetHeight - inset);
    const left = inset + (maxLeft - inset) * clamp(this.panelPosition.x, 0, 1);
    const top = inset + (maxTop - inset) * clamp(this.panelPosition.y, 0, 1);

    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
    root.style.right = "auto";
    root.style.bottom = "auto";
    this.updateSettingsPanelSide(root);
  }

  public showToast(message: string): void {
    const root = document.getElementById(ROOT_ID);
    const toast = root?.querySelector(".bh-toast");
    if (!toast || root?.hidden) return;

    toast.textContent = message;
    toast.classList.add("is-visible");
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1800);
  }

  private renderSkipInfo(root: HTMLElement): void {
    const state = this.skipHandlers.getState();
    const countNode = root.querySelector('[data-role="skip-count"]');
    if (countNode) {
      countNode.textContent = String(state.segments.length);
      countNode.classList.toggle("has-items", state.segments.length > 0);
    }

    const summary = root.querySelector('[data-role="skip-summary"]');
    if (summary) {
      summary.textContent = `识别 ${state.segments.length} 片段 · 弹幕 ${state.danmakuCount} · 字幕 ${state.subtitleCueCount}`;
    }

    const ytStatus = root.querySelector<HTMLElement>('[data-role="yt-status"]');
    const ytBtn = root.querySelector<HTMLButtonElement>('[data-skip-ui="bind-yt"]');
    if (ytStatus) {
      ytStatus.classList.toggle("is-error", state.upstreamStatus === "error");
      if (state.upstreamStatus === "loading") {
        ytStatus.textContent = `已绑定 ${state.youtubeId} · 正在查询上游 SponsorBlock…`;
      } else if (state.upstreamStatus === "found") {
        ytStatus.textContent = `已绑定 ${state.youtubeId} · 已找到 ${state.upstreamSegmentCount} 个上游片段`;
      } else if (state.upstreamStatus === "empty") {
        ytStatus.textContent = `已绑定 ${state.youtubeId} · 上游库暂无该视频片段`;
      } else if (state.upstreamStatus === "error") {
        ytStatus.textContent = `已绑定 ${state.youtubeId} · 上游查询失败（${state.upstreamError}），请重试`;
      } else if (state.youtubeId) {
        ytStatus.textContent = `已绑定 ${state.youtubeId}（未开启上游查询）`;
      } else {
        ytStatus.textContent = "简介含 YouTube 链接时会自动查询 SponsorBlock";
      }
    }
    if (ytBtn) {
      ytBtn.textContent = state.upstreamStatus === "error" ? "重试" : "匹配";
    }

    const listEl = root.querySelector<HTMLElement>(
      '[data-role="skip-segment-list"]'
    );
    if (listEl) {
      if (state.segments.length === 0) {
        listEl.innerHTML = `<div class="bh-skip-empty">暂无识别到空降片段</div>`;
      } else {
        const sourceLabels: Record<string, string> = {
          local: "本地",
          upstream_sb: "上游SB",
          comment_desc: "简介/评论",
          hybrid: "弹幕+评论",
          danmaku: "弹幕聚类",
          subtitle: "字幕识别"
        };
        listEl.innerHTML = state.segments
          .map((seg) => {
            const meta = SKIP_CATEGORY_META[seg.category];
            const range =
              seg.actionType === "poi"
                ? formatTime(seg.start)
                : `${formatTime(seg.start)}-${formatTime(seg.end)}`;
            const src = sourceLabels[seg.source] || seg.source;
            const tierBadge =
              seg.confidence === "high"
                ? `<span class="bh-tier-tag is-high">高置信</span>`
                : `<span class="bh-tier-tag">疑似</span>`;
            const deleteBtn =
              seg.source === "local"
                ? `<button type="button" class="bh-skip-del" data-skip-del="${seg.id}" title="删除本地标记">×</button>`
                : "";
            return `
              <div class="bh-skip-item">
                <span class="bh-skip-dot" style="background:${meta.color}"></span>
                <button type="button" class="bh-skip-jump" data-skip-jump="${seg.start}" title="点击跳转到此处">
                  <span class="bh-skip-item-head"><strong>${meta.label}</strong>${tierBadge}</span>
                  <small>${range} · ${src}</small>
                </button>
                ${deleteBtn}
              </div>
            `;
          })
          .join("");
      }
    }

    const startLabel = root.querySelector('[data-role="mark-start-label"]');
    const endLabel = root.querySelector('[data-role="mark-end-label"]');
    if (startLabel) startLabel.textContent = formatTime(this.markStartSec);
    if (endLabel) endLabel.textContent = formatTime(this.markEndSec);
  }

  private updateSettingsPanelSide(
    root: HTMLElement | null = document.getElementById(ROOT_ID)
  ): void {
    if (!root || root.hidden) return;
    const rootRect = root.getBoundingClientRect();
    const openPanel = [
      root.querySelector<HTMLElement>('[data-role="settings-panel"]'),
      root.querySelector<HTMLElement>('[data-role="skip-panel"]')
    ].find((el) => el && !el.hidden);

    const panelWidth = openPanel?.offsetWidth || 306;
    root.classList.toggle("bh-settings-open-right", rootRect.left < panelWidth + 18);

    if (!openPanel) return;
    const inset = 8;
    const panelTop = clamp(
      rootRect.top,
      inset,
      Math.max(inset, window.innerHeight - openPanel.offsetHeight - inset)
    );
    openPanel.style.top = `${Math.round(panelTop - rootRect.top)}px`;
  }

  private saveCurrentPosition(root: HTMLElement): void {
    const inset = 8;
    const rect = root.getBoundingClientRect();
    const maxLeft = Math.max(inset, window.innerWidth - root.offsetWidth - inset);
    const maxTop = Math.max(inset, window.innerHeight - root.offsetHeight - inset);
    const xRange = Math.max(1, maxLeft - inset);
    const yRange = Math.max(1, maxTop - inset);

    const position: PanelPosition = {
      x: clamp((rect.left - inset) / xRange, 0, 1),
      y: clamp((rect.top - inset) / yRange, 0, 1)
    };
    this.panelPosition = position;
    void this.onSavePosition(position).catch(() => {});
  }

  private bindEvents(root: HTMLElement): void {
    root.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      const jumpBtn = target.closest<HTMLElement>("[data-skip-jump]");
      if (jumpBtn?.dataset.skipJump) {
        this.skipHandlers.seekTo(Number(jumpBtn.dataset.skipJump) || 0);
        return;
      }

      const delBtn = target.closest<HTMLElement>("[data-skip-del]");
      if (delBtn?.dataset.skipDel) {
        void this.skipHandlers.removeLocalSegment(delBtn.dataset.skipDel).then(() => {
          this.showToast("已删除本地标记");
        });
        return;
      }

      const skipUiBtn = target.closest<HTMLElement>("[data-skip-ui]");
      if (skipUiBtn?.dataset.skipUi) {
        const uiAction = skipUiBtn.dataset.skipUi;
        if (uiAction === "mark-start") {
          this.markStartSec = this.skipHandlers.getCurrentTime();
          this.render();
        } else if (uiAction === "mark-end") {
          this.markEndSec = this.skipHandlers.getCurrentTime();
          this.render();
        } else if (uiAction === "save-mark") {
          const categorySelect = root.querySelector<HTMLSelectElement>(
            '[data-role="mark-category"]'
          );
          const category = (categorySelect?.value || "sponsor") as SkipCategory;
          void this.skipHandlers
            .addLocalSegment({
              start: this.markStartSec,
              end: this.markEndSec,
              category
            })
            .then(() => this.showToast("已保存本地空降标记"))
            .catch((err) =>
              this.showToast(err instanceof Error ? err.message : "保存失败")
            );
        } else if (uiAction === "bind-yt") {
          const input = root.querySelector<HTMLInputElement>(
            '[data-role="yt-input"]'
          );
          const rawValue =
            input?.value.trim() || this.skipHandlers.getState().youtubeId;
          void this.skipHandlers
            .bindYouTubeId(rawValue)
            .then((res) => {
              if (res.status === "found") {
                this.showToast(
                  `已匹配 ${res.youtubeId}，找到 ${res.segmentCount} 个片段`
                );
              } else if (res.status === "empty") {
                this.showToast(`已匹配 ${res.youtubeId}，上游库暂无片段`);
              } else if (res.status === "error") {
                this.showToast(
                  `已绑定 ${res.youtubeId}，上游查询失败：${res.error}`
                );
              } else {
                this.showToast(`已绑定 ${res.youtubeId}`);
              }
            })
            .catch((err) =>
              this.showToast(err instanceof Error ? err.message : "匹配失败")
            );
        }
        return;
      }

      const button = target.closest<HTMLElement>("[data-action]");
      if (!button?.dataset.action) return;
      if (button.dataset.action === "toggle-panel" && this.suppressToggle) {
        event.preventDefault();
        return;
      }
      void this.onAction(button.dataset.action);
    });

    root.addEventListener("change", (event) => {
      const control =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-setting]")
          : null;
      const settingKey = control?.dataset.setting;
      if (!settingKey || !(settingKey in DEFAULT_SETTINGS)) return;
      clearTimeout(this.pendingSettingTimers.get(settingKey));
      this.pendingSettingTimers.delete(settingKey);
      void this.onSaveSettings({
        [settingKey]: getSettingControlValue(control)
      } as Partial<HelperSettings>);
    });

    root.addEventListener("input", (event) => {
      const control =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-setting]")
          : null;
      const settingKey = control?.dataset.setting;
      if (
        !settingKey ||
        !(settingKey in DEFAULT_SETTINGS) ||
        !control?.matches('textarea, input[type="number"]')
      ) {
        return;
      }
      clearTimeout(this.pendingSettingTimers.get(settingKey));
      const timer = setTimeout(() => {
        this.pendingSettingTimers.delete(settingKey);
        void this.onSaveSettings({
          [settingKey]: getSettingControlValue(control)
        } as Partial<HelperSettings>);
      }, 300);
      this.pendingSettingTimers.set(settingKey, timer);
    });

    const handle = root.querySelector<HTMLElement>(".bh-brand");
    handle?.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || root.hidden) return;
      const rect = root.getBoundingClientRect();
      this.dragState = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startLeft: rect.left,
        startTop: rect.top,
        moved: false
      };
      root.classList.add("bh-dragging");
      handle.setPointerCapture?.(event.pointerId);
    });

    handle?.addEventListener("pointermove", (event) => {
      if (!this.dragState || this.dragState.pointerId !== event.pointerId) return;
      const deltaX = event.clientX - this.dragState.startX;
      const deltaY = event.clientY - this.dragState.startY;
      if (!this.dragState.moved && Math.hypot(deltaX, deltaY) < 4) return;

      this.dragState.moved = true;
      event.preventDefault();
      const inset = 8;
      const maxLeft = Math.max(inset, window.innerWidth - root.offsetWidth - inset);
      const maxTop = Math.max(inset, window.innerHeight - root.offsetHeight - inset);

      root.style.left = `${Math.round(
        clamp(this.dragState.startLeft + deltaX, inset, maxLeft)
      )}px`;
      root.style.top = `${Math.round(
        clamp(this.dragState.startTop + deltaY, inset, maxTop)
      )}px`;
      root.style.right = "auto";
      root.style.bottom = "auto";
      this.updateSettingsPanelSide(root);
    });

    const endDrag = (event: PointerEvent) => {
      if (!this.dragState || this.dragState.pointerId !== event.pointerId) return;
      const moved = this.dragState.moved;
      this.dragState = null;
      root.classList.remove("bh-dragging");

      if (moved) {
        this.suppressToggle = true;
        this.saveCurrentPosition(root);
        setTimeout(() => {
          this.suppressToggle = false;
        }, 0);
      }
    };

    handle?.addEventListener("pointerup", endDrag);
    handle?.addEventListener("pointercancel", endDrag);
  }
}
