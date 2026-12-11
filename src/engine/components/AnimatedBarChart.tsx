import React from 'react';
import { Easing } from 'remotion';
import type { BarChartElementSpec } from '../types';
import type { TimelineContextValue } from '../timeline';
import { resolveTriggerToSceneFrame } from '../timeline';
import { resolveColor, useDesignTheme } from '../theme';
import { clamp01 } from '../motion';

export interface AnimatedBarChartProps {
  spec: BarChartElementSpec;
  frame: number;
  timeline: TimelineContextValue;
}

/**
 * Progressive SVG Bar Chart.
 * Draws axes first, then grows bars sequentially with semantic colors and optional values.
 */
export const AnimatedBarChart: React.FC<AnimatedBarChartProps> = ({
  spec,
  frame,
  timeline,
}) => {
  const theme = useDesignTheme();
  const { fps } = timeline;

  const width = spec.width ?? 740;
  const height = spec.height ?? 400;
  const padLeft = 56;
  const padRight = 32;
  const padTop = 44;
  const padBottom = spec.showLabels !== false ? 52 : 24;

  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const startFrame = resolveTriggerToSceneFrame(
    spec.animateAt ?? spec.enter?.at,
    timeline,
    timeline.shotStartSec
  );
  const localFrame = Math.max(0, frame - startFrame);

  const axisFrames = Math.max(6, Math.round(0.35 * fps));
  const axisProgress = Easing.out(Easing.cubic)(clamp01(localFrame / axisFrames));

  const data = spec.data;
  if (!data || data.length === 0) return null;

  const maxAbs = Math.max(
    1,
    ...data.map((d) => Math.abs(d.value))
  );
  const hasNegative = data.some((d) => d.value < 0);
  const baselineY = hasNegative ? padTop + innerH * 0.55 : padTop + innerH;
  const maxBarH = hasNegative ? innerH * 0.45 : innerH;

  const barSlotW = innerW / data.length;
  const barW = Math.min(72, barSlotW * 0.58);
  const staggerFrames = Math.round(
    ((spec.stagger ?? 0.1) / Math.max(0.2, theme.defaultAnimationSpeed)) * fps
  );
  const barDurFrames = Math.max(
    8,
    Math.round(
      ((spec.drawDuration ?? 0.55) / Math.max(0.2, theme.defaultAnimationSpeed)) *
        fps
    )
  );

  const prefix = spec.valuePrefix ?? '';
  const suffix = spec.valueSuffix ?? '';

  return (
    <svg width={width} height={height} style={{ overflow: 'visible' }}>
      {/* Grid */}
      {spec.showGrid !== false &&
        [0.25, 0.5, 0.75, 1].map((frac, idx) => {
          const gy = baselineY - maxBarH * frac;
          return (
            <line
              key={idx}
              x1={padLeft}
              y1={gy}
              x2={padLeft + innerW * axisProgress}
              y2={gy}
              stroke={theme.surfaceColor}
              strokeWidth={1}
              strokeDasharray="4 6"
              opacity={0.7}
            />
          );
        })}

      {/* Vertical axis */}
      <line
        x1={padLeft}
        y1={padTop + innerH}
        x2={padLeft}
        y2={padTop + innerH - innerH * axisProgress}
        stroke={theme.mutedColor}
        strokeWidth={Math.max(1.5, theme.iconStrokeWidth)}
        strokeLinecap="round"
      />

      {/* Baseline / Horizontal axis */}
      <line
        x1={padLeft}
        y1={baselineY}
        x2={padLeft + innerW * axisProgress}
        y2={baselineY}
        stroke={theme.mutedColor}
        strokeWidth={Math.max(1.5, theme.iconStrokeWidth)}
        strokeLinecap="round"
      />

      {/* Bars */}
      {data.map((item, idx) => {
        const barStart = Math.round(axisFrames * 0.5) + idx * staggerFrames;
        const barT = Easing.out(Easing.cubic)(
          clamp01((localFrame - barStart) / barDurFrames)
        );

        const targetH = (Math.abs(item.value) / maxAbs) * maxBarH;
        const curH = targetH * barT;
        const isNeg = item.value < 0;

        const bx = padLeft + idx * barSlotW + (barSlotW - barW) / 2;
        const by = isNeg ? baselineY : baselineY - curH;

        let barColor = theme.secondaryAccentColor;
        if (item.color) {
          barColor = resolveColor(item.color, theme);
        } else if (spec.sentimentMode !== 'uniform') {
          barColor = isNeg
            ? theme.negativeChartColor
            : item.highlight
            ? theme.positiveChartColor
            : theme.secondaryAccentColor;
        }

        const displayVal = Math.round(item.value * barT);

        return (
          <g key={idx}>
            <rect
              x={bx}
              y={by}
              width={barW}
              height={Math.max(0, curH)}
              rx={Math.min(8, barW * 0.18)}
              fill={barColor}
              opacity={item.highlight === false ? 0.55 : 0.95}
            />

            {spec.showValues !== false && barT > 0.15 && (
              <text
                x={bx + barW / 2}
                y={isNeg ? by + curH + 22 : by - 10}
                textAnchor="middle"
                fill={theme.textColor}
                fontSize={17}
                fontWeight={700}
                fontFamily={theme.fontFamily.mono}
                opacity={clamp01(barT * 1.5)}
              >
                {prefix}
                {displayVal}
                {suffix}
              </text>
            )}

            {spec.showLabels !== false && (
              <text
                x={bx + barW / 2}
                y={padTop + innerH + 26}
                textAnchor="middle"
                fill={theme.mutedColor}
                fontSize={15}
                fontFamily={theme.fontFamily.body}
                opacity={axisProgress}
              >
                {item.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
};
