import type { SkipSegment, SubtitleCue } from "./skipTypes.ts";

const STRONG_SUBTITLE_AD_RE =
  /(?:感谢.{0,14}(?:赞助|大力支持|爸爸)|本期视频由.{0,14}赞助|金主爸爸|评论区置顶.{0,10}(?:链接|蓝链)|下方.{0,8}蓝链|点击.{0,8}蓝链|专属(?:优惠|福利|链接|价格)|领券|优惠码|下单.{0,6}立减|扫码.{0,8}领取|限时福利|品牌方|恰饭)/;

const MEDIUM_SUBTITLE_AD_RE =
  /(?:优惠|折扣|买一送一|满减|官方旗舰店|正品保障|活动价|到手价|免费试用|安利给大家|推荐给大家|分享一款|最近一直在用|链接放.{0,6}评论区|置顶评论|立省|直降)/;

export interface RawBiliSubtitleTrack {
  lan?: string;
  subtitle_url?: string;
}

export function selectBestSubtitleUrl(
  subtitles: readonly RawBiliSubtitleTrack[]
): string {
  if (!Array.isArray(subtitles) || subtitles.length === 0) return "";

  const normalized = subtitles
    .map((item) => ({
      lan: String(item?.lan || "").toLowerCase(),
      url: String(item?.subtitle_url || "").trim()
    }))
    .filter((item) => Boolean(item.url));

  if (!normalized.length) return "";

  const priorityPick =
    normalized.find((item) =>
      ["zh-cn", "zh-hans", "zh-hant"].includes(item.lan)
    ) ||
    normalized.find((item) => item.lan === "ai-zh") ||
    normalized.find((item) => item.lan.includes("zh"));

  if (!priorityPick) return "";
  return priorityPick.url.startsWith("//")
    ? `https:${priorityPick.url}`
    : priorityPick.url;
}

interface ScoredCue {
  from: number;
  to: number;
  weight: number;
  isStrong: boolean;
}

export function analyzeSubtitles(params: {
  cues: SubtitleCue[];
  duration: number;
  commercialPrior: boolean;
}): SkipSegment[] {
  const { cues, duration, commercialPrior } = params;
  if (duration <= 0 || !Array.isArray(cues) || cues.length === 0) return [];

  const scored: ScoredCue[] = [];
  for (const cue of cues) {
    const text = String(cue.content || "").trim();
    if (!text) continue;
    const isStrong = STRONG_SUBTITLE_AD_RE.test(text);
    const isMedium = !isStrong && MEDIUM_SUBTITLE_AD_RE.test(text);
    if (!isStrong && !isMedium) continue;

    const from = Math.max(0, Number(cue.from) || 0);
    const to = Math.min(duration, Math.max(from + 1, Number(cue.to) || from + 2));
    scored.push({
      from,
      to,
      weight: isStrong ? 3 : 1,
      isStrong
    });
  }

  if (scored.length === 0) return [];

  const clusters: ScoredCue[][] = [];
  let current: ScoredCue[] = [scored[0]];

  for (let i = 1; i < scored.length; i += 1) {
    const prev = current[current.length - 1];
    if (scored[i].from - prev.to <= 12) {
      current.push(scored[i]);
    } else {
      clusters.push(current);
      current = [scored[i]];
    }
  }
  clusters.push(current);

  const segments: SkipSegment[] = [];

  for (const cluster of clusters) {
    const strongCount = cluster.filter((c) => c.isStrong).length;
    const totalScore = cluster.reduce((sum, c) => sum + c.weight, 0);
    const windowSpan = cluster[cluster.length - 1].to - cluster[0].from;

    const validWindow =
      (strongCount >= 2 || (strongCount >= 1 && cluster.length >= 2 && totalScore >= 4)) &&
      windowSpan <= 240;
    if (!validWindow) continue;

    const start = Math.max(0, Number((cluster[0].from - 1.5).toFixed(2)));
    let end = Math.min(duration, Number((cluster[cluster.length - 1].to + 1.5).toFixed(2)));
    if (end >= duration - 3) {
      end = Math.max(start + 1, Number((duration - 0.5).toFixed(2)));
    }

    const len = end - start;
    if (len < 10 || len > 240 || len / duration > 0.55) continue;

    const hasPriorBoost = commercialPrior && strongCount >= 2;

    segments.push({
      id: `sub_sp_${Math.round(start)}_${Math.round(end)}`,
      start,
      end,
      category: "sponsor",
      actionType: "skip",
      confidence: "medium",
      score: hasPriorBoost ? 0.78 : 0.64,
      source: "subtitle",
      label: hasPriorBoost ? "字幕识别疑似恰饭" : "字幕疑似恰饭"
    });
  }

  return segments;
}
