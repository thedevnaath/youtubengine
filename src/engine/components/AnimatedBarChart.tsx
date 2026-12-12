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
  const padLeft = spec.showYLabels ? 72 : 56;
  const padRight = 32;
  const padTop = spec.title ? 68 : 44;
  const padBottom = spec.showLabels !== false ? 54 : 24;

  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const startFrame = resolveTriggerToSceneFrame(
    spec.animateAt ?? spec.enter?.at,
    timeline,
    timeline.shotStartSec
  );
  const localFrame = Math.max(0, frame - startFrame);

  const data = spec.data;
  if (!data || data.length === 0) return null;

  const hasEndAt = Boolean(spec.endAt);
  const endFrame = spec.endAt
    ? resolveTriggerToSceneFrame(spec.endAt, timeline, timeline.shotEndSec)
    : startFrame;
  const totalFrames = hasEndAt ? Math.max(12, endFrame - startFrame) : 1;
  const t = hasEndAt ? clamp01(localFrame / totalFrames) : 0;

  const axisFrames = Math.max(6, Math.round(0.35 * fps));
  const axisProgress = hasEndAt
    ? Easing.out(Easing.cubic)(clamp01(t / 0.15))
    : Easing.out(Easing.cubic)(clamp01(localFrame / axisFrames));

  const maxAbs = Math.max(1, ...data.map((d) => Math.abs(d.value)));
  const hasNegative = data.some((d) => d.value < 0);
  const baselineY = hasNegative ? padTop + innerH * 0.55 : padTop + innerH;
  const maxBarH = hasNegative ? innerH * 0.45 : innerH;

  const barSlotW = innerW / data.length;
  const maxBarW = spec.maxBarWidth ?? 136;
  const barW = Math.min(maxBarW, barSlotW * 0.62);
  const barRx = spec.barRadius ?? Math.min(10, barW * 0.16);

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
    <div style={{ width, height, position: 'relative' }}>
      {spec.title && (
        <div
          style={{
            position: 'absolute',
            left: padLeft,
            top: 12,
            fontFamily: theme.fontFamily.heading,
            fontSize: 24,
            fontWeight: 700,
            color: theme.textColor,
            opacity: hasEndAt ? clamp01(t * 6) : clamp01(axisProgress * 1.5),
            letterSpacing: '-0.02em',
          }}
        >
          {spec.title}
        </div>
      )}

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

        {/* Optional Y-Axis Labels */}
        {spec.showYLabels && axisProgress > 0.35 && (
          <g opacity={clamp01((axisProgress - 0.35) * 2)}>
            <text
              x={padLeft - 12}
              y={padTop + 6}
              textAnchor="end"
              fill={theme.mutedColor}
              fontSize={14}
              fontFamily={theme.fontFamily.mono}
            >
              {prefix}
              {Math.round(maxAbs)}
              {suffix}
            </text>
            <text
              x={padLeft - 12}
              y={baselineY + 4}
              textAnchor="end"
              fill={theme.mutedColor}
              fontSize={14}
              fontFamily={theme.fontFamily.mono}
            >
              {prefix}0{suffix}
            </text>
          </g>
        )}

        {/* Bars */}
        {data.map((item, idx) => {
          let barT: number;
          if (hasEndAt) {
            const n = data.length;
            if (n === 1) {
              barT = Easing.out(Easing.cubic)(clamp01((t - 0.15) / 0.75));
            } else {
              const overlap = n <= 3 ? 0.35 : 0.5;
              const stepT = 0.75 / (n + overlap);
              const barDurT = stepT * (1 + overlap);
              const barStartT = 0.15 + idx * stepT;
              barT = Easing.out(Easing.cubic)(
                clamp01((t - barStartT) / barDurT)
              );
            }
          } else {
            const barStart = Math.round(axisFrames * 0.5) + idx * staggerFrames;
            barT = Easing.out(Easing.cubic)(
              clamp01((localFrame - barStart) / barDurFrames)
            );
          }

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
          const emphasisT = hasEndAt
            ? clamp01((t - 0.85) / 0.15)
            : clamp01((barT - 0.85) / 0.15);
          const isHighlighted = Boolean(item.highlight);
          const pulseScale =
            isHighlighted && barT >= 0.98
              ? 1 +
                (0.06 * Math.sin(emphasisT * Math.PI) +
                  0.03 * Math.sin(localFrame * 0.18)) *
                  theme.motionIntensity
              : 1;

          return (
            <g key={idx}>
              {isHighlighted && emphasisT > 0.05 && (
                <rect
                  x={bx - 4}
                  y={by - 4}
                  width={barW + 8}
                  height={Math.max(0, curH + 8)}
                  rx={barRx + 2}
                  fill="none"
                  stroke={barColor}
                  strokeWidth={2}
                  opacity={
                    (0.25 + 0.18 * Math.sin(localFrame * 0.18) * theme.motionIntensity) *
                    emphasisT
                  }
                />
              )}

              <rect
                x={bx}
                y={by}
                width={barW}
                height={Math.max(0, curH)}
                rx={barRx}
                fill={barColor}
                opacity={item.highlight === false ? 0.55 : 0.95}
              />

              {spec.showValues !== false && barT > 0.15 && (
                <text
                  x={bx + barW / 2}
                  y={isNeg ? by + curH + 24 : by - 12}
                  textAnchor="middle"
                  fill={isHighlighted && emphasisT > 0.3 ? barColor : theme.textColor}
                  fontSize={Math.round((isHighlighted ? 20 : 17) * pulseScale)}
                  fontWeight={isHighlighted ? 800 : 700}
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
                  y={padTop + innerH + 28}
                  textAnchor="middle"
                  fill={isHighlighted ? theme.textColor : theme.mutedColor}
                  fontSize={16}
                  fontWeight={isHighlighted ? 600 : 500}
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
    </div>
  );
};
