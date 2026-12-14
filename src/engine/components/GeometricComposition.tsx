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

    case 'flywheel': {
      const spokes = Math.max(4, spec.count ?? 6);
      const outerR = half - strokeW * 2;
      const innerR = outerR * 0.78;
      const hubR = outerR * 0.18;
      const rimWidth = Math.max(strokeW * 1.5, outerR * 0.08);
      return (
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          style={{ display: 'block', overflow: 'visible' }}
        >
          {/* Outer rim */}
          <circle
            cx={half}
            cy={half}
            r={outerR}
            fill="none"
            stroke={color}
            strokeWidth={rimWidth}
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - drawProgress}
          />
          {/* Inner rim */}
          <circle
            cx={half}
            cy={half}
            r={innerR}
            fill="none"
            stroke={color}
            strokeOpacity={0.55}
            strokeWidth={strokeW}
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - drawProgress}
          />
          {/* Radial spokes */}
          {Array.from({ length: spokes }).map((_, idx) => {
            const a = (idx / spokes) * Math.PI * 2 - Math.PI / 2;
            const sx = half + Math.cos(a) * hubR;
            const sy = half + Math.sin(a) * hubR;
            const ex = half + Math.cos(a) * innerR;
            const ey = half + Math.sin(a) * innerR;
            return (
              <line
                key={idx}
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                stroke={color}
                strokeWidth={strokeW * 1.15}
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="1"
                strokeDashoffset={1 - drawProgress}
              />
            );
          })}
          {/* Center axle hub */}
          <circle
            cx={half}
            cy={half}
            r={hubR}
            fill={theme.backgroundColor}
            stroke={color}
            strokeWidth={strokeW * 1.3}
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - drawProgress}
          />
          <circle
            cx={half}
            cy={half}
            r={hubR * 0.35}
            fill={color}
            opacity={drawProgress}
          />
          {/* Reference notch on rim so rotation is visually unmistakable */}
          <circle
            cx={half}
            cy={half - (outerR + innerR) / 2}
            r={Math.max(4, outerR * 0.045)}
            fill={color}
            opacity={drawProgress}
          />
        </svg>
      );
    }

    case 'clock': {
      const r = half - strokeW * 2;
      const tickR1 = r * 0.84;
      const tickR2 = r * 0.94;
      const speed = spec.arcAngle ?? 1;
      const secAngle = ((frame / fps) * 60 * speed * Math.PI) / 180 - Math.PI / 2;
      const minAngle = ((frame / fps) * 12 * speed * Math.PI) / 180 - Math.PI / 2;
      return (
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          style={{ display: 'block' }}
        >
          <circle
            cx={half}
            cy={half}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={strokeW * 1.2}
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - drawProgress}
          />
          {Array.from({ length: 12 }).map((_, idx) => {
            const a = (idx / 12) * Math.PI * 2 - Math.PI / 2;
            return (
              <line
                key={idx}
                x1={half + Math.cos(a) * tickR1}
                y1={half + Math.sin(a) * tickR1}
                x2={half + Math.cos(a) * tickR2}
                y2={half + Math.sin(a) * tickR2}
                stroke={color}
                strokeOpacity={0.5}
                strokeWidth={strokeW * 0.8}
                strokeLinecap="round"
                opacity={drawProgress}
              />
            );
          })}
          {/* Hour/minute hand */}
          <line
            x1={half}
            y1={half}
            x2={half + Math.cos(minAngle) * (r * 0.52)}
            y2={half + Math.sin(minAngle) * (r * 0.52)}
            stroke={color}
            strokeWidth={strokeW * 1.3}
            strokeLinecap="round"
            opacity={drawProgress}
          />
          {/* Second hand */}
          <line
            x1={half}
            y1={half}
            x2={half + Math.cos(secAngle) * (r * 0.74)}
            y2={half + Math.sin(secAngle) * (r * 0.74)}
            stroke={color}
            strokeOpacity={0.75}
            strokeWidth={strokeW * 0.9}
            strokeLinecap="round"
            opacity={drawProgress}
          />
          <circle cx={half} cy={half} r={strokeW * 1.4} fill={color} opacity={drawProgress} />
        </svg>
      );
    }

    case 'speech-bubble': {
      const w = size;
      const h = Math.round(size * 0.68);
      const pad = strokeW * 2;
      const r = Math.min(28, h * 0.25);
      const bw = w - pad * 2;
      const bh = h - pad * 2 - 18;
      const x0 = pad;
      const y0 = pad;
      const tailX = x0 + bw * 0.22;
      const d = [
        `M ${x0 + r} ${y0}`,
        `L ${x0 + bw - r} ${y0}`,
        `Q ${x0 + bw} ${y0} ${x0 + bw} ${y0 + r}`,
        `L ${x0 + bw} ${y0 + bh - r}`,
        `Q ${x0 + bw} ${y0 + bh} ${x0 + bw - r} ${y0 + bh}`,
        `L ${tailX + 18} ${y0 + bh}`,
        `L ${tailX - 4} ${y0 + bh + 18}`,
        `L ${tailX} ${y0 + bh}`,
        `L ${x0 + r} ${y0 + bh}`,
        `Q ${x0} ${y0 + bh} ${x0} ${y0 + bh - r}`,
        `L ${x0} ${y0 + r}`,
        `Q ${x0} ${y0} ${x0 + r} ${y0}`,
        'Z',
      ].join(' ');
      return (
        <svg
          width={w}
          height={h}
          viewBox={`0 0 ${w} ${h}`}
          style={{ display: 'block', overflow: 'visible' }}
        >
          <path
            d={d}
            fill={spec.fill ? theme.backgroundColor : 'none'}
            stroke={color}
            strokeWidth={strokeW * 1.25}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - drawProgress}
          />
        </svg>
      );
    }

    case 'path-dot': {
      const w = size;
      const h = 48;
      const pad = 16;
      const usable = w - pad * 2;
      const dotSpeed = spec.arcAngle ?? 0.35;
      const cycle = ((frame / fps) * dotSpeed) % 1;
      const easeCycle = Easing.inOut(Easing.cubic)(cycle);
      const dotX = pad + usable * easeCycle;
      return (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block' }}>
          <line
            x1={pad}
            y1={h / 2}
            x2={pad + usable * drawProgress}
            y2={h / 2}
            stroke={color}
            strokeOpacity={0.45}
            strokeWidth={strokeW}
            strokeLinecap="round"
          />
          <circle
            cx={dotX}
            cy={h / 2}
            r={7}
            fill={color}
            opacity={drawProgress > 0.6 ? 1 : 0}
          />
        </svg>
      );
    }

    default:
      return null;
  }
};
