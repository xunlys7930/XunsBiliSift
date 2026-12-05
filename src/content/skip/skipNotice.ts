import { SKIP_CATEGORY_META, type SkipSegment } from "../../shared/skipTypes.ts";

const NOTICE_ID = "xbs-skip-notice";

export type SkipNoticeMode = "hidden" | "skipped" | "manual";

export class SkipNotice {
  private mode: SkipNoticeMode = "hidden";
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private onUndoCallback: (() => void) | null = null;
  private onSkipCallback: (() => void) | null = null;
  private currentSegmentId = "";

  public getMode(): SkipNoticeMode {
    return this.mode;
  }

  public getSegmentId(): string {
    return this.currentSegmentId;
  }

  public triggerPrimaryAction(): boolean {
    if (this.mode === "skipped" && this.onUndoCallback) {
      this.onUndoCallback();
      return true;
    }
    if (this.mode === "manual" && this.onSkipCallback) {
      this.onSkipCallback();
      return true;
    }
    return false;
  }

  public showSkipped(segment: SkipSegment, onUndo: () => void): void {
    const meta = SKIP_CATEGORY_META[segment.category];
    this.mode = "skipped";
    this.currentSegmentId = segment.id;
    this.onUndoCallback = onUndo;
    this.onSkipCallback = null;

    const el = this.ensureElement();
    el.hidden = false;
    el.innerHTML = `
      <div class="xbs-notice-body">
        <span class="xbs-notice-dot" style="background:${meta.color}"></span>
        <span class="xbs-notice-text">已自动跳过 <strong>${meta.label}</strong></span>
        <button type="button" class="xbs-notice-btn" data-xbs-notice="undo">撤销 (Backspace)</button>
        <button type="button" class="xbs-notice-close" data-xbs-notice="close" title="关闭">×</button>
      </div>
      <div class="xbs-notice-progress"></div>
    `;

    this.restartAutoHide(5000);
  }

  public showManual(
    segment: SkipSegment,
    timeRange: string,
    onSkip: () => void
  ): void {
    const meta = SKIP_CATEGORY_META[segment.category];
    this.mode = "manual";
    this.currentSegmentId = segment.id;
    this.onSkipCallback = onSkip;
    this.onUndoCallback = null;

    const el = this.ensureElement();
    el.hidden = false;
    el.innerHTML = `
      <div class="xbs-notice-body">
        <span class="xbs-notice-dot" style="background:${meta.color}"></span>
        <span class="xbs-notice-text">疑似<strong>${meta.label}</strong> ${timeRange}</span>
        <button type="button" class="xbs-notice-btn is-primary" data-xbs-notice="skip">跳过 (Enter)</button>
        <button type="button" class="xbs-notice-close" data-xbs-notice="close" title="忽略">×</button>
      </div>
    `;

    this.restartAutoHide(8000);
  }

  public hide(): void {
    this.mode = "hidden";
    this.currentSegmentId = "";
    this.onUndoCallback = null;
    this.onSkipCallback = null;
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    const el = document.getElementById(NOTICE_ID);
    if (el) el.hidden = true;
  }

  private restartAutoHide(ms: number): void {
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.hide(), ms);
  }

  private ensureElement(): HTMLElement {
    const parent =
      document.querySelector(".bpx-player-video-area") ||
      document.querySelector(".bpx-player-container") ||
      document.body;

    let el = document.getElementById(NOTICE_ID);
    if (!el || el.parentElement !== parent) {
      el?.remove();
      el = document.createElement("div");
      el.id = NOTICE_ID;
      el.hidden = true;
      el.addEventListener("click", (event) => {
        const target =
          event.target instanceof Element
            ? event.target.closest<HTMLElement>("[data-xbs-notice]")
            : null;
        const action = target?.dataset.xbsNotice;
        if (!action) return;
        event.stopPropagation();

        if (action === "undo") {
          const cb = this.onUndoCallback;
          this.hide();
          cb?.();
        } else if (action === "skip") {
          const cb = this.onSkipCallback;
          this.hide();
          cb?.();
        } else if (action === "close") {
          this.hide();
        }
      });
      parent.appendChild(el);
    }

    return el;
  }
}
