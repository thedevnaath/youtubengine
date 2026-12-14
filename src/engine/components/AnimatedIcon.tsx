import React from 'react';
import * as LucideIcons from 'lucide-react';
import * as PhosphorIcons from '@phosphor-icons/react';
import type { IconElementSpec } from '../types';
import { resolveColor, useDesignTheme } from '../theme';

function toPascalCase(name: string): string {
  return name
    .replace(/[-_]+(.)/g, (_, c: string) => c.toUpperCase())
    .replace(/^(.)/, (_, c: string) => c.toUpperCase());
}

export interface AnimatedIconProps {
  spec: IconElementSpec;
  drawProgress?: number;
}

/**
 * Reusable SVG Icon component supporting Lucide, Phosphor, and custom SVG paths.
 * Uses consistent strokeWidth from global VisualDesignConfig and supports progressive stroke drawing.
 */
export const AnimatedIcon: React.FC<AnimatedIconProps> = ({
  spec,
  drawProgress = 1,
}) => {
  const theme = useDesignTheme();
  const size = spec.size ?? 96;
  const strokeWidth = spec.strokeWidth ?? theme.iconStrokeWidth;
  const color = resolveColor(spec.color, theme, theme.primaryIconColor);
  const haloColor = resolveColor(
    spec.haloColor,
    theme,
    theme.secondaryAccentColor
  );

  const pascalName = toPascalCase(spec.name);
  const library = spec.library ?? 'lucide';

  let iconNode: React.ReactNode = null;

  if (spec.customPaths && spec.customPaths.length > 0) {
    iconNode = (
      <svg
        width={size}
        height={size}
        viewBox={spec.viewBox ?? '0 0 24 24'}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ display: 'block' }}
      >
        {spec.customPaths.map((d, idx) => (
          <path
            key={idx}
            d={d}
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={1 - drawProgress}
          />
        ))}
      </svg>
    );
  } else if (library === 'phosphor') {
    const PhosphorComp = (PhosphorIcons as unknown as Record<string, React.ComponentType<Record<string, unknown>>>)[
      pascalName
    ];
    if (PhosphorComp) {
      iconNode = (
        <PhosphorComp
          size={size}
          color={color}
          weight={spec.weight ?? 'regular'}
        />
      );
    }
  } else {
    const LucideComp = (LucideIcons as unknown as Record<string, React.ComponentType<Record<string, unknown>>>)[
      pascalName
    ];
    if (LucideComp) {
      iconNode = (
        <LucideComp
          size={size}
          color={color}
          strokeWidth={strokeWidth}
          style={
            drawProgress < 0.999
              ? {
                  display: 'block',
                  strokeDasharray: 80,
                  strokeDashoffset: 80 * (1 - drawProgress),
                }
              : { display: 'block' }
          }
        />
      );
    }
  }

  // Fallback geometric mark if icon name not found
  if (!iconNode) {
    iconNode = (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        style={{ display: 'block' }}
      >
        <circle cx="12" cy="12" r="9" />
      </svg>
    );
  }

  const halo = spec.halo ?? 'none';
  if (halo === 'none') {
    return (
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {iconNode}
      </div>
    );
  }

  const outerSize = Math.round(size * 1.55);
  return (
    <div
      style={{
        position: 'relative',
        width: outerSize,
        height: outerSize,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <svg
        width={outerSize}
        height={outerSize}
        viewBox={`0 0 ${outerSize} ${outerSize}`}
        style={{ position: 'absolute', inset: 0 }}
      >
        {halo === 'soft-circle' && (
          <circle
            cx={outerSize / 2}
            cy={outerSize / 2}
            r={outerSize / 2 - 2}
            fill={haloColor}
            fillOpacity={0.12}
          />
        )}
        <circle
          cx={outerSize / 2}
          cy={outerSize / 2}
          r={outerSize / 2 - 3}
          fill="none"
          stroke={haloColor}
          strokeOpacity={halo === 'ring' ? 0.65 : 0.35}
          strokeWidth={Math.max(1.5, strokeWidth * 0.9)}
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset={1 - drawProgress}
        />
      </svg>
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {iconNode}
      </div>
    </div>
  );
};
