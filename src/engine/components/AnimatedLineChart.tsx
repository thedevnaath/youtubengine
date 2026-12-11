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

  const width = spec.width ?? 760;
  const height = spec.height ?? 420;
  const padLeft = 72;
  const padRight = 56;
  const padTop = spec.title ? 68 : 36;
  const padBottom = spec.showXLabels !== false ? 52 : 28;

  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const startFrame = resolveTriggerToSceneFrame(
    spec.animateAt ?? spec.enter?.at,
    timeline,
    timeline.shotStartSec
  );

  const totalSec =
    (spec.drawDuration ?? 2.0) / Math.max(0.2, theme.defaultAnimationSpeed);
  const totalFrames = Math.max(10, Math.round(totalSec * fps));
  const localFrame = Math.max(0, frame - startFrame);
  const t = clamp01(localFrame / totalFrames);

  // Staged sequence:
  // 0.00 - 0.18: Vertical axis draws bottom-to-top
  // 0.12 - 0.30: Horizontal axis draws left-to-right
  // 0.25 - 0.88: Line + area draw progressively
  // 0.82 - 1.00: End value & final emphasis
  const yAxisProgress = Easing.out(Easing.cubic)(clamp01(t / 0.18));
  const xAxisProgress = Easing.out(Easing.cubic)(clamp01((t - 0.12) / 0.18));
  const lineProgress = Easing.inOut(Easing.cubic)(clamp01((t - 0.25) / 0.65));
  const endValueProgress = Easing.out(Easing.back(1.3))(
    clamp01((t - 0.82) / 0.18)
  );

  const data = spec.data;
  const { points, minVal, maxVal, lineColor, linePath, areaPath, pathLen } =
    useMemo(() => {
      if (!data || data.length === 0) {
        return {
          points: [],
          minVal: 0,
          maxVal: 100,
          lineColor: theme.secondaryAccentColor,
          linePath: '',
          areaPath: '',
          pathLen: 1,
        };
      }

      const values = data.map((d) => d.value);
      const rawMin = Math.min(...values);
      const rawMax = Math.max(...values);
      const span = Math.max(1e-6, rawMax - rawMin);
      const minV = rawMin - span * 0.12;
      const maxV = rawMax + span * 0.12;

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

      // Build smooth cubic bezier or polyline path
      let dLine = '';
      if (pts.length > 0) {
        dLine = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
        for (let i = 1; i < pts.length; i++) {
          const prev = pts[i - 1];
          const curr = pts[i];
          if (spec.smooth !== false) {
            const cx = (prev.x + curr.x) / 2;
            dLine += ` C ${cx.toFixed(2)} ${prev.y.toFixed(2)}, ${cx.toFixed(2)} ${curr.y.toFixed(2)}, ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`;
          } else {
            dLine += ` L ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`;
          }
        }
      }

      const baseY = padTop + innerH;
      const dArea =
        pts.length > 1
          ? `${dLine} L ${pts[pts.length - 1].x.toFixed(2)} ${baseY} L ${pts[0].x.toFixed(2)} ${baseY} Z`
          : '';

      // Approximate path length for deterministic dashoffset & endpoint tracking
      let len = 0;
      for (let i = 1; i < pts.length; i++) {
        const dx = pts[i].x - pts[i - 1].x;
        const dy = pts[i].y - pts[i - 1].y;
        len += Math.hypot(dx, dy);
      }

      return {
        points: pts,
        minVal: minV,
        maxVal: maxV,
        lineColor: col,
        linePath: dLine,
        areaPath: dArea,
        pathLen: Math.max(1, len),
      };
    }, [data, innerW, innerH, padLeft, padTop, spec.sentiment, spec.smooth, theme]);

  if (points.length === 0) return null;

  // Interpolate current endpoint position along segments
  const exactIndex = lineProgress * Math.max(0, points.length - 1);
  const idxA = Math.min(points.length - 1, Math.floor(exactIndex));
  const idxB = Math.min(points.length - 1, idxA + 1);
  const segT = exactIndex - idxA;
  const tipX = interpolate(segT, [0, 1], [points[idxA].x, points[idxB].x]);
  const tipY = interpolate(segT, [0, 1], [points[idxA].y, points[idxB].y]);

  const strokeW = Math.max(2.5, theme.iconStrokeWidth * 1.6);
  const clipId = `area-clip-${spec.id}`;
  const gradId = `area-grad-${spec.id}`;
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
              width={innerW * lineProgress}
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
        <line
          x1={padLeft}
          y1={padTop + innerH}
          x2={padLeft}
          y2={padTop + innerH - innerH * yAxisProgress}
          stroke={theme.mutedColor}
          strokeWidth={Math.max(1.5, theme.iconStrokeWidth)}
          strokeLinecap="round"
        />

        {/* 2. Horizontal Axis (draws left to right) */}
        <line
          x1={padLeft}
          y1={padTop + innerH}
          x2={padLeft + innerW * xAxisProgress}
          y2={padTop + innerH}
          stroke={theme.mutedColor}
          strokeWidth={Math.max(1.5, theme.iconStrokeWidth)}
          strokeLinecap="round"
        />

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
              {prefix}
              {Math.round(maxVal)}
              {suffix}
            </text>
            <text
              x={padLeft - 12}
              y={padTop + innerH}
              textAnchor="end"
              fill={theme.mutedColor}
              fontSize={14}
              fontFamily={theme.fontFamily.mono}
            >
              {prefix}
              {Math.round(minVal)}
              {suffix}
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
            pathLength={pathLen}
            strokeDasharray={pathLen}
            strokeDashoffset={pathLen * (1 - lineProgress)}
          />
        )}

        {/* 4. Data Markers (pop in as line passes each point) */}
        {spec.showMarkers !== false &&
          points.map((pt, idx) => {
            const ptThreshold =
              points.length === 1 ? 0 : idx / (points.length - 1);
            if (lineProgress < ptThreshold && !pt.highlight) return null;
            const pop = clamp01((lineProgress - ptThreshold) * 8);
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
              r={12 + Math.sin(localFrame * 0.2) * 3}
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
            {prefix}
            {lastPoint.value}
            {suffix}
          </text>
        )}
      </svg>
    </div>
  );
};
