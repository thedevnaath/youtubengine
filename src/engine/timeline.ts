import type { Trigger, WordTimestamp } from './types';

export interface TimelineContextValue {
  fps: number;
  timestamps: WordTimestamp[];
  sceneStartSec: number;
  sceneEndSec: number;
  shotStartSec: number;
  shotEndSec: number;
}

/** Normalize a word for case- and punctuation-insensitive matching */
export function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’'`]/g, "'")
    .replace(/[^a-z0-9'-]/g, '')
    .trim();
}

/**
 * Find the matching WordTimestamp(s) for a word or phrase within [minSec, maxSec].
 */
export function findWordOrPhraseMatch(
  timestamps: WordTimestamp[],
  query: string,
  options: {
    occurrence?: number;
    edge?: 'start' | 'end';
    minSec?: number;
    maxSec?: number;
  } = {}
): number | null {
  const { occurrence = 1, edge = 'start', minSec = 0, maxSec = Infinity } = options;
  const queryTokens = query
    .split(/\s+/)
    .map(normalizeToken)
    .filter(Boolean);

  if (queryTokens.length === 0 || timestamps.length === 0) return null;

  const candidates = timestamps.filter(
    (w) => w.end >= minSec - 0.05 && w.start <= maxSec + 0.05
  );
  if (candidates.length === 0) return null;

  const normalized = candidates.map((w) => ({
    raw: w,
    norm: normalizeToken(w.word),
  }));

  let matchCount = 0;
  for (let i = 0; i <= normalized.length - queryTokens.length; i++) {
    let allMatch = true;
    for (let j = 0; j < queryTokens.length; j++) {
      if (normalized[i + j].norm !== queryTokens[j]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      matchCount += 1;
      if (matchCount === occurrence) {
        const first = normalized[i].raw;
        const last = normalized[i + queryTokens.length - 1].raw;
        return edge === 'end' ? last.end : first.start;
      }
    }
  }

  return null;
}

/**
 * Match a sequence of display words monotonically forward against WordTimestamp[]
 * within [minSec, maxSec]. Never matches an earlier repeated word out of sequence.
 */
export function matchWordsSequentially(
  timestamps: WordTimestamp[],
  words: string[],
  minSec: number,
  maxSec: number
): Array<number | null> {
  if (words.length === 0 || timestamps.length === 0) {
    return words.map(() => null);
  }

  const candidates = timestamps.filter(
    (w) => w.end >= minSec - 0.05 && w.start <= maxSec + 0.05
  );
  if (candidates.length === 0) {
    return words.map(() => null);
  }

  const normalized = candidates.map((w) => ({
    start: w.start,
    norm: normalizeToken(w.word),
  }));

  let cursor = 0;
  return words.map((word) => {
    const target = normalizeToken(word);
    if (!target) return null;
    for (let i = cursor; i < normalized.length; i++) {
      if (normalized[i].norm === target) {
        cursor = i + 1;
        return normalized[i].start;
      }
    }
    return null;
  });
}

/**
 * Resolve any Trigger to an absolute time in seconds on the master timeline.
 */
export function resolveTriggerToSeconds(
  trigger: Trigger | number | undefined,
  ctx: TimelineContextValue,
  fallbackSec?: number
): number {
  if (typeof trigger === 'number') {
    return ctx.sceneStartSec + trigger;
  }
  if (!trigger) {
    return fallbackSec ?? ctx.shotStartSec;
  }

  const clampToScene = (sec: number) =>
    Math.max(ctx.sceneStartSec, Math.min(ctx.sceneEndSec, sec));

  switch (trigger.type) {
    case 'sceneStart':
      return clampToScene(ctx.sceneStartSec + (trigger.offset ?? 0));
    case 'sceneEnd':
      return clampToScene(ctx.sceneEndSec + (trigger.offset ?? 0));
    case 'shotStart':
      return clampToScene(ctx.shotStartSec + (trigger.offset ?? 0));
    case 'shotEnd':
      return clampToScene(ctx.shotEndSec + (trigger.offset ?? 0));
    case 'time':
      return Math.max(0, trigger.seconds);
    case 'sceneTime':
      return clampToScene(ctx.sceneStartSec + trigger.seconds);
    case 'shotTime':
      return clampToScene(ctx.shotStartSec + trigger.seconds);
    case 'wordIndex': {
      const entry = ctx.timestamps[trigger.index];
      if (!entry) return fallbackSec ?? ctx.shotStartSec;
      const base = trigger.edge === 'end' ? entry.end : entry.start;
      return clampToScene(base + (trigger.offset ?? 0));
    }
    case 'word':
    case 'phrase': {
      const minSec =
        trigger.scope === 'global'
          ? 0
          : trigger.scope === 'shot'
          ? ctx.shotStartSec
          : ctx.sceneStartSec;
      const maxSec =
        trigger.scope === 'global'
          ? Infinity
          : trigger.scope === 'shot'
          ? ctx.shotEndSec
          : ctx.sceneEndSec;
      const found = findWordOrPhraseMatch(ctx.timestamps, trigger.value, {
        occurrence: trigger.occurrence ?? 1,
        edge: trigger.edge ?? 'start',
        minSec,
        maxSec,
      });
      if (found === null) {
        return fallbackSec ?? ctx.shotStartSec;
      }
      return clampToScene(found + (trigger.offset ?? 0));
    }
    default:
      return fallbackSec ?? ctx.shotStartSec;
  }
}

/**
 * Resolve any Trigger to a frame relative to the current Scene (0-based inside <Sequence>).
 */
export function resolveTriggerToSceneFrame(
  trigger: Trigger | number | undefined,
  ctx: TimelineContextValue,
  fallbackSec?: number
): number {
  const absSec = resolveTriggerToSeconds(trigger, ctx, fallbackSec);
  return Math.round((absSec - ctx.sceneStartSec) * ctx.fps);
}

/**
 * Resolve any Trigger to an absolute frame on the master timeline.
 */
export function resolveTriggerToMasterFrame(
  trigger: Trigger | number | undefined,
  ctx: TimelineContextValue,
  fallbackSec?: number
): number {
  const absSec = resolveTriggerToSeconds(trigger, ctx, fallbackSec);
  return Math.round(absSec * ctx.fps);
}
