import {
  type ConfidenceTier,
  type DanmakuItem,
  type SegmentSource,
  type SkipCategory,
  type SkipSegment,
  type VideoCommentItem,
  type VideoViewPoint
} from "./skipTypes.ts";

const SPONSOR_WORD_RE = /(?:恰饭|商单|赞助|推广|广告|带货|金主|口播|买买买|种草)/;
const INTRO_WORD_RE = /(?:片头|开场|op|intro)/i;
const OUTRO_WORD_RE = /(?:片尾|鸣谢|ed|outro|下期预告|片尾曲)/i;
const SELFPROMO_WORD_RE = /(?:自推|关注|一键三连|三连|点赞投币|周边|小店|粉丝群|充电)/;

const POINTER_KEYWORD_RE =
  /(?:空降|指路|跳到|拉到|正片|恰饭|广告|跳过|直接|结束|右方向键|按→|坐标|着陆)/;
const POINTER_NEGATIVE_RE =
  /(?:比分|比例|价格|多少钱|原曲|bgm|出处|几比几|几分几秒|几点|年份|版本号)/i;

const HARD_AD_MARKER_RE =
  /(?:恰饭|商单|恭喜接广|接广|广子|广告|金主爸爸|金主|甲方|带货|赞助)/;
const SOFT_AD_SLANG_RE =
  /(?:零帧起手|零桢起手|零桢起步|丝滑小连招|丝滑连招|触发连招|猝不及防|防不胜防|图穷匕见|话锋一转|点明中心主旨)/;
const START_MARKER_RE =
  /(?:猝不及防|防不胜防|图穷匕见|丝滑|恰饭|广告|来了来了|转折|带货|商单|开始带货|零帧起手|零桢起手|零桢起步|触发连招|恭喜接广|接广|金主|甲方)/;
const LANDING_MARKER_RE =
  /(?:感谢指路|空降成功|安全着陆|欢迎回来|恰饭结束|广告结束|正片开始|指挥部|终于结束)/;
const HYPE_MARKER_RE =
  /(?:前方高能|高能预警|名场面|awsl|笑死|泪目|神回|好听|燃起来了|帅炸|太强了)/i;

const COMMERCIAL_PRIOR_RE =
  /(?:推广|商单|赞助|恰饭|蓝链|评论区置顶|置顶评论|领券|优惠券|专属优惠|同款|购买链接|tb|jd|b23\.tv\/mall-|mall\.bilibili\.com|item\.jd\.com|taobao\.com|tb\.cn|tmall\.com)/i;

const CLOCK_TIME_RE = /(?:(\d{1,2})[:：])?(\d{1,2})[:：]([0-5]\d)/g;
const SPOKEN_TIME_RE = /(\d{1,2})\s*分\s*([0-5]?\d)\s*秒?/g;
const DOT_TIME_RE =
  /(?:空降|指路|跳到|拉到|正片)\s*(\d{1,2})[.。·]([0-5]\d)/g;

const SOURCE_PRIORITY: Record<SegmentSource, number> = {
  local: 5,
  upstream_sb: 4,
  comment_desc: 3,
  hybrid: 2,
  danmaku: 1,
  subtitle: 0.8
};

