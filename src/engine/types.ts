import type { WordTimestamp } from '../types';

export type { WordTimestamp };

/**
 * Global visual design configuration (Section 6).
 * Changing these settings updates the entire video consistently.
 */
export interface VisualDesignConfig {
  /** Canvas background color */
  backgroundColor: string;
  /** Subtle surface / grid / axis guide color */
  surfaceColor: string;
  /** Primary typography color */
  textColor: string;
  /** Secondary / muted label and axis color */
  mutedColor: string;
  /** Primary icon and primary stroke color */
  primaryIconColor: string;
  /** Secondary / accent color for highlights, markers, and focal elements */
  secondaryAccentColor: string;
  /** Positive growth / bullish chart color */
  positiveChartColor: string;
  /** Negative decline / bearish chart color */
  negativeChartColor: string;
  /** Global animation speed multiplier (1.0 = normal, >1 = faster, <1 = slower) */
  defaultAnimationSpeed: number;
  /** Global motion amplitude/intensity multiplier (0 = still, 1 = standard, 1.5 = energetic) */
  motionIntensity: number;
  /** Consistent stroke width applied to SVG icons, lines, and charts */
  iconStrokeWidth: number;
  /** Global camera movement intensity multiplier (0 = locked, 1 = standard) */
  cameraIntensity: number;
  /** Typography families */
  fontFamily: {
    heading: string;
    body: string;
    mono: string;
  };
}

export type DesignPresetName =
  | 'cream-teal'
  | 'minimal-dark'
  | 'editorial-light'
  | 'slate-cyan'
  | 'warm-paper';

/**
 * Narration-locked trigger types (inspired by Motion Studio REMOTION.md §3).
 */
export type Trigger =
  | { type: 'sceneStart'; offset?: number }
  | { type: 'sceneEnd'; offset?: number }
  | { type: 'shotStart'; offset?: number }
  | { type: 'shotEnd'; offset?: number }
  | { type: 'time'; seconds: number }
  | { type: 'sceneTime'; seconds: number }
  | { type: 'shotTime'; seconds: number }
  | {
      type: 'word';
      value: string;
      occurrence?: number;
      edge?: 'start' | 'end';
      offset?: number;
      scope?: 'shot' | 'scene' | 'global';
    }
  | {
      type: 'phrase';
      value: string;
      occurrence?: number;
      edge?: 'start' | 'end';
      offset?: number;
      scope?: 'shot' | 'scene' | 'global';
    }
  | {
      type: 'wordIndex';
      index: number;
      edge?: 'start' | 'end';
      offset?: number;
    };

export type EasingName =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'expoOut'
  | 'expoInOut'
  | 'backOut'
  | 'circOut'
  | 'spring'
  | 'snappy'
  | 'smooth';

export type EasingSpec = EasingName | { bezier: [number, number, number, number] };

export type EnterType =
  | 'none'
  | 'fade'
  | 'scale'
  | 'scaleDown'
  | 'rise'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'pop'
  | 'draw'
  | 'wipe'
  | 'rotateIn';

export interface EnterSpec {
  type: EnterType;
  at?: Trigger;
  delay?: number; // seconds
  duration?: number; // seconds
  easing?: EasingSpec;
  distance?: number; // px at 1080p
  stagger?: number; // seconds per child/item
}

export type ExitType =
  | 'none'
  | 'fade'
  | 'scale'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'collapse'
  | 'converge';

export interface ExitSpec {
  type: ExitType;
  at?: Trigger;
  duration?: number; // seconds
  easing?: EasingSpec;
  distance?: number;
  /** Target [x%, y%] for 'converge' exit */
  to?: [number, number];
}

export type IdleType = 'none' | 'float' | 'breathe' | 'drift' | 'spin' | 'pulse';

export interface IdleSpec {
  type: IdleType;
  amplitude?: number;
  speed?: number;
}

export type EmphasisType = 'pulse' | 'pop' | 'shake' | 'glow' | 'highlight';

export interface EmphasisSpec {
  type: EmphasisType;
  at: Trigger;
  duration?: number;
  intensity?: number;
  color?: ColorTokenOrHex;
}

export type AnimatableProp = 'x' | 'y' | 'scale' | 'rotation' | 'opacity';

export interface KeyframeSpec {
  property: AnimatableProp;
  at: Trigger | number; // Trigger or seconds from element enter
  value: number;
  easing?: EasingSpec;
}

export type MotionRole = 'primary' | 'secondary' | 'tertiary';

export type ColorToken =
  | 'background'
  | 'surface'
  | 'text'
  | 'muted'
  | 'primary'
  | 'accent'
  | 'positive'
  | 'negative';

export type ColorTokenOrHex = ColorToken | (string & {});

