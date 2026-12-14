import React from 'react';
import { Easing } from 'remotion';
import type { ArrowElementSpec } from '../types';
import type { TimelineContextValue } from '../timeline';
import { resolveTriggerToSceneFrame } from '../timeline';
import { resolveColor, useDesignTheme } from '../theme';
import { clamp01 } from '../motion';

export interface ConnectingArrowProps {
  spec: ArrowElementSpec;
  frame: number;
  timeline: TimelineContextValue;
}

/**
 * Full-frame SVG overlay for progressive connecting arrows & lines between [x%, y%] coordinates.
 */
export const ConnectingArrow: React.FC<ConnectingArrowProps> = ({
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
  if (frame < startFrame) return null;

  const durSec =
    (spec.drawDuration ?? 0.95) / Math.max(0.2, theme.defaultAnimationSpeed);
  const durFrames = Math.max(1, Math.round(durSec * fps));
  const progress = Easing.inOut(Easing.cubic)(
    clamp01((frame - startFrame) / durFrames)
  );

  const [x1Pct, y1Pct] = spec.from;
  const [x2Pct, y2Pct] = spec.to;

  const x1 = (x1Pct / 100) * 1920;
  const y1 = (y1Pct / 100) * 1080;
  const x2 = (x2Pct / 100) * 1920;
  const y2 = (y2Pct / 100) * 1080;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(1, Math.hypot(dx, dy));
  const curve = spec.curve ?? 0;

  // Perpendicular control point for quadratic Bezier
  const mx = (x1 + x2) / 2 - (dy / len) * (len * 0.35 * curve);
  const my = (y1 + y2) / 2 + (dx / len) * (len * 0.35 * curve);

  const d =
    Math.abs(curve) < 0.01
      ? `M ${x1} ${y1} L ${x2} ${y2}`
      : `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`;

  // Tangent angle at end of curve
  const endAngle =
    Math.abs(curve) < 0.01
      ? Math.atan2(dy, dx)
      : Math.atan2(y2 - my, x2 - mx);

  const color = resolveColor(spec.color, theme, theme.mutedColor);
  const strokeW = spec.strokeWidth ?? Math.max(2, theme.iconStrokeWidth * 1.3);
  const head = spec.head ?? 'arrow';
  const headAppear = clamp01((progress - 0.72) / 0.28);

  return (
    <svg
      width={1920}
      height={1080}
      viewBox="0 0 1920 1080"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: spec.z ?? 8,
      }}
    >
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={strokeW}
        strokeLinecap="round"
        strokeDasharray={spec.dashed ? '10 10' : '1'}
        pathLength={spec.dashed ? undefined : 1}
        strokeDashoffset={spec.dashed ? undefined : 1 - progress}
        opacity={spec.dashed ? progress : 1}
      />

      {head === 'arrow' && headAppear > 0.01 && (
        <g
          transform={`translate(${x2}, ${y2}) rotate(${(endAngle * 180) / Math.PI}) scale(${headAppear})`}
          opacity={headAppear}
        >
          <path
            d="M -14 -8 L 0 0 L -14 8"
            fill="none"
            stroke={color}
            strokeWidth={strokeW}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {head === 'dot' && headAppear > 0.01 && (
        <circle cx={x2} cy={y2} r={strokeW * 2 * headAppear} fill={color} />
      )}
    </svg>
  );
};
