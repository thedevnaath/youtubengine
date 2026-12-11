import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { BackgroundSpec, TransitionSpec } from './types';
import { clamp01 } from './motion';
import { resolveColor, useDesignTheme } from './theme';

export interface BackgroundLayerProps {
  background?: BackgroundSpec;
}

/**
 * Clean, minimal SVG/CSS background layer driven by global VisualDesignConfig.
 */
export const BackgroundLayer: React.FC<BackgroundLayerProps> = ({
  background,
}) => {
  const theme = useDesignTheme();
  const bgCol = resolveColor(background?.color, theme, theme.backgroundColor);
  const accentCol = resolveColor(
    background?.accentColor,
    theme,
    theme.surfaceColor
  );
  const type = background?.type ?? 'solid';

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: bgCol,
        overflow: 'hidden',
      }}
    >
      {type === 'radial' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `radial-gradient(circle at 50% 45%, ${accentCol}55 0%, ${bgCol} 72%)`,
          }}
        />
      )}

      {type === 'grid' && (
        <svg
          width={1920}
          height={1080}
          style={{
            position: 'absolute',
            inset: 0,
            opacity: background?.gridOpacity ?? 0.28,
          }}
        >
          <defs>
            <pattern
              id="engine-bg-grid"
              width={64}
              height={64}
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 64 0 L 0 0 0 64"
                fill="none"
                stroke={accentCol}
                strokeWidth={1}
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#engine-bg-grid)" />
        </svg>
      )}

      {type === 'dots' && (
        <svg
          width={1920}
          height={1080}
          style={{
            position: 'absolute',
            inset: 0,
            opacity: background?.gridOpacity ?? 0.35,
          }}
        >
          <defs>
            <pattern
              id="engine-bg-dots"
              width={48}
              height={48}
              patternUnits="userSpaceOnUse"
            >
              <circle cx={24} cy={24} r={1.6} fill={accentCol} />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#engine-bg-dots)" />
        </svg>
      )}

      {(background?.vignette ?? 0) > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: `radial-gradient(circle at center, transparent 48%, rgba(0,0,0,${(background?.vignette ?? 0.3) * 0.65}) 100%)`,
          }}
        />
      )}
    </div>
  );
};

export interface TransitionWrapperProps {
  transition?: TransitionSpec;
  frame: number;
  fps: number;
  children: React.ReactNode;
}

/**
 * Deterministic scene / shot entrance transition wrapper.
 */
export const TransitionWrapper: React.FC<TransitionWrapperProps> = ({
  transition,
  frame,
  fps,
  children,
}) => {
  const theme = useDesignTheme();
  const type = transition?.type ?? 'fade';
  if (type === 'none' || type === 'cut') {
    return <div style={{ position: 'absolute', inset: 0 }}>{children}</div>;
  }

  const durSec =
    (transition?.duration ?? 0.4) / Math.max(0.2, theme.defaultAnimationSpeed);
  const durFrames = Math.max(1, Math.round(durSec * fps));
  const p = Easing.out(Easing.cubic)(clamp01(frame / durFrames));

  if (p >= 0.999) {
    return <div style={{ position: 'absolute', inset: 0 }}>{children}</div>;
  }

  let opacity = 1;
  let transform = '';
  let clipPath: string | undefined;

  switch (type) {
    case 'fade':
      opacity = p;
      break;
    case 'slideLeft':
      transform = `translateX(${interpolate(p, [0, 1], [1920, 0])}px)`;
      break;
    case 'slideRight':
      transform = `translateX(${interpolate(p, [0, 1], [-1920, 0])}px)`;
      break;
    case 'slideUp':
      transform = `translateY(${interpolate(p, [0, 1], [1080, 0])}px)`;
      break;
    case 'slideDown':
      transform = `translateY(${interpolate(p, [0, 1], [-1080, 0])}px)`;
      break;
    case 'wipe':
      clipPath = `inset(0 ${(1 - p) * 100}% 0 0)`;
      break;
    case 'zoomIn':
      opacity = p;
      transform = `scale(${interpolate(p, [0, 1], [0.88, 1])})`;
      break;
    case 'zoomOut':
      opacity = p;
      transform = `scale(${interpolate(p, [0, 1], [1.14, 1])})`;
      break;
    case 'morph':
      opacity = p;
      transform = `scale(${interpolate(p, [0, 1], [0.95, 1])})`;
      break;
  }

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity,
        transform: transform || undefined,
        clipPath,
      }}
    >
      {children}
    </div>
  );
};