export function extractYouTubeVideoId(text: string): string | null {
  const input = String(text || "").trim();
  if (!input) return null;

  const urlMatch = input.match(
    /(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (urlMatch?.[1]) return urlMatch[1];

  const plainMatch = input.match(/^[a-zA-Z0-9_-]{11}$/);
  return plainMatch ? plainMatch[0] : null;
}

function parseClockMatch(
  hoursRaw: string | undefined,
  minsRaw: string,
  secsRaw: string
): number | null {
  const hours = hoursRaw ? Number(hoursRaw) : 0;
  const mins = Number(minsRaw);
  const secs = Number(secsRaw);
  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(mins) ||
    !Number.isFinite(secs) ||
    secs >= 60 ||
    (!hoursRaw && mins >= 120) ||
    (hoursRaw && mins >= 60)
  ) {
    return null;
  }
  return hours * 3600 + mins * 60 + secs;
}

export function extractTimestampsFromText(text: string): number[] {
  const results: number[] = [];

  for (const match of text.matchAll(CLOCK_TIME_RE)) {
    const sec = parseClockMatch(match[1], match[2], match[3]);
    if (sec !== null) results.push(sec);
  }
  for (const match of text.matchAll(SPOKEN_TIME_RE)) {
    const sec = parseClockMatch(undefined, match[1], match[2]);
    if (sec !== null) results.push(sec);
  }
  for (const match of text.matchAll(DOT_TIME_RE)) {
    const sec = parseClockMatch(undefined, match[1], match[2]);
    if (sec !== null) results.push(sec);
  }

  return results;
}

export function hasCommercialPrior(
  desc: string,
  comments: VideoCommentItem[]
): boolean {
  if (COMMERCIAL_PRIOR_RE.test(desc)) return true;
  for (const comment of comments) {
    if ((comment.isTop || comment.likes >= 50) && COMMERCIAL_PRIOR_RE.test(comment.text)) {
      return true;
    }
  }
  return false;
}

function classifyLabelCategory(label: string): SkipCategory | null {
  if (SPONSOR_WORD_RE.test(label)) return "sponsor";
  if (INTRO_WORD_RE.test(label)) return "intro";
  if (OUTRO_WORD_RE.test(label)) return "outro";
  if (SELFPROMO_WORD_RE.test(label)) return "selfpromo";
  return null;
}

function clampSegmentBounds(
  start: number,
  end: number,
  duration: number
): { start: number; end: number } | null {
  if (duration <= 0 || !Number.isFinite(duration)) return null;
  const s = Math.max(0, start);
  let e = Math.min(duration, end);
  if (e >= duration - 3) {
    e = Math.max(s + 1, duration - 0.5);
  }
  const len = e - s;
  if (len < 8 || len > 300 || len / duration > 0.6) return null;
  return { start: Number(s.toFixed(2)), end: Number(e.toFixed(2)) };
}

function parseTimelineLines(
  text: string,
  duration: number,
  sourceConfidence: ConfidenceTier
): { segments: SkipSegment[]; targets: number[] } {
  const segments: SkipSegment[] = [];
  const targets: number[] = [];

  const rangePattern =
    /(?:(\d{1,2})[:：])?(\d{1,2})[:：]([0-5]\d)\s*[-~—至到]+\s*(?:(\d{1,2})[:：])?(\d{1,2})[:：]([0-5]\d)\s*([^\r\n]*)/g;
  for (const match of text.matchAll(rangePattern)) {
    const s = parseClockMatch(match[1], match[2], match[3]);
    const e = parseClockMatch(match[4], match[5], match[6]);
    const labelText = match[7] || "";
    const category = classifyLabelCategory(labelText);
    if (s !== null && e !== null && e > s && category) {
      const bounded = clampSegmentBounds(s, e, duration);
      if (bounded) {
        segments.push({
          id: `cd_${category}_${Math.round(bounded.start)}_${Math.round(bounded.end)}`,
          start: bounded.start,
          end: bounded.end,
          category,
          actionType: "skip",
          confidence: sourceConfidence,
          score: sourceConfidence === "high" ? 0.9 : 0.72,
          source: "comment_desc",
          label: labelText.trim().slice(0, 24) || category
        });
      }
    }
  }

  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const timelineRows: { time: number; label: string }[] = [];

  for (const line of lines) {
    const lineMatch = line.match(
      /^(?:(\d{1,2})[:：])?(\d{1,2})[:：]([0-5]\d)\s+(.+)$/
    );
    if (lineMatch) {
      const t = parseClockMatch(lineMatch[1], lineMatch[2], lineMatch[3]);
      if (t !== null && t <= duration) {
        timelineRows.push({ time: t, label: lineMatch[4].trim() });
      }
      continue;
    }

    if (/(?:空降|指路|正片|恰饭|广告)/.test(line)) {
      for (const t of extractTimestampsFromText(line)) {
        if (t > 0 && t <= duration) targets.push(t);
      }
    }
  }

  timelineRows.sort((a, b) => a.time - b.time);
  for (let i = 0; i < timelineRows.length; i += 1) {
    const row = timelineRows[i];
    const category = classifyLabelCategory(row.label);
    if (!category) continue;
    const nextTime = timelineRows[i + 1]?.time ?? duration;
    const bounded = clampSegmentBounds(row.time, nextTime, duration);
    if (bounded) {
      segments.push({
        id: `tl_${category}_${Math.round(bounded.start)}_${Math.round(bounded.end)}`,
        start: bounded.start,
        end: bounded.end,
        category,
        actionType: "skip",
        confidence: sourceConfidence,
        score: sourceConfidence === "high" ? 0.88 : 0.7,
        source: "comment_desc",
        label: row.label.slice(0, 24)
      });
    }
  }

  return { segments, targets };
}

export function analyzeTextSources(params: {
  desc: string;
  viewPoints: VideoViewPoint[];
  comments: VideoCommentItem[];
  duration: number;
}): {
  segments: SkipSegment[];
  commentTargets: number[];
  commercialPrior: boolean;
} {
  const { desc, viewPoints, comments, duration } = params;
  const segments: SkipSegment[] = [];
  const commentTargets: number[] = [];
  const commercialPrior = hasCommercialPrior(desc, comments);

  for (const vp of viewPoints) {
    const category = classifyLabelCategory(vp.content);
    if (!category) continue;
    const bounded = clampSegmentBounds(vp.from, vp.to, duration);
    if (bounded) {
      segments.push({
        id: `vp_${category}_${Math.round(bounded.start)}_${Math.round(bounded.end)}`,
        start: bounded.start,
        end: bounded.end,
        category,
        actionType: "skip",
        confidence: "high",
        score: 0.95,
        source: "comment_desc",
        label: vp.content.slice(0, 24)
      });
    }
  }

  if (desc) {
    const res = parseTimelineLines(desc, duration, "high");
    segments.push(...res.segments);
    commentTargets.push(...res.targets);
  }

  for (const comment of comments) {
    if (!comment.isTop && comment.likes < 20) continue;
    const tier: ConfidenceTier =
      comment.isTop || comment.likes >= 100 ? "high" : "medium";
    const res = parseTimelineLines(comment.text, duration, tier);
    segments.push(...res.segments);
    commentTargets.push(...res.targets);
  }

  return {
    segments,
    commentTargets: [...new Set(commentTargets)],
    commercialPrior
  };
}

interface PointerVote {
  emitTime: number;
  targetTime: number;
  midKey: string;
  hasSponsorWord: boolean;
  hasSkipWord: boolean;
  hasHypeWord: boolean;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor((sorted.length - 1) * q))
  );
  return sorted[idx];
}