export type AnchorPoint =
  | 'center'
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right';

export interface BaseElementSpec {
  id: string;
  /** X position in % of frame width (0-100) */
  x?: number;
  /** Y position in % of frame height (0-100) */
  y?: number;
  anchor?: AnchorPoint;
  scale?: number;
  rotation?: number;
  opacity?: number;
  z?: number;
  motionRole?: MotionRole;
  enter?: EnterSpec;
  exit?: ExitSpec;
  idle?: IdleSpec;
  emphasis?: EmphasisSpec[];
  keyframes?: KeyframeSpec[];
}

export interface IconElementSpec extends BaseElementSpec {
  type: 'icon';
  /** Lucide icon name (e.g. 'TrendingUp', 'trending-up') or Phosphor name */
  name: string;
  library?: 'lucide' | 'phosphor';
  /** Custom inline SVG path(s) if not using Lucide/Phosphor */
  customPaths?: string[];
  viewBox?: string;
  size?: number;
  color?: ColorTokenOrHex;
  strokeWidth?: number;
  /** Optional minimal circular or ring halo around the icon */
  halo?: 'none' | 'ring' | 'soft-circle';
  haloColor?: ColorTokenOrHex;
  /** Phosphor weight */
  weight?: 'thin' | 'light' | 'regular' | 'bold' | 'duotone';
}

export interface ChartPoint {
  label: string;
  value: number;
  highlight?: boolean;
  markerLabel?: string;
}

export interface LineChartElementSpec extends BaseElementSpec {
  type: 'lineChart';
  data: ChartPoint[];
  width?: number;
  height?: number;
  /** 'auto' colors green if net positive, red if net negative; 'split' colors segments */
  sentiment?: 'positive' | 'negative' | 'neutral' | 'auto';
  showArea?: boolean;
  showGrid?: boolean;
  showXLabels?: boolean;
  showYLabels?: boolean;
  showMarkers?: boolean;
  showEndpointPulse?: boolean;
  /** Optional headline / value callout revealed at the end of drawing */
  valuePrefix?: string;
  valueSuffix?: string;
  showEndValue?: boolean;
  title?: string;
  smooth?: boolean;
  /** Seconds to draw axes + line */
  drawDuration?: number;
  animateAt?: Trigger;
  endAt?: Trigger;
}

export interface BarChartElementSpec extends BaseElementSpec {
  type: 'barChart';
  data: Array<{
    label: string;
    value: number;
    color?: ColorTokenOrHex;
    highlight?: boolean;
  }>;
  width?: number;
  height?: number;
  title?: string;
  sentimentMode?: 'auto' | 'uniform';
  showValues?: boolean;
  showLabels?: boolean;
  showYLabels?: boolean;
  showGrid?: boolean;
  maxBarWidth?: number;
  barRadius?: number;
  valuePrefix?: string;
  valueSuffix?: string;
  drawDuration?: number;
  stagger?: number;
  animateAt?: Trigger;
  endAt?: Trigger;
}

export interface CounterElementSpec extends BaseElementSpec {
  type: 'counter';
  from?: number;
  to: number;
  decimals?: number;
  noCommas?: boolean;
  prefix?: string;
  suffix?: string;
  label?: string;
  size?: number;
  color?: ColorTokenOrHex;
  /** Optional ring or bar gauge around/below the counter */
  gauge?: 'none' | 'ring' | 'bar';
  gaugeMax?: number;
  countDuration?: number;
  animateAt?: Trigger;
  endAt?: Trigger;
}

export interface ArrowElementSpec extends BaseElementSpec {
  type: 'arrow';
  /** Start [x%, y%] in frame coordinates */
  from: [number, number];
  /** End [x%, y%] in frame coordinates */
  to: [number, number];
  color?: ColorTokenOrHex;
  strokeWidth?: number;
  /** Curve amount (-1 to 1, 0 = straight) */
  curve?: number;
  dashed?: boolean;
  head?: 'arrow' | 'dot' | 'none';
  drawDuration?: number;
  animateAt?: Trigger;
}

export interface DiagramNodeSpec {
  id: string;
  label?: string;
  icon?: string;
  library?: 'lucide' | 'phosphor';
  color?: ColorTokenOrHex;
  /** Optional manual [x, y] relative to diagram box (0-100%) */
  x?: number;
  y?: number;
}

export interface DiagramEdgeSpec {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  curve?: number;
}

