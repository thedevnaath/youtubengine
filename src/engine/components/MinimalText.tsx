import React from 'react';
import { Easing } from 'remotion';
import type { TextElementSpec } from '../types';
import type { TimelineContextValue } from '../timeline';
import { findWordOrPhraseMatch, normalizeToken, resolveTriggerToSceneFrame } from '../timeline';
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
 * Supports wordReveal, syncToVoice, and spoken-word color highlights.
 */
export const MinimalText: React.FC<MinimalTextProps> = ({
  spec,
  frame,
  timeline,
}) => {
  const theme = useDesignTheme();
  const { fps } = timeline;

  const fontSize = spec.size ?? ROLE_SIZE[spec.role ?? 'headline'];
  const fontWeight = spec.weight ?? (spec.role === 'body' || spec.role === 'label' ? 500 : 700);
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

  if (reveal !== 'wordReveal') {
    return (
      <div
        style={{
          fontFamily: theme.fontFamily.heading,
          fontSize,
          fontWeight,
          color,
          textAlign: spec.align ?? 'center',
          maxWidth: spec.maxWidth ? `${spec.maxWidth}vw` : undefined,
          lineHeight: 1.15,
          letterSpacing: '-0.025em',
        }}
      >
        {words.map((w, idx) => {
          const isHl = highlightSet.has(normalizeToken(w));
          return (
            <span
              key={idx}
              style={{
                color: isHl ? highlightCol : color,
                marginRight: idx < words.length - 1 ? '0.28em' : 0,
              }}
            >
              {w}
            </span>
          );
        })}
      </div>
    );
  }

  const staggerFrames = Math.max(
    1,
    Math.round(((spec.enter?.stagger ?? 0.06) / Math.max(0.2, theme.defaultAnimationSpeed)) * fps)
  );
  const wordDurFrames = Math.max(4, Math.round(0.26 * fps));

  return (
    <div
      style={{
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
      {words.map((w, idx) => {
        let wordStartFrame = enterStart + idx * staggerFrames;
        if (spec.syncToVoice) {
          const matchedSec = findWordOrPhraseMatch(timeline.timestamps, w, {
            minSec: timeline.sceneStartSec,
            maxSec: timeline.sceneEndSec,
          });
          if (matchedSec !== null) {
            wordStartFrame = Math.round((matchedSec - timeline.sceneStartSec) * fps);
          }
        }

        const p = Easing.out(Easing.cubic)(
          clamp01((frame - wordStartFrame) / wordDurFrames)
        );
        const isHl = highlightSet.has(normalizeToken(w));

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
      })}
    </div>
  );
};