export function analyzeDanmaku(params: {
  danmakus: DanmakuItem[];
  duration: number;
  commercialPrior: boolean;
  commentTargets: number[];
}): SkipSegment[] {
  const { danmakus, duration, commercialPrior, commentTargets } = params;
  if (duration <= 0 || danmakus.length < 15) return [];

  const pointers: PointerVote[] = [];
  const startMarkers: { time: number; midKey: string; isHardAd: boolean }[] = [];
  const landingMarkers: { time: number; midKey: string }[] = [];
  const hypeMarkers: { time: number; midKey: string }[] = [];

  for (let i = 0; i < danmakus.length; i += 1) {
    const dm = danmakus[i];
    const text = dm.content.trim();
    if (!text) continue;
    const midKey = dm.midHash || `anon_${i}`;

    const isHardAd = HARD_AD_MARKER_RE.test(text);
    const isSoftSlang = SOFT_AD_SLANG_RE.test(text);
    if (isHardAd || isSoftSlang || START_MARKER_RE.test(text)) {
      startMarkers.push({ time: dm.progressSec, midKey, isHardAd });
    }
    if (LANDING_MARKER_RE.test(text)) {
      landingMarkers.push({ time: dm.progressSec, midKey });
    }
    if (HYPE_MARKER_RE.test(text)) {
      hypeMarkers.push({ time: dm.progressSec, midKey });
    }

    if (!POINTER_KEYWORD_RE.test(text) || POINTER_NEGATIVE_RE.test(text)) {
      continue;
    }

    const timestamps = extractTimestampsFromText(text);
    if (!timestamps.length) continue;

    for (const target of timestamps) {
      if (target >= dm.progressSec + 8 && target <= duration) {
        pointers.push({
          emitTime: dm.progressSec,
          targetTime: target,
          midKey,
          hasSponsorWord: SPONSOR_WORD_RE.test(text),
          hasSkipWord: /(?:空降|指路|跳过|正片|结束)/.test(text),
          hasHypeWord: HYPE_MARKER_RE.test(text)
        });
        break;
      }
    }
  }

  const segments: SkipSegment[] = [];

  if (pointers.length >= 2) {
    pointers.sort((a, b) => a.targetTime - b.targetTime);
    const clusters: PointerVote[][] = [];
    let currentCluster: PointerVote[] = [pointers[0]];

    for (let i = 1; i < pointers.length; i += 1) {
      const prev = currentCluster[currentCluster.length - 1];
      if (pointers[i].targetTime - prev.targetTime <= 4) {
        currentCluster.push(pointers[i]);
      } else {
        clusters.push(currentCluster);
        currentCluster = [pointers[i]];
      }
    }
    clusters.push(currentCluster);

    for (const cluster of clusters) {
    const uniqueByUser = new Map<string, PointerVote>();
    for (const vote of cluster) {
      if (!uniqueByUser.has(vote.midKey)) {
        uniqueByUser.set(vote.midKey, vote);
      }
    }

    const uniqueVotes = [...uniqueByUser.values()];
    if (uniqueVotes.length < 2) continue;

    const end = median(uniqueVotes.map((v) => v.targetTime));
    let start = quantile(
      uniqueVotes.map((v) => v.emitTime),
      0.18
    );

    const nearbyStartMids = startMarkers.filter(
      (m) => m.time >= start - 15 && m.time <= start + 4
    );
    const uniqueStartCount = new Set(nearbyStartMids.map((m) => m.midKey)).size;
    if (uniqueStartCount >= 2) {
      const earliestMarker = Math.min(...nearbyStartMids.map((m) => m.time));
      start = Math.max(0, Math.min(start, earliestMarker - 1.5));
    }

    const landingCount = new Set(
      landingMarkers
        .filter((m) => m.time >= end - 2 && m.time <= end + 9)
        .map((m) => m.midKey)
    ).size;

    const hypeCount = new Set(
      hypeMarkers
        .filter((m) => m.time >= end - 4 && m.time <= end + 8)
        .map((m) => m.midKey)
    ).size;

    const sponsorVoteCount = uniqueVotes.filter((v) => v.hasSponsorWord).length;
    const hypeVoteCount = uniqueVotes.filter((v) => v.hasHypeWord).length;
    const commentMatched = commentTargets.some((t) => Math.abs(t - end) <= 5);

    const adEvidence =
      sponsorVoteCount * 2 +
      uniqueStartCount +
      landingCount * 1.5 +
      (commercialPrior ? 2 : 0) +
      (commentMatched ? 2 : 0);
    const hypeEvidence = hypeCount * 1.5 + hypeVoteCount * 2;

    if (hypeEvidence > adEvidence && sponsorVoteCount === 0 && landingCount < 2) {
      segments.push({
        id: `dm_poi_${Math.round(end)}`,
        start: Number(end.toFixed(2)),
        end: Number(end.toFixed(2)),
        category: "poi_highlight",
        actionType: "poi",
        confidence: uniqueVotes.length >= 4 ? "high" : "medium",
        score: Math.min(0.95, 0.55 + uniqueVotes.length * 0.08),
        source: "danmaku",
        label: "高能空降点"
      });
      continue;
    }

    const bounded = clampSegmentBounds(start, end, duration);
    if (!bounded) continue;

    let confidence: ConfidenceTier | null = null;
    if (
      (uniqueVotes.length >= 5 && landingCount >= 2) ||
      (uniqueVotes.length >= 3 &&
        (commentMatched || (commercialPrior && landingCount >= 1)))
    ) {
      confidence = "high";
    } else if (
      uniqueVotes.length >= 2 &&
      (sponsorVoteCount >= 1 || landingCount >= 1 || commercialPrior || commentMatched)
    ) {
      confidence = "medium";
    }

    if (!confidence) continue;

      segments.push({
        id: `dm_sp_${Math.round(bounded.start)}_${Math.round(bounded.end)}`,
        start: bounded.start,
        end: bounded.end,
        category: "sponsor",
        actionType: "skip",
        confidence,
        score: confidence === "high" ? 0.9 : 0.68,
        source: commentMatched ? "hybrid" : "danmaku",
        label: confidence === "high" ? "弹幕聚类恰饭" : "疑似恰饭"
      });
    }
  }

  // 第 2 路：无时间戳恰饭暗语爆发 + 回归界碑检测
  const slangHits = startMarkers
    .filter((m) => HARD_AD_MARKER_RE.test(danmakus.find((d, idx) => (d.midHash || `anon_${idx}`) === m.midKey && d.progressSec === m.time)?.content || "") || SOFT_AD_SLANG_RE.test(danmakus.find((d, idx) => (d.midHash || `anon_${idx}`) === m.midKey && d.progressSec === m.time)?.content || ""))
    .sort((a, b) => a.time - b.time);

  if (slangHits.length >= 5) {
    let idx = 0;
    while (idx < slangHits.length) {
      const winStart = slangHits[idx].time;
      const winItems: typeof slangHits = [];
      let j = idx;
      while (j < slangHits.length && slangHits[j].time - winStart <= 20) {
        winItems.push(slangHits[j]);
        j += 1;
      }

      const uniqueUsers = new Map<string, number>();
      for (const item of winItems) {
        const prev = uniqueUsers.get(item.midKey);
        if (prev === undefined || item.time < prev) {
          uniqueUsers.set(item.midKey, item.time);
        }
      }

      const burstUsers = uniqueUsers.size;
      const hardAdUsers = new Set(
        startMarkers
          .filter(
            (m) =>
              m.isHardAd &&
              m.time >= winStart - 2 &&
              m.time <= winStart + 35
          )
          .map((m) => m.midKey)
      ).size;

      const passesDualLock =
        burstUsers >= 5 &&
        (hardAdUsers >= 2 ||
          (commercialPrior && (hardAdUsers >= 1 || burstUsers >= 8)));

      if (passesDualLock) {
        const sortedUserTimes = [...uniqueUsers.values()].sort((a, b) => a - b);
        const anchorStart = sortedUserTimes[1] ?? sortedUserTimes[0];
        const start = Math.max(0, anchorStart - 2);

        const futureLandings = landingMarkers
          .filter((m) => m.time >= start + 15 && m.time <= Math.min(duration, start + 180))
          .sort((a, b) => a.time - b.time);

        let end: number;
        if (futureLandings.length > 0) {
          end = futureLandings[0].time;
        } else if (duration - start <= 75) {
          end = duration - 0.5;
        } else {
          end = Math.min(duration - 0.5, start + 45);
        }

        const bounded = clampSegmentBounds(start, end, duration);
        if (bounded) {
          const candidate: SkipSegment = {
            id: `dm_burst_${Math.round(bounded.start)}_${Math.round(bounded.end)}`,
            start: bounded.start,
            end: bounded.end,
            category: "sponsor",
            actionType: "skip",
            confidence: "medium",
            score: 0.72,
            source: "danmaku",
            label: "弹幕爆发疑似恰饭"
          };

          if (!segments.some((existing) => segmentsOverlap(existing, candidate))) {
            segments.push(candidate);
          }
        }
        idx = j;
      } else {
        idx += 1;
      }
    }
  }

  return segments;
}

function segmentsOverlap(a: SkipSegment, b: SkipSegment): boolean {
  if (a.actionType === "poi" || b.actionType === "poi") {
    return a.actionType === b.actionType && Math.abs(a.start - b.start) <= 5;
  }
  const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  const minLen = Math.max(1, Math.min(a.end - a.start, b.end - b.start));
  return overlap / minLen >= 0.4;
}

export function mergeAndResolveSegments(groups: SkipSegment[][]): SkipSegment[] {
  const flat = groups.flat();
  flat.sort((a, b) => {
    const pDiff = SOURCE_PRIORITY[b.source] - SOURCE_PRIORITY[a.source];
    if (pDiff !== 0) return pDiff;
    return b.score - a.score;
  });

  const resolved: SkipSegment[] = [];
  for (const seg of flat) {
    if (resolved.some((existing) => segmentsOverlap(existing, seg))) {
      continue;
    }
    resolved.push(seg);
  }

  resolved.sort((a, b) => a.start - b.start);
  return resolved;
}
