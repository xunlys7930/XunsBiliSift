export const ALL_HIDDEN_ATTRS = [
  "data-bili-helper-charge-video",
  "data-bili-helper-home-ad",
  "data-bili-helper-promoted-video",
  "data-bili-helper-content-type",
  "data-bili-helper-advanced-filter",
  "data-bili-helper-sidebar-ad",
  "data-bili-helper-activity-banner"
] as const;

export function isHiddenByHelper(element: Element): boolean {
  for (const attr of ALL_HIDDEN_ATTRS) {
    if (element.hasAttribute(attr)) return true;
  }
  return false;
}

export function isPureSkeletonCard(card: Element): boolean {
  if (card.matches(".load-more-anchor") || card.closest(".load-more-anchor")) {
    return true;
  }
  if (card.querySelector("a[href]")) return false;
  return Boolean(
    card.matches(".bili-video-card__skeleton:not(.hide), .floor-skeleton") ||
      card.querySelector(".bili-video-card__skeleton:not(.hide), .floor-skeleton")
  );
}

export class HomeRefillGuardian {
  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  private restoreTimer: ReturnType<typeof setTimeout> | null = null;
  private retryCount = 0;
  private lastUnlockAt = 0;
  private lastWheelWakeAt = 0;
  private lastVisibleRealCount = 0;
  private lastScrollY = 0;

  private readonly shouldRun: () => boolean;

  constructor(shouldRun: () => boolean) {
    this.shouldRun = shouldRun;
  }

  public reset(): void {
    if (this.checkTimer) {
      clearTimeout(this.checkTimer);
      this.checkTimer = null;
    }
    this.retryCount = 0;
    this.lastUnlockAt = 0;
    this.lastWheelWakeAt = 0;
    this.lastVisibleRealCount = 0;
    this.lastScrollY = window.scrollY;
  }

  public onUserScroll(): void {
    const currentY = window.scrollY;
    if (currentY < this.lastScrollY - 120) {
      this.retryCount = 0;
    }
    this.lastScrollY = currentY;
    this.scheduleCheck(650);
  }

  public onUserWheel(event?: WheelEvent): void {
    if (!this.shouldRun()) return;
    this.retryCount = 0;

    if (!event || event.deltaY > 0) {
      const now = Date.now();
      if (now - this.lastWheelWakeAt >= 400) {
        this.lastWheelWakeAt = now;
        this.scheduleCheck(180);
      }
    }
  }

  public scheduleCheck(delayMs = 650): void {
    if (!this.shouldRun()) return;
    if (this.checkTimer) clearTimeout(this.checkTimer);
    this.checkTimer = setTimeout(() => {
      this.checkTimer = null;
      this.inspectAndUnlock();
    }, delayMs);
  }

  private inspectAndUnlock(): void {
    if (!this.shouldRun()) return;

    const containers = document.querySelectorAll(
      ".recommended-container_floor-aside .container, .feed2 .container"
    );
    if (!containers.length) return;

    let visibleRealCount = 0;
    let hiddenByHelperCount = 0;
    let anchorInViewport = false;
    const unlockTargets: HTMLElement[] = [];

    for (const container of containers) {
      for (const child of container.children) {
        if (child.matches(".load-more-anchor")) {
          const rect = child.getBoundingClientRect();
          if (
            rect.height > 0 &&
            rect.top < window.innerHeight + 200 &&
            rect.bottom > 0
          ) {
            anchorInViewport = true;
            unlockTargets.push(child as HTMLElement);
          }
          continue;
        }
        if (isHiddenByHelper(child)) {
          hiddenByHelperCount += 1;
          continue;
        }
        if (isPureSkeletonCard(child)) {
          const rect = child.getBoundingClientRect();
          if (
            rect.height > 0 &&
            rect.top < window.innerHeight + 160 &&
            rect.bottom > 0
          ) {
            unlockTargets.push(child as HTMLElement);
          }
          continue;
        }
        if (child.querySelector("a[href]")) {
          visibleRealCount += 1;
        }
      }
    }

    if (visibleRealCount > this.lastVisibleRealCount) {
      this.retryCount = 0;
    }
    this.lastVisibleRealCount = visibleRealCount;

    const now = Date.now();
    if (hiddenByHelperCount === 0) {
      this.retryCount = 0;
      return;
    }

    if (
      (!anchorInViewport && unlockTargets.length < 2) ||
      this.retryCount >= 4 ||
      now - this.lastUnlockAt < 1100
    ) {
      return;
    }

    this.lastUnlockAt = now;
    this.retryCount += 1;

    const previousTransforms = unlockTargets.map((node) => ({
      node,
      transform: node.style.transform
    }));

    for (const { node } of previousTransforms) {
      node.style.transform = "translateY(200vh)";
    }

    if (this.restoreTimer) clearTimeout(this.restoreTimer);
    this.restoreTimer = setTimeout(() => {
      this.restoreTimer = null;
      for (const { node, transform } of previousTransforms) {
        if (node.isConnected) {
          node.style.transform = transform;
        }
      }

      const docEl = document.documentElement;
      const nearBottom =
        window.scrollY > 20 &&
        docEl.scrollHeight - (window.scrollY + window.innerHeight) <= 40;
      if (nearBottom) {
        window.scrollBy(0, -2);
        requestAnimationFrame(() => {
          window.scrollBy(0, 2);
          window.dispatchEvent(new Event("scroll"));
          window.dispatchEvent(new Event("resize"));
        });
      } else {
        window.dispatchEvent(new Event("scroll"));
        window.dispatchEvent(new Event("resize"));
      }

      this.scheduleCheck(1300);
    }, 60);
  }
}