export interface DiagramElementSpec extends BaseElementSpec {
  type: 'diagram';
  layout: 'flow-horizontal' | 'flow-vertical' | 'hub' | 'cycle' | 'custom';
  nodes: DiagramNodeSpec[];
  edges: DiagramEdgeSpec[];
  width?: number;
  height?: number;
  nodeSize?: number;
  nodeLabelSize?: number;
  color?: ColorTokenOrHex;
  stagger?: number;
  animateAt?: Trigger;
  endAt?: Trigger;
  nodeTriggers?: Trigger[];
}

export type GeometryShape =
  | 'circle'
  | 'ring'
  | 'concentric'
  | 'orbit'
  | 'polygon'
  | 'dot-grid'
  | 'line-divider'
  | 'morph-shape'
  | 'cross'
  | 'flywheel'
  | 'clock'
  | 'speech-bubble'
  | 'path-dot';

export interface GeometryElementSpec extends BaseElementSpec {
  type: 'geometry';
  shape: GeometryShape;
  size?: number;
  color?: ColorTokenOrHex;
  secondaryColor?: ColorTokenOrHex;
  fill?: boolean;
  strokeWidth?: number;
  /** Number of rings, sides, or grid columns */
  count?: number;
  /** Progress 0-1 for arcs or morphing */
  arcAngle?: number;
  morphTo?: 'circle' | 'square' | 'triangle' | 'hexagon';
  morphAt?: Trigger;
}

export interface TextElementSpec extends BaseElementSpec {
  type: 'text';
  text: string;
  role?: 'display' | 'headline' | 'title' | 'subtitle' | 'body' | 'label';
  size?: number;
  weight?: number;
  color?: ColorTokenOrHex;
  align?: 'left' | 'center' | 'right';
  maxWidth?: number; // % of frame width
  reveal?: 'none' | 'fade' | 'rise' | 'wordReveal';
  syncToVoice?: boolean;
  highlightWords?: string[];
  highlightColor?: ColorTokenOrHex;
  underline?:
    | boolean
    | {
        color?: ColorTokenOrHex;
        at?: Trigger;
        duration?: number;
        thickness?: number;
        targetWords?: string[];
      };
  strikethrough?: {
    at?: Trigger;
    duration?: number;
    color?: ColorTokenOrHex;
  };
}

export interface GroupElementSpec extends BaseElementSpec {
  type: 'group';
  children: MotionElementSpec[];
}

export type MotionElementSpec =
  | IconElementSpec
  | LineChartElementSpec
  | BarChartElementSpec
  | CounterElementSpec
  | ArrowElementSpec
  | DiagramElementSpec
  | GeometryElementSpec
  | TextElementSpec
  | GroupElementSpec;

export type CameraMoveType =
  | 'static'
  | 'pushIn'
  | 'pullOut'
  | 'panLeft'
  | 'panRight'
  | 'panUp'
  | 'panDown'
  | 'drift';

export interface CameraKeyframe {
  at: Trigger | number;
  zoom?: number;
  /** Target focus X in % (50 = center) */
  focusX?: number;
  /** Target focus Y in % (50 = center) */
  focusY?: number;
  easing?: EasingSpec;
}

export interface CameraSpec {
  type: CameraMoveType;
  amount?: number; // e.g., 0.04 = 4% zoom/pan
  focusX?: number;
  focusY?: number;
  keyframes?: CameraKeyframe[];
}

export type TransitionType =
  | 'none'
  | 'cut'
  | 'fade'
  | 'slideLeft'
  | 'slideRight'
  | 'slideUp'
  | 'slideDown'
  | 'wipe'
  | 'zoomIn'
  | 'zoomOut'
  | 'morph';

export interface TransitionSpec {
  type: TransitionType;
  duration?: number; // seconds
}

export interface BackgroundSpec {
  type: 'solid' | 'radial' | 'grid' | 'dots';
  color?: ColorTokenOrHex;
  accentColor?: ColorTokenOrHex;
  vignette?: number; // 0-1
  gridOpacity?: number;
}

export interface ShotSpec {
  id: string;
  at?: Trigger;
  inverted?: boolean;
  background?: BackgroundSpec;
  camera?: CameraSpec;
  transitionIn?: TransitionSpec;
  elements: MotionElementSpec[];
}

export interface MotionSceneSpec {
  id: string;
  /** Start trigger on master timeline (optional if chained) */
  at?: Trigger;
  startFrame?: number;
  durationInFrames?: number;
  inverted?: boolean;
  background?: BackgroundSpec;
  camera?: CameraSpec;
  transitionIn?: TransitionSpec;
  /** Scene-level elements (persist across shots if shots exist) */
  elements?: MotionElementSpec[];
  /** Optional sub-beats within the scene */
  shots?: ShotSpec[];
}

export interface MotionVideoSpec {
  design?: Partial<VisualDesignConfig>;
  preset?: DesignPresetName;
  scenes: MotionSceneSpec[];
}
