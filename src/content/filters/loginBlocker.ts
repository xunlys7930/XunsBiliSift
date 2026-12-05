import { setBlockLoginModalAttribute } from "./pageModes.ts";

const USER_LOGIN_TRIGGER_SELECTOR = [
  ".header-login-entry",
  ".header-avatar-unlogin-wrap",
  'a[href*="passport.bilibili.com"]',
  ".login-btn",
  ".reply-box-login",
  ".bpx-player-dm-btn-login",
  ".video-toolbar-left-item",
  ".follow-btn",
  ".bili-dyn-action",
  ".reply-btn"
].join(",");

const MODAL_CLOSE_SELECTOR = [
  ".bili-mini-close-icon",
  ".close",
  ".close-btn",
  '[class*="close"]'
].join(",");

export class AutoLoginBlocker {
  private allowUntil = 0;
  private restoreTimer: ReturnType<typeof setTimeout> | null = null;
  private initialized = false;
  private isSelfClosing = false;

  private readonly shouldBlock: () => boolean;
  private readonly onAutoModalDismissed: () => void;
  private readonly rootElementId: string;

  constructor(options: {
    shouldBlock: () => boolean;
    onAutoModalDismissed: () => void;
    rootElementId: string;
  }) {
    this.shouldBlock = options.shouldBlock;
    this.onAutoModalDismissed = options.onAutoModalDismissed;
    this.rootElementId = options.rootElementId;
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const handleUserPointerOrClick = (event: Event) => {
      if (this.isSelfClosing || !this.shouldBlock()) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(`#${this.rootElementId}`)) return;

      const modalRoot = target.closest(".bili-mini-login-wrapper, .bili-mini-mask");
      if (modalRoot) {
        if (target.closest(MODAL_CLOSE_SELECTOR)) return;
        this.grantUserLoginWindow(15000);
        return;
      }

      if (this.isUserLoginTrigger(target)) {
        this.grantUserLoginWindow(10000);
      }
    };

    document.addEventListener("pointerdown", handleUserPointerOrClick, true);
    document.addEventListener("click", handleUserPointerOrClick, true);
  }

  public syncAndSweep(): void {
    const active = this.shouldBlock() && Date.now() >= this.allowUntil;
    setBlockLoginModalAttribute(active);
    if (active) {
      this.sweepAutoLoginModals();
    }
  }

  private grantUserLoginWindow(durationMs: number): void {
    this.allowUntil = Math.max(this.allowUntil, Date.now() + durationMs);
    setBlockLoginModalAttribute(false);

    if (this.restoreTimer) clearTimeout(this.restoreTimer);
    this.restoreTimer = setTimeout(() => {
      this.restoreTimer = null;
      const modalVisible = Boolean(
        document.querySelector(".bili-mini-mask, .bili-mini-login-wrapper")
      );
      if (modalVisible) {
        this.grantUserLoginWindow(5000);
        return;
      }
      this.syncAndSweep();
    }, durationMs + 100);
  }

  private isUserLoginTrigger(target: Element): boolean {
    if (target.closest(USER_LOGIN_TRIGGER_SELECTOR)) return true;
    const clickable = target.closest("button, a, [role='button']");
    if (!clickable) return false;
    const text = (clickable.textContent || "").replace(/\s+/g, "");
    return text.length > 0 && text.length <= 12 && text.includes("登录");
  }

  private sweepAutoLoginModals(): void {
    let dismissedAny = false;

    const modalNodes = document.querySelectorAll<HTMLElement>(
      ".bili-mini-mask, .bili-mini-login-wrapper, .login-panel-popover"
    );
    for (const modal of modalNodes) {
      if (modal.closest(`#${this.rootElementId}`)) continue;
      modal.setAttribute("data-bili-helper-login-modal", "");
      const closeBtn = modal.querySelector<HTMLElement>(MODAL_CLOSE_SELECTOR);
      if (closeBtn) {
        this.isSelfClosing = true;
        try {
          closeBtn.click();
        } finally {
          this.isSelfClosing = false;
        }
      }
      dismissedAny = true;
    }

    for (const dialog of document.querySelectorAll<HTMLElement>(
      ".bpx-player-dialog-wrap"
    )) {
      const text = (dialog.textContent || "").replace(/\s+/g, "");
      if (text.includes("登录")) {
        dialog.setAttribute("data-bili-helper-login-modal", "");
        const closeBtn = dialog.querySelector<HTMLElement>(MODAL_CLOSE_SELECTOR);
        if (closeBtn) {
          this.isSelfClosing = true;
          try {
            closeBtn.click();
          } finally {
            this.isSelfClosing = false;
          }
        }
        dismissedAny = true;
      }
    }

    for (const el of document.querySelectorAll<HTMLElement>(
      ".login-tip, .bottom-login-banner, .unlogin-popover, .vip-login-tip, .login-popover-wrap"
    )) {
      el.setAttribute("data-bili-helper-login-modal", "");
    }

    if (dismissedAny) {
      if (document.body?.style.overflow === "hidden") {
        document.body.style.overflow = "";
      }
      if (document.documentElement.style.overflow === "hidden") {
        document.documentElement.style.overflow = "";
      }
      this.onAutoModalDismissed();
    }
  }
}
