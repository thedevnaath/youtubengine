import React, { useMemo } from 'react';
import { Easing, interpolate } from 'remotion';
import type { LineChartElementSpec } from '../types';
import type { TimelineContextValue } from '../timeline';
import { resolveTriggerToSceneFrame } from '../timeline';
import { useDesignTheme } from '../theme';
import { clamp01 } from '../motion';

export interface AnimatedLineChartProps {
  spec: LineChartElementSpec;
  frame: number;
  timeline: TimelineContextValue;
}

/**
 * Compute padded Y-axis value bounds while keeping non-negative series clamped >= 0
 * and percentage series in [0, 100] bounded within [0, 100].
 */
export function computeLineChartValueRange(
  values: number[],
  suffix?: string
): { minVal: number; maxVal: number } {
  if (!values || values.length === 0) {
    return { minVal: 0, maxVal: 100 };
  }
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const rawSpan = rawMax - rawMin;
  const span = rawSpan > 0 ? rawSpan : Math.max(1, Math.abs(rawMax) * 0.2);

  let minVal = rawMin - span * 0.12;
  if (rawMin >= 0) {
    minVal = Math.max(0, minVal);
  }

  let maxVal = rawMax + span * 0.12;
  if (rawMin >= 0 && rawMax <= 100 && suffix === '%') {
    maxVal = Math.min(100, maxVal);
  }

  if (maxVal <= minVal) {
    maxVal = minVal + 1;
  }

  return { minVal, maxVal };
}

/**
 * Format a chart value cleanly, avoiding `-0`, `+-N`, and `+0` labels.
 */
export function formatChartValue(
  val: number,
  prefix = '',
  suffix = ''
): string {
  const rawRounded = Math.round(val);
  const rounded = rawRounded === 0 ? 0 : rawRounded;
  if (rounded <= 0 && prefix === '+') {
    return `${rounded}${suffix}`;
  }
  return `${prefix}${rounded}${suffix}`;
}

/**
 * Progressive SVG Line & Area Chart (no Chart.js).
 * Sequence:
 * 1. Draw vertical axis
 * 2. Draw horizontal axis
 * 3. Gradually draw the graph line (+ optional area fill)
 * 4. Color green for positive growth, red for declining performance (or neutral)
 * 5. Animate the endpoint & data markers
 * 6. Optionally reveal final numerical value
 */
