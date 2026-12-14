import React from 'react';
import { Easing } from 'remotion';
import type { TextElementSpec } from '../types';
import type { TimelineContextValue } from '../timeline';
import {
  matchWordsSequentially,
  normalizeToken,
  resolveTriggerToSceneFrame,
  resolveTriggerToSeconds,
} from '../timeline';
import { resolveColor, useDesignTheme } from '../theme';
import { clamp01 } from '../motion';

const ROLE_SIZE: Record<NonNullable<TextElementSpec['role']>, number> = {
  display: 96,
  headline: 68,
  title: 52,
  subtitle: 36,
  body: 28,
  label: 22,
};

export interface MinimalTextProps {
  spec: TextElementSpec;
  frame: number;
  timeline: TimelineContextValue;
}

/**
 * Frameless, restrained motion typography (no PowerPoint boxes).
 * Supports wordReveal, syncToVoice, spoken-word color highlights,
 * dynamic underlines, and animated strikethroughs.
 */
export const MinimalText: React.FC<MinimalTextProps> = ({
  spec,
  frame,
  timeline,
}) => {
  const theme = useDesignTheme();
  const { fps } = timeline;

  const fontSize = spec.size ?? ROLE_SIZE[spec.role ?? 'headline'];
  const fontWeight =
    spec.weight ?? (spec.role === 'body' || spec.role === 'label' ? 500 : 700);
  const color = resolveColor(spec.color, theme, theme.textColor);
  const highlightCol = resolveColor(
    spec.highlightColor,
    theme,
    theme.secondaryAccentColor
  );

  const enterStart = resolveTriggerToSceneFrame(
    spec.enter?.at,
    timeline,
    timeline.shotStartSec
  );
  const words = spec.text.split(/\s+/).filter(Boolean);
  const highlightSet = new Set(
    (spec.highlightWords ?? []).map((w) => normalizeToken(w))
  );

  const reveal = spec.reveal ?? 'wordReveal';
  const isWordReveal = reveal === 'wordReveal';

  const staggerFrames = Math.max(
    1,
    Math.round(
      ((spec.enter?.stagger ?? 0.06) /
        Math.max(0.2, theme.defaultAnimationSpeed)) *
        fps
    )
  );
  const wordDurFrames = Math.max(6, Math.round(0.38 * fps));

  // Sequential chronological word matching + neighbor interpolation for syncToVoice
  const wordStartFrames = React.useMemo(() => {
    if (!isWordReveal || !spec.syncToVoice) {
      return words.map((_, idx) => enterStart + idx * staggerFrames);
    }
    const minSec =
      (spec.enter?.at
        ? resolveTriggerToSeconds(spec.enter.at, timeline, timeline.shotStartSec)
        : timeline.shotStartSec) - 0.05;
    const maxSec = timeline.shotEndSec;
    const matchedSecs = matchWordsSequentially(
      timeline.timestamps,
      words,
      minSec,
      maxSec
    );
    const staggerSec = staggerFrames / fps;

    return words.map((_, idx) => {
      const matched = matchedSecs[idx];
      if (matched !== null) {
        return Math.round((matched - timeline.sceneStartSec) * fps);
      }

      let prevIdx = -1;
      for (let i = idx - 1; i >= 0; i--) {
        if (matchedSecs[i] !== null) {
          prevIdx = i;
          break;
        }
      }
      let nextIdx = -1;
      for (let i = idx + 1; i < matchedSecs.length; i++) {
        if (matchedSecs[i] !== null) {
          nextIdx = i;
          break;
        }
      }

      if (prevIdx !== -1 && nextIdx !== -1) {
        const frac = (idx - prevIdx) / (nextIdx - prevIdx);
        const interpSec =
          matchedSecs[prevIdx]! +
          (matchedSecs[nextIdx]! - matchedSecs[prevIdx]!) * frac;
        return Math.round((interpSec - timeline.sceneStartSec) * fps);
      }
      if (nextIdx !== -1) {
        const estSec = Math.max(
          timeline.sceneStartSec + enterStart / fps,
          matchedSecs[nextIdx]! - (nextIdx - idx) * staggerSec
        );
        return Math.round((estSec - timeline.sceneStartSec) * fps);
      }
      if (prevIdx !== -1) {
        const estSec = matchedSecs[prevIdx]! + (idx - prevIdx) * staggerSec;
        return Math.round((estSec - timeline.sceneStartSec) * fps);
      }
      return enterStart + idx * staggerFrames;
    });
  }, [
    isWordReveal,
    spec.syncToVoice,
    spec.enter?.at,
    words,
    timeline,
    enterStart,
    staggerFrames,
    fps,
  ]);

  // Optional dynamic underline config
  const ulConfig = spec.underline
    ? typeof spec.underline === 'object'
      ? spec.underline
      : {}
    : null;
  const ulStartFrame = ulConfig
    ? resolveTriggerToSceneFrame(
        ulConfig.at ?? spec.enter?.at,
        timeline,
        timeline.shotStartSec
      )
    : 0;
  const ulDurFrames = ulConfig
    ? Math.max(
        1,
        Math.round(
          ((ulConfig.duration ?? 0.45) /
            Math.max(0.2, theme.defaultAnimationSpeed)) *
            fps
        )
      )
    : 1;
  const ulProgress = ulConfig
    ? Easing.inOut(Easing.cubic)(clamp01((frame - ulStartFrame) / ulDurFrames))
    : 0;
  const ulColor = ulConfig
    ? resolveColor(ulConfig.color, theme, theme.secondaryAccentColor)
    : theme.secondaryAccentColor;
  const ulThickness =
    ulConfig?.thickness ?? Math.max(3, Math.round(fontSize * 0.06));
  const ulTargets =
    ulConfig?.targetWords && ulConfig.targetWords.length > 0
      ? new Set(ulConfig.targetWords.map((w) => normalizeToken(w)).filter(Boolean))
      : null;

  // Optional animated strikethrough config
  const stConfig = spec.strikethrough ?? null;
  const stStartFrame = stConfig
    ? resolveTriggerToSceneFrame(
        stConfig.at ?? spec.enter?.at,
        timeline,
        timeline.shotStartSec
      )
    : 0;
  const stDurFrames = stConfig
    ? Math.max(
        1,
        Math.round(
          ((stConfig.duration ?? 0.35) /
            Math.max(0.2, theme.defaultAnimationSpeed)) *
            fps
        )
      )
    : 1;
  const stProgress = stConfig
    ? Easing.inOut(Easing.cubic)(clamp01((frame - stStartFrame) / stDurFrames))
    : 0;
  const stColor = stConfig
    ? resolveColor(stConfig.color, theme, theme.negativeChartColor)
    : theme.negativeChartColor;

  const renderWord = (w: string, idx: number) => {
    const isHl = highlightSet.has(normalizeToken(w));
    if (!isWordReveal) {
      return (
        <span
          key={idx}
          style={{
            display: 'inline-block',
            color: isHl ? highlightCol : color,
          }}
        >
          {w}
        </span>
      );
    }

    const wordStartFrame = wordStartFrames[idx] ?? enterStart + idx * staggerFrames;
    const p = Easing.inOut(Easing.cubic)(
      clamp01((frame - wordStartFrame) / wordDurFrames)
    );

    return (
      <span
        key={idx}
        style={{
          display: 'inline-block',
          color: isHl ? highlightCol : color,
          opacity: p,
          transform: `translateY(${(1 - p) * 18 * theme.motionIntensity}px)`,
        }}
      >
        {w}
      </span>
    );
  };

  // Group contiguous targetWords into single inline-flex nowrap spans when targetWords is set
  const renderContent = () => {
    if (!ulTargets) {
      return words.map((w, idx) => renderWord(w, idx));
    }

    const runs: Array<{ targeted: boolean; items: Array<{ w: string; idx: number }> }> = [];
    words.forEach((w, idx) => {
      const targeted = ulTargets.has(normalizeToken(w));
      const lastRun = runs[runs.length - 1];
      if (lastRun && lastRun.targeted === targeted) {
        lastRun.items.push({ w, idx });
      } else {
        runs.push({ targeted, items: [{ w, idx }] });
      }
    });

    return runs.map((run, runIdx) => {
      if (!run.targeted) {
        return run.items.map(({ w, idx }) => renderWord(w, idx));
      }
      return (
        <span
          key={`ul-run-${runIdx}`}
          style={{
            position: 'relative',
            display: 'inline-flex',
            gap: '0.28em',
            whiteSpace: 'nowrap',
          }}
        >
          {run.items.map(({ w, idx }) => renderWord(w, idx))}
          {ulProgress > 0.005 && (
            <span
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: '-0.12em',
                height: ulThickness,
                borderRadius: ulThickness / 2,
                backgroundColor: ulColor,
                transformOrigin: 'left center',
                transform: `scaleX(${ulProgress})`,
                pointerEvents: 'none',
              }}
            />
          )}
        </span>
      );
    });
  };

  return (
    <div
      style={{
        position: 'relative',
        fontFamily: theme.fontFamily.heading,
        fontSize,
        fontWeight,
        color,
        textAlign: spec.align ?? 'center',
        maxWidth: spec.maxWidth ? `${spec.maxWidth}vw` : '75vw',
        lineHeight: 1.15,
        letterSpacing: '-0.025em',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent:
          spec.align === 'left'
            ? 'flex-start'
            : spec.align === 'right'
            ? 'flex-end'
            : 'center',
        gap: '0 0.28em',
      }}
    >
      {renderContent()}

      {ulConfig && !ulTargets && ulProgress > 0.005 && (
        <span
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: '-0.12em',
            height: ulThickness,
            borderRadius: ulThickness / 2,
            backgroundColor: ulColor,
            transformOrigin: 'left center',
            transform: `scaleX(${ulProgress})`,
            pointerEvents: 'none',
          }}
        />
      )}

      {stConfig && stProgress > 0.005 && (
        <span
          style={{
            position: 'absolute',
            left: '-2%',
            right: '-2%',
            top: '52%',
            height: Math.max(4, Math.round(fontSize * 0.08)),
            borderRadius: 4,
            backgroundColor: stColor,
            transformOrigin: 'left center',
            transform: `translateY(-50%) scaleX(${stProgress})`,
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
};
