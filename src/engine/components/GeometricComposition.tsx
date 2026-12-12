import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { GeometryElementSpec } from '../types';
import type { TimelineContextValue } from '../timeline';
import { resolveTriggerToSceneFrame } from '../timeline';
import { resolveColor, useDesignTheme } from '../theme';
import { clamp01 } from '../motion';

export interface GeometricCompositionProps {
  spec: GeometryElementSpec;
  frame: number;
  timeline: TimelineContextValue;
  drawProgress?: number;
}

/**
 * Pure SVG geometric compositions: circles, rings, concentric ripples,
 * orbital arcs, polygons, dot-grids, dividers, and morphing shapes.
 */
export const GeometricComposition: React.FC<GeometricCompositionProps> = ({
  spec,
  frame,
  timeline,
  drawProgress = 1,
}) => {
  const theme = useDesignTheme();
  const { fps } = timeline;

  const size = spec.size ?? 240;
  const half = size / 2;
  const color = resolveColor(spec.color, theme, theme.primaryIconColor);
  const secondary = resolveColor(
    spec.secondaryColor,
    theme,
    theme.secondaryAccentColor
  );
  const strokeW = spec.strokeWidth ?? theme.iconStrokeWidth * 1.2;

  switch (spec.shape) {
    case 'circle':
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={half}
            cy={half}
            r={half - strokeW}
            fill={spec.fill !== false ? color : 'none'}
            fillOpacity={spec.fill !== false ? 0.16 : 0}
            stroke={color}
            strokeWidth={strokeW}
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - drawProgress}
          />
        </svg>
      );

    case 'ring': {
      const arc = spec.arcAngle ?? 1;
      return (
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          style={{ transform: 'rotate(-90deg)' }}
        >
          <circle
            cx={half}
            cy={half}
            r={half - strokeW * 2}
            fill="none"
            stroke={theme.surfaceColor}
            strokeWidth={strokeW}
          />
          <circle
            cx={half}
            cy={half}
            r={half - strokeW * 2}
            fill="none"
            stroke={color}
            strokeWidth={strokeW * 1.4}
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - arc * drawProgress}
          />
        </svg>
      );
    }

    case 'concentric': {
      const rings = Math.max(2, spec.count ?? 3);
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {Array.from({ length: rings }).map((_, idx) => {
            const frac = (idx + 1) / rings;
            const r = (half - strokeW * 2) * frac;
            return (
              <circle
                key={idx}
                cx={half}
                cy={half}
                r={r}
                fill="none"
                stroke={idx === 0 ? secondary : color}
                strokeOpacity={1 - idx * (0.65 / rings)}
                strokeWidth={strokeW}
                pathLength={1}
                strokeDasharray="1"
                strokeDashoffset={1 - drawProgress}
              />
            );
          })}
        </svg>
      );
    }

    case 'orbit': {
      const dots = Math.max(2, spec.count ?? 3);
      const angleBase = (frame / fps) * 0.9;
      const r = half - 18;
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={half}
            cy={half}
            r={r}
            fill="none"
            stroke={color}
            strokeOpacity={0.28}
            strokeWidth={strokeW}
            strokeDasharray="6 8"
          />
          {Array.from({ length: dots }).map((_, idx) => {
            const a = angleBase + (idx / dots) * Math.PI * 2;
            const dx = half + Math.cos(a) * r;
            const dy = half + Math.sin(a) * r;
            return (
              <circle
                key={idx}
                cx={dx}
                cy={dy}
                r={7}
                fill={idx === 0 ? secondary : color}
              />
            );
          })}
        </svg>
      );
    }

    case 'dot-grid': {
      const cols = Math.max(2, spec.count ?? 5);
      const step = size / (cols + 1);
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {Array.from({ length: cols * cols }).map((_, idx) => {
            const r = Math.floor(idx / cols);
            const c = idx % cols;
            const reveal = clamp01(drawProgress * (cols * cols) - idx * 0.5);
            return (
              <circle
                key={idx}
                cx={(c + 1) * step}
                cy={(r + 1) * step}
                r={3.5 * reveal}
                fill={color}
                opacity={0.45}
              />
            );
          })}
        </svg>
      );
    }

    case 'line-divider':
      return (
        <svg width={size} height={24} viewBox={`0 0 ${size} 24`}>
          <line
            x1={0}
            y1={12}
            x2={size * drawProgress}
            y2={12}
            stroke={color}
            strokeWidth={strokeW}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'polygon': {
      const sides = Math.max(3, spec.count ?? 6);
      const r = half - strokeW * 2;
      const pts = Array.from({ length: sides })
        .map((_, idx) => {
          const a = (idx / sides) * Math.PI * 2 - Math.PI / 2;
          return `${(half + Math.cos(a) * r).toFixed(1)},${(half + Math.sin(a) * r).toFixed(1)}`;
        })
        .join(' ');
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <polygon
            points={pts}
            fill={spec.fill ? color : 'none'}
            fillOpacity={spec.fill ? 0.14 : 0}
            stroke={color}
            strokeWidth={strokeW}
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - drawProgress}
          />
        </svg>
      );
    }

    case 'morph-shape': {
      const morphFrame = resolveTriggerToSceneFrame(
        spec.morphAt,
        timeline,
        timeline.shotStartSec + 0.8
      );
      const morphT = Easing.inOut(Easing.cubic)(
        clamp01((frame - morphFrame) / Math.max(1, Math.round(0.7 * fps)))
      );
      const target = spec.morphTo ?? 'circle';
      const targetRadius = target === 'circle' ? half : target === 'hexagon' ? half * 0.35 : 8;
      const rx = interpolate(morphT, [0, 1], [8, targetRadius]);
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <rect
            x={strokeW * 2}
            y={strokeW * 2}
            width={size - strokeW * 4}
            height={size - strokeW * 4}
            rx={rx}
            fill={spec.fill ? secondary : 'none'}
            fillOpacity={spec.fill ? 0.16 : 0}
            stroke={morphT > 0.5 ? secondary : color}
            strokeWidth={strokeW}
          />
        </svg>
      );
    }

    case 'cross': {
      const pad = Math.max(8, strokeW * 2.5);
      const p1 = clamp01(drawProgress * 2);
      const p2 = clamp01((drawProgress - 0.5) * 2);
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <line
            x1={pad}
            y1={pad}
            x2={size - pad}
            y2={size - pad}
            stroke={color}
            strokeWidth={strokeW * 1.4}
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - p1}
            opacity={p1 > 0.001 ? 1 : 0}
          />
          <line
            x1={size - pad}
            y1={pad}
            x2={pad}
            y2={size - pad}
            stroke={color}
            strokeWidth={strokeW * 1.4}
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - p2}
            opacity={p2 > 0.001 ? 1 : 0}
          />
        </svg>
      );
    }

    default:
      return null;
  }
};
