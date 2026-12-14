import React from 'react';
import { Easing } from 'remotion';
import type { CounterElementSpec } from '../types';
import type { TimelineContextValue } from '../timeline';
import { resolveTriggerToSceneFrame } from '../timeline';
import { resolveColor, useDesignTheme } from '../theme';
import { clamp01 } from '../motion';

export interface AnimatedCounterProps {
  spec: CounterElementSpec;
  frame: number;
  timeline: TimelineContextValue;
}

/**
 * Deterministic animated numerical counter with optional SVG ring or bar gauge.
 */
export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  spec,
  frame,
  timeline,
}) => {
  const theme = useDesignTheme();
  const { fps } = timeline;

  const startFrame = resolveTriggerToSceneFrame(
    spec.animateAt ?? spec.enter?.at,
    timeline,
    timeline.shotStartSec
  );

  const durFrames = spec.endAt
    ? Math.max(
        1,
        resolveTriggerToSceneFrame(spec.endAt, timeline, timeline.shotEndSec) -
          startFrame
      )
    : Math.max(
        1,
        Math.round(
          ((spec.countDuration ?? 1.2) / Math.max(0.2, theme.defaultAnimationSpeed)) *
            fps
        )
      );
  const t = Easing.out(Easing.cubic)(
    clamp01((frame - startFrame) / durFrames)
  );

  const from = spec.from ?? 0;
  const to = spec.to;
  const current = from + (to - from) * t;
  const decimals = spec.decimals ?? 0;
  const roundedVal = Math.round(current);
  const formatted =
    decimals > 0
      ? current.toFixed(decimals)
      : spec.noCommas
      ? String(roundedVal)
      : roundedVal.toLocaleString('en-US');

  const color = resolveColor(spec.color, theme, theme.textColor);
  const accent = theme.secondaryAccentColor;
  const fontSize = spec.size ?? 84;
  const gauge = spec.gauge ?? 'none';

  const ratio = spec.gaugeMax
    ? clamp01(current / spec.gaugeMax)
    : clamp01(t);

  const ringSize = Math.round(fontSize * 3.1);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: gauge === 'ring' ? ringSize : undefined,
          height: gauge === 'ring' ? ringSize : undefined,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {gauge === 'ring' && (
          <svg
            width={ringSize}
            height={ringSize}
            viewBox="0 0 200 200"
            style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}
          >
            <circle
              cx={100}
              cy={100}
              r={88}
              fill="none"
              stroke={theme.surfaceColor}
              strokeWidth={Math.max(4, theme.iconStrokeWidth * 2.4)}
            />
            <circle
              cx={100}
              cy={100}
              r={88}
              fill="none"
              stroke={accent}
              strokeWidth={Math.max(4, theme.iconStrokeWidth * 2.4)}
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="1"
              strokeDashoffset={1 - ratio}
            />
          </svg>
        )}

        <div
          style={{
            fontFamily: theme.fontFamily.mono,
            fontSize,
            fontWeight: 800,
            color,
            letterSpacing: '-0.03em',
            fontVariantNumeric: 'tabular-nums',
            lineHeight: 1.05,
            position: 'relative',
            zIndex: 1,
          }}
        >
          {spec.prefix ?? ''}
          {formatted}
          {spec.suffix ?? ''}
        </div>
      </div>

      {spec.label && (
        <div
          style={{
            marginTop: gauge === 'ring' ? 18 : 10,
            fontFamily: theme.fontFamily.body,
            fontSize: Math.max(18, Math.round(fontSize * 0.28)),
            fontWeight: 600,
            color: theme.mutedColor,
            letterSpacing: '0.04em',
          }}
        >
          {spec.label}
        </div>
      )}

      {gauge === 'bar' && (
        <svg width={Math.max(220, fontSize * 2.8)} height={12} style={{ marginTop: 14 }}>
          <rect
            x={0}
            y={2}
            width="100%"
            height={8}
            rx={4}
            fill={theme.surfaceColor}
          />
          <rect
            x={0}
            y={2}
            width={`${ratio * 100}%`}
            height={8}
            rx={4}
            fill={accent}
          />
        </svg>
      )}
    </div>
  );
};
