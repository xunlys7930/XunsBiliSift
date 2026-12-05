import {
  CONTENT_TYPE_DEFINITIONS,
  DEFAULT_SETTINGS,
  type HelperSettings,
  type PanelPosition
} from "../../shared/settings.ts";
import { ROOT_ID } from "../filters/domFilter.ts";
import { formatRate } from "../player/videoController.ts";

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
          <span><strong>播放页广告</strong><small>右侧轮播、游戏推广与视频下方广告</small></span>
          <input type="checkbox" data-setting="hideSidebarAds" />
        </label>
        <label class="bh-setting-row">
          <span><strong>活动推广横幅</strong><small>视频下方官方活动征集横幅</small></span>
          <input type="checkbox" data-setting="hideActivityBanners" />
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
    <div class="bh-toast" role="status" aria-live="polite"></div>
  `;
}

export class FloatingPanel {
  public settingsPanelOpen = false;
  public panelPosition: PanelPosition | null = null;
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

  constructor(options: {
    getSettings: () => HelperSettings;
    shouldShow: () => boolean;
    isVideoMode: () => boolean;
    getPlaybackRate: () => number;
    onAction: (action: string) => Promise<unknown>;
    onSaveSettings: (values: Partial<HelperSettings>) => Promise<void>;
    onSavePosition: (position: PanelPosition) => Promise<void>;
  }) {
    this.getSettings = options.getSettings;
    this.shouldShow = options.shouldShow;
    this.isVideoMode = options.isVideoMode;
    this.getPlaybackRate = options.getPlaybackRate;
    this.onAction = options.onAction;
    this.onSaveSettings = options.onSaveSettings;
    this.onSavePosition = options.onSavePosition;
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
    settingsButton?.classList.toggle("is-active", this.settingsPanelOpen);

    const settingsPanel = root.querySelector<HTMLElement>(
      '[data-role="settings-panel"]'
    );
    if (settingsPanel) settingsPanel.hidden = !this.settingsPanelOpen;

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

  private updateSettingsPanelSide(
    root: HTMLElement | null = document.getElementById(ROOT_ID)
  ): void {
    if (!root || root.hidden) return;
    const rootRect = root.getBoundingClientRect();
    const panel = root.querySelector<HTMLElement>('[data-role="settings-panel"]');
    const panelWidth = panel?.offsetWidth || 306;
    root.classList.toggle("bh-settings-open-right", rootRect.left < panelWidth + 18);

    if (!panel || panel.hidden) return;
    const inset = 8;
    const panelTop = clamp(
      rootRect.top,
      inset,
      Math.max(inset, window.innerHeight - panel.offsetHeight - inset)
    );
    panel.style.top = `${Math.round(panelTop - rootRect.top)}px`;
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
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-action]")
          : null;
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
