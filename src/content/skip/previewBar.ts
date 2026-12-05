import { SKIP_CATEGORY_META, type SkipSegment } from "../../shared/skipTypes.ts";

const BAR_ID = "xbs-preview-bar";

export class PreviewBar {
  private segments: SkipSegment[] = [];
  private duration = 0;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.render();
  }

  public update(segments: SkipSegment[], duration: number): void {
    this.segments = segments;
    this.duration = duration;
    this.render();
  }

  public clear(): void {
    this.segments = [];
    this.render();
  }

  public ensureMounted(): HTMLElement | null {
    const container =
      document.querySelector(".bpx-player-progress-schedule") ||
      document.querySelector(".bpx-player-progress-wrap");
    if (!container) return null;

    let bar = document.getElementById(BAR_ID);
    if (!bar || bar.parentElement !== container) {
      bar?.remove();
      bar = document.createElement("div");
      bar.id = BAR_ID;
      container.appendChild(bar);
    }
    return bar;
  }

  public render(): void {
    const bar = this.ensureMounted();
    if (!bar) return;

    if (!this.enabled || this.duration <= 0 || this.segments.length === 0) {
      bar.innerHTML = "";
      bar.hidden = true;
      return;
    }

    bar.hidden = false;
    const fragment = document.createDocumentFragment();

    for (const seg of this.segments) {
      const meta = SKIP_CATEGORY_META[seg.category];
      const item = document.createElement("div");
      item.className = "xbs-preview-segment";
      if (seg.actionType === "poi") {
        item.classList.add("is-poi");
      }
      if (seg.confidence === "medium") {
        item.classList.add("is-medium");
      }

      const leftPct = Math.min(100, Math.max(0, (seg.start / this.duration) * 100));
      item.style.left = `${leftPct.toFixed(3)}%`;
      item.style.backgroundColor = meta.color;

      if (seg.actionType !== "poi") {
        const widthPct = Math.min(
          100 - leftPct,
          Math.max(0.35, ((seg.end - seg.start) / this.duration) * 100)
        );
        item.style.width = `${widthPct.toFixed(3)}%`;
      }

      item.title = `${meta.label} (${seg.label})`;
      fragment.appendChild(item);
    }

    bar.innerHTML = "";
    bar.appendChild(fragment);
  }
}
