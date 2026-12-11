import React from 'react';
import type { AnchorPoint, BaseElementSpec } from '../types';
import type { ComputedMotionTransform } from '../motion';
import { resolveColor, useDesignTheme } from '../theme';

function getAnchorOffset(anchor: AnchorPoint = 'center'): string {
  switch (anchor) {
    case 'top-left':
      return 'translate(0%, 0%)';
    case 'top':
      return 'translate(-50%, 0%)';
    case 'top-right':
      return 'translate(-100%, 0%)';
    case 'left':
      return 'translate(0%, -50%)';
    case 'right':
      return 'translate(-100%, -50%)';
    case 'bottom-left':
      return 'translate(0%, -100%)';
    case 'bottom':
      return 'translate(-50%, -100%)';
    case 'bottom-right':
      return 'translate(-100%, -100%)';
    case 'center':
    default:
      return 'translate(-50%, -50%)';
  }
}

export interface ElementWrapperProps {
  spec: BaseElementSpec;
  motion: ComputedMotionTransform;
  children: React.ReactNode;
  style?: React.CSSProperties;
}

export const ElementWrapper: React.FC<ElementWrapperProps> = ({
  spec,
  motion,
  children,
  style,
}) => {
  const theme = useDesignTheme();
  if (!motion.visible) return null;

  const x = spec.x ?? 50;
  const y = spec.y ?? 50;
  const anchorTransform = getAnchorOffset(spec.anchor);

  const glowCol = motion.glowColor
    ? resolveColor(motion.glowColor, theme)
    : theme.secondaryAccentColor;

  const filter =
    motion.glowIntensity > 0.01
      ? `drop-shadow(0 0 ${Math.round(18 * motion.glowIntensity)}px ${glowCol})`
      : undefined;

  const clipPath =
    motion.wipeProgress < 0.999
      ? `inset(0 ${(1 - motion.wipeProgress) * 100}% 0 0)`
      : undefined;

  return (
    <div
      data-element-id={spec.id}
      style={{
        position: 'absolute',
        left: `${x}%`,
        top: `${y}%`,
        zIndex: spec.z ?? 10,
        opacity: motion.opacity,
        transform: `${anchorTransform} translate3d(${motion.translateX.toFixed(2)}px, ${motion.translateY.toFixed(2)}px, 0) scale(${motion.scale.toFixed(4)}) rotate(${motion.rotation.toFixed(2)}deg)`,
        transformOrigin: 'center center',
        filter,
        clipPath,
        pointerEvents: 'none',
        ...style,
      }}
    >
      {children}
    </div>
  );
};
