import React, { createContext, useContext } from 'react';
import type {
  ColorTokenOrHex,
  DesignPresetName,
  VisualDesignConfig,
} from './types';

export const DESIGN_PRESETS: Record<DesignPresetName, VisualDesignConfig> = {
  'minimal-dark': {
    backgroundColor: '#0B0F17',
    surfaceColor: '#161E2E',
    textColor: '#F8FAFC',
    mutedColor: '#94A3B8',
    primaryIconColor: '#F8FAFC',
    secondaryAccentColor: '#38BDF8',
    positiveChartColor: '#22C55E',
    negativeChartColor: '#EF4444',
    defaultAnimationSpeed: 1.0,
    motionIntensity: 1.0,
    iconStrokeWidth: 1.85,
    cameraIntensity: 1.0,
    fontFamily: {
      heading: 'Inter, system-ui, -apple-system, sans-serif',
      body: 'Inter, system-ui, -apple-system, sans-serif',
      mono: 'JetBrains Mono, ui-monospace, SFMono-Regular, monospace',
    },
  },
  'editorial-light': {
    backgroundColor: '#F8FAFC',
    surfaceColor: '#E2E8F0',
    textColor: '#0F172A',
    mutedColor: '#64748B',
    primaryIconColor: '#0F172A',
    secondaryAccentColor: '#2563EB',
    positiveChartColor: '#16A34A',
    negativeChartColor: '#DC2626',
    defaultAnimationSpeed: 1.0,
    motionIntensity: 0.9,
    iconStrokeWidth: 1.85,
    cameraIntensity: 0.85,
    fontFamily: {
      heading: 'Inter, system-ui, -apple-system, sans-serif',
      body: 'Inter, system-ui, -apple-system, sans-serif',
      mono: 'JetBrains Mono, ui-monospace, SFMono-Regular, monospace',
    },
  },
  'slate-cyan': {
    backgroundColor: '#090D16',
    surfaceColor: '#1E293B',
    textColor: '#F1F5F9',
    mutedColor: '#94A3B8',
    primaryIconColor: '#38BDF8',
    secondaryAccentColor: '#F59E0B',
    positiveChartColor: '#10B981',
    negativeChartColor: '#F43F5E',
    defaultAnimationSpeed: 1.0,
    motionIntensity: 1.0,
    iconStrokeWidth: 2.0,
    cameraIntensity: 1.0,
    fontFamily: {
      heading: 'Inter, system-ui, -apple-system, sans-serif',
      body: 'Inter, system-ui, -apple-system, sans-serif',
      mono: 'JetBrains Mono, ui-monospace, SFMono-Regular, monospace',
    },
  },
  'warm-paper': {
    backgroundColor: '#FAF7F2',
    surfaceColor: '#E7E0D6',
    textColor: '#1C1917',
    mutedColor: '#78716C',
    primaryIconColor: '#1C1917',
    secondaryAccentColor: '#D97706',
    positiveChartColor: '#15803D',
    negativeChartColor: '#B91C1C',
    defaultAnimationSpeed: 0.95,
    motionIntensity: 0.85,
    iconStrokeWidth: 1.75,
    cameraIntensity: 0.85,
    fontFamily: {
      heading: 'Inter, system-ui, -apple-system, sans-serif',
      body: 'Inter, system-ui, -apple-system, sans-serif',
      mono: 'JetBrains Mono, ui-monospace, SFMono-Regular, monospace',
    },
  },
};

export const DEFAULT_DESIGN_CONFIG: VisualDesignConfig =
  DESIGN_PRESETS['minimal-dark'];

export function createDesignConfig(
  overrides?: Partial<VisualDesignConfig>,
  preset: DesignPresetName = 'minimal-dark'
): VisualDesignConfig {
  const base = DESIGN_PRESETS[preset] ?? DEFAULT_DESIGN_CONFIG;
  return {
    ...base,
    ...overrides,
    fontFamily: {
      ...base.fontFamily,
      ...(overrides?.fontFamily ?? {}),
    },
  };
}

export function resolveColor(
  tokenOrHex: ColorTokenOrHex | undefined,
  theme: VisualDesignConfig,
  fallback?: string
): string {
  if (!tokenOrHex) {
    return fallback ?? theme.primaryIconColor;
  }
  switch (tokenOrHex) {
    case 'background':
      return theme.backgroundColor;
    case 'surface':
      return theme.surfaceColor;
    case 'text':
      return theme.textColor;
    case 'muted':
      return theme.mutedColor;
    case 'primary':
      return theme.primaryIconColor;
    case 'accent':
      return theme.secondaryAccentColor;
    case 'positive':
      return theme.positiveChartColor;
    case 'negative':
      return theme.negativeChartColor;
    default:
      return tokenOrHex;
  }
}

const DesignThemeContext = createContext<VisualDesignConfig>(DEFAULT_DESIGN_CONFIG);

export const DesignThemeProvider: React.FC<{
  config?: Partial<VisualDesignConfig>;
  preset?: DesignPresetName;
  children: React.ReactNode;
}> = ({ config, preset = 'minimal-dark', children }) => {
  const merged = createDesignConfig(config, preset);
  return React.createElement(
    DesignThemeContext.Provider,
    { value: merged },
    children
  );
};

export function useDesignTheme(): VisualDesignConfig {
  return useContext(DesignThemeContext);
}