export const AnimatedLineChart: React.FC<AnimatedLineChartProps> = ({
  spec,
  frame,
  timeline,
}) => {
  const theme = useDesignTheme();
  const { fps } = timeline;
  const uid = React.useId().replace(/:/g, '');

  const width = spec.width ?? 760;
  const height = spec.height ?? 420;
  const padLeft = 72;
  const padRight = spec.showEndValue !== false ? 116 : 56;
  const padTop = spec.title ? 68 : 36;
  const padBottom = spec.showXLabels !== false ? 52 : 28;

  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const startFrame = resolveTriggerToSceneFrame(
    spec.animateAt ?? spec.enter?.at,
    timeline,
    timeline.shotStartSec
  );

  const totalFrames = spec.endAt
    ? Math.max(
        12,
        resolveTriggerToSceneFrame(spec.endAt, timeline, timeline.shotEndSec) -
          startFrame
      )
    : Math.max(
        10,
        Math.round(
          ((spec.drawDuration ?? 2.0) / Math.max(0.2, theme.defaultAnimationSpeed)) *
            fps
        )
      );
  const localFrame = Math.max(0, frame - startFrame);
  const t = clamp01(localFrame / totalFrames);

  // Staged sequence:
  // 0.00 - 0.16: Vertical axis draws bottom-to-top
  // 0.10 - 0.28: Horizontal axis + grid/labels draw left-to-right
  // 0.24 - 0.86: Line + area + markers + moving endpoint draw progressively
  // 0.84 - 1.00: Final value & endpoint lock
  const yAxisProgress = Easing.out(Easing.cubic)(clamp01(t / 0.16));
  const xAxisProgress = Easing.out(Easing.cubic)(clamp01((t - 0.1) / 0.18));
  const lineProgress = Easing.inOut(Easing.cubic)(clamp01((t - 0.24) / 0.62));
  const endValueProgress = Easing.out(Easing.back(1.3))(
    clamp01((t - 0.84) / 0.16)
  );

  const data = spec.data;
  const {
    points,
    minVal,
    maxVal,
    lineColor,
    linePath,
    areaPath,
    samples,
    ptArcFrac,
    totalLen,
  } = useMemo(() => {
    if (!data || data.length === 0) {
      return {
        points: [],
        minVal: 0,
        maxVal: 100,
        lineColor: theme.secondaryAccentColor,
        linePath: '',
        areaPath: '',
        samples: [] as Array<{ x: number; y: number; cumLen: number }>,
        ptArcFrac: [] as number[],
        totalLen: 1,
      };
    }

    const values = data.map((d) => d.value);
    const { minVal: minV, maxVal: maxV } = computeLineChartValueRange(
      values,
      spec.valueSuffix
    );

    const pts = data.map((d, i) => {
      const px =
        padLeft +
        (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
      const py =
        padTop + innerH - ((d.value - minV) / (maxV - minV)) * innerH;
      return { ...d, x: px, y: py, index: i };
    });

    const firstVal = data[0].value;
    const lastVal = data[data.length - 1].value;
    const sentiment = spec.sentiment ?? 'auto';
    let col = theme.secondaryAccentColor;
    if (sentiment === 'positive') col = theme.positiveChartColor;
    else if (sentiment === 'negative') col = theme.negativeChartColor;
    else if (sentiment === 'auto') {
      col =
        lastVal >= firstVal
          ? theme.positiveChartColor
          : theme.negativeChartColor;
    }

    // Build smooth cubic bezier or polyline path + exact 24-step arc-length sampling
    let dLine = '';
    const sampled: Array<{ x: number; y: number; cumLen: number }> = [];
    const ptLens: number[] = [];
    let cumLen = 0;

    if (pts.length > 0) {
      dLine = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
      sampled.push({ x: pts[0].x, y: pts[0].y, cumLen: 0 });
      ptLens.push(0);

      let prevX = pts[0].x;
      let prevY = pts[0].y;
      const STEPS = 24;

      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const isSmooth = spec.smooth !== false;
        const cx = (prev.x + curr.x) / 2;

        if (isSmooth) {
          dLine += ` C ${cx.toFixed(2)} ${prev.y.toFixed(2)}, ${cx.toFixed(2)} ${curr.y.toFixed(2)}, ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`;
        } else {
          dLine += ` L ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`;
        }

        for (let s = 1; s <= STEPS; s++) {
          const u = s / STEPS;
          let sx: number;
          let sy: number;
          if (isSmooth) {
            const iu = 1 - u;
            sx =
              iu * iu * iu * prev.x +
              3 * iu * iu * u * cx +
              3 * iu * u * u * cx +
              u * u * u * curr.x;
            sy =
              iu * iu * iu * prev.y +
              3 * iu * iu * u * prev.y +
              3 * iu * u * u * curr.y +
              u * u * u * curr.y;
          } else {
            sx = prev.x + (curr.x - prev.x) * u;
            sy = prev.y + (curr.y - prev.y) * u;
          }
          cumLen += Math.hypot(sx - prevX, sy - prevY);
          sampled.push({ x: sx, y: sy, cumLen });
          prevX = sx;
          prevY = sy;
        }
        ptLens.push(cumLen);
      }
    }

    const baseY = padTop + innerH;
    const dArea =
      pts.length > 1
        ? `${dLine} L ${pts[pts.length - 1].x.toFixed(2)} ${baseY} L ${pts[0].x.toFixed(2)} ${baseY} Z`
        : '';

    const len = Math.max(1e-6, cumLen);
    const fracs = ptLens.map((l) => (pts.length <= 1 ? 0 : l / len));

    return {
      points: pts,
      minVal: minV,
      maxVal: maxV,
      lineColor: col,
      linePath: dLine,
      areaPath: dArea,
      samples: sampled,
      ptArcFrac: fracs,
      totalLen: Math.max(1, len),
    };
  }, [
    data,
    innerW,
    innerH,
    padLeft,
    padTop,
    spec.sentiment,
    spec.smooth,
    spec.valueSuffix,
    theme,
  ]);

  if (points.length === 0) return null;

  // Interpolate exact (tipX, tipY) along the sampled Bezier curve at lineProgress * totalLen
  let tipX = points[0].x;
  let tipY = points[0].y;
  if (samples.length > 1) {
    if (lineProgress >= 1) {
      const lastS = samples[samples.length - 1];
      tipX = lastS.x;
      tipY = lastS.y;
    } else if (lineProgress > 0) {
      const targetLen = lineProgress * totalLen;
      let lo = 0;
      let hi = samples.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (samples[mid].cumLen <= targetLen) lo = mid;
        else hi = mid;
      }
      const sa = samples[lo];
      const sb = samples[hi];
      const segLen = Math.max(1e-6, sb.cumLen - sa.cumLen);
      const frac = clamp01((targetLen - sa.cumLen) / segLen);
      tipX = interpolate(frac, [0, 1], [sa.x, sb.x]);
      tipY = interpolate(frac, [0, 1], [sa.y, sb.y]);
    }
  }

  const strokeW = Math.max(2.5, theme.iconStrokeWidth * 1.6);
  const clipId = `area-clip-${spec.id}-${uid}`;
  const gradId = `area-grad-${spec.id}-${uid}`;
  const lastPoint = points[points.length - 1];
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
            opacity: clamp01(t * 4),
            letterSpacing: '-0.02em',
          }}
        >
          {spec.title}
        </div>
      )}

      <svg width={width} height={height} style={{ overflow: 'visible' }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lineColor} stopOpacity={0.32} />
            <stop offset="100%" stopColor={lineColor} stopOpacity={0.0} />
          </linearGradient>
          <clipPath id={clipId}>
            <rect
              x={padLeft}
              y={padTop - 20}
              width={Math.max(0, tipX - padLeft)}
              height={innerH + 24}
            />
          </clipPath>
        </defs>

        {/* Subtle horizontal gridlines */}
        {spec.showGrid !== false &&
          [0.25, 0.5, 0.75, 1].map((frac, idx) => {
            const gy = padTop + innerH * (1 - frac);
            return (
              <line
                key={idx}
                x1={padLeft}
                y1={gy}
                x2={padLeft + innerW * xAxisProgress}
                y2={gy}
                stroke={theme.surfaceColor}
                strokeWidth={1}
                strokeDasharray="4 6"
                opacity={0.7}
              />
            );
          })}

        {/* Area Fill (clipped progressively with the line) */}
        {spec.showArea !== false && areaPath && (
          <path d={areaPath} fill={`url(#${gradId})`} clipPath={`url(#${clipId})`} />
        )}

        {/* 1. Vertical Axis (draws bottom to top) */}
        {yAxisProgress > 0.005 && (
          <line
            x1={padLeft}
            y1={padTop + innerH}
            x2={padLeft}
            y2={padTop + innerH - innerH * yAxisProgress}
            stroke={theme.mutedColor}
            strokeWidth={Math.max(1.5, theme.iconStrokeWidth)}
            strokeLinecap="round"
          />
        )}

        {/* 2. Horizontal Axis (draws left to right) */}
        {xAxisProgress > 0.005 && (
          <line
            x1={padLeft}
            y1={padTop + innerH}
            x2={padLeft + innerW * xAxisProgress}
            y2={padTop + innerH}
            stroke={theme.mutedColor}
            strokeWidth={Math.max(1.5, theme.iconStrokeWidth)}
            strokeLinecap="round"
          />
        )}

        {/* Y-Axis Min / Max Labels */}
        {spec.showYLabels && yAxisProgress > 0.4 && (
          <g opacity={clamp01((yAxisProgress - 0.4) * 2)}>
            <text
              x={padLeft - 12}
              y={padTop + 6}
              textAnchor="end"
              fill={theme.mutedColor}
              fontSize={14}
              fontFamily={theme.fontFamily.mono}
            >
              {formatChartValue(maxVal, prefix, suffix)}
            </text>
            <text
              x={padLeft - 12}
              y={padTop + innerH}
              textAnchor="end"
              fill={theme.mutedColor}
              fontSize={14}
              fontFamily={theme.fontFamily.mono}
            >
              {formatChartValue(minVal, prefix, suffix)}
            </text>
          </g>
        )}

        {/* X-Axis Labels */}
        {spec.showXLabels !== false &&
          points.map((pt, idx) => {
            const labelReveal = clamp01((xAxisProgress - idx / points.length) * 3);
            // Skip intermediate labels if crowded
            if (points.length > 8 && idx % 2 !== 0 && idx !== points.length - 1) {
              return null;
            }
            return (
              <text
                key={idx}
                x={pt.x}
                y={padTop + innerH + 26}
                textAnchor="middle"
                fill={theme.mutedColor}
                fontSize={15}
                fontFamily={theme.fontFamily.body}
                opacity={labelReveal}
              >
                {pt.label}
              </text>
            );
          })}

        {/* 3. Progressive Graph Line */}
        {lineProgress > 0.005 && (
          <path
            d={linePath}
            fill="none"
            stroke={lineColor}
            strokeWidth={strokeW}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - lineProgress}
          />
        )}

        {/* 4. Data Markers (pop in as line arrives at each point's arc-length fraction) */}
        {spec.showMarkers !== false &&
          points.map((pt, idx) => {
            const ptThreshold = ptArcFrac[idx] ?? 0;
            const reachThreshold = ptThreshold * 0.96;
            if (lineProgress < reachThreshold) return null;
            const pop = clamp01((lineProgress - reachThreshold) / 0.04);
            if (pop <= 0) return null;
            const r = (pt.highlight ? 7 : 4.5) * pop;
            return (
              <g key={idx}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={r}
                  fill={theme.backgroundColor}
                  stroke={lineColor}
                  strokeWidth={2.5}
                />
                {pt.markerLabel && pop > 0.6 && (
                  <text
                    x={pt.x}
                    y={pt.y - 16}
                    textAnchor="middle"
                    fill={theme.textColor}
                    fontSize={16}
                    fontWeight={700}
                    fontFamily={theme.fontFamily.mono}
                    opacity={clamp01((pop - 0.6) * 2.5)}
                  >
                    {pt.markerLabel}
                  </text>
                )}
              </g>
            );
          })}

        {/* 5. Moving Endpoint Pulse */}
        {spec.showEndpointPulse !== false && lineProgress > 0.02 && (
          <g>
            <circle
              cx={tipX}
              cy={tipY}
              r={12 + Math.sin(localFrame * 0.2) * 3 * theme.motionIntensity}
              fill={lineColor}
              opacity={0.22}
            />
            <circle cx={tipX} cy={tipY} r={5.5} fill={lineColor} />
          </g>
        )}

        {/* 6. Revealed Final Numerical Value */}
        {spec.showEndValue !== false && endValueProgress > 0.01 && (
          <text
            x={lastPoint.x + 14}
            y={lastPoint.y + 6}
            fill={lineColor}
            fontSize={24}
            fontWeight={800}
            fontFamily={theme.fontFamily.mono}
            opacity={endValueProgress}
            transform={`translate(0, ${(1 - endValueProgress) * 10})`}
          >
            {formatChartValue(lastPoint.value, prefix, suffix)}
          </text>
        )}
      </svg>
    </div>
  );
};
