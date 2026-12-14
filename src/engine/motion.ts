import { Easing, interpolate, spring } from 'remotion';
import type {
  EasingSpec,
  EmphasisSpec,
  EnterSpec,
  ExitSpec,
  IdleSpec,
  KeyframeSpec,
  MotionRole,
  VisualDesignConfig,
} from './types';
import type { TimelineContextValue } from './timeline';
import { resolveTriggerToSceneFrame } from './timeline';

const ROLE_SCALE: Record<
  MotionRole,
  { duration: number; travel: number; emphasis: number; idle: number }
> = {
  primary: { duration: 1, travel: 1, emphasis: 1, idle: 1 },
  secondary: { duration: 1, travel: 0.75, emphasis: 0.7, idle: 0.6 },
  tertiary: { duration: 0.85, travel: 0.45, emphasis: 0.45, idle: 0 },
};

/**
 * Convert an EasingSpec to a Remotion-compatible easing function `(t: number) => number`.
 */
export function getEasingFn(spec?: EasingSpec): (t: number) => number {
  if (!spec) return Easing.inOut(Easing.cubic); // smooth easeInOutCubic default
  if (typeof spec === 'object' && 'bezier' in spec) {
    const [x1, y1, x2, y2] = spec.bezier;
    return Easing.bezier(x1, y1, x2, y2);
  }
  switch (spec) {
    case 'linear':
      return Easing.inOut(Easing.cubic);
    case 'easeIn':
      return Easing.in(Easing.cubic);
    case 'easeOut':
      return Easing.out(Easing.cubic);
    case 'easeInOut':
      return Easing.inOut(Easing.cubic);
    case 'expoOut':
      return Easing.out(Easing.exp);
    case 'expoInOut':
      return Easing.inOut(Easing.exp);
    case 'backOut':
      return Easing.out(Easing.back(1.3));
    case 'circOut':
      return Easing.out(Easing.circle);
    case 'snappy':
      return Easing.bezier(0.25, 0.8, 0.35, 1);
    case 'smooth':
      return Easing.bezier(0.4, 0, 0.2, 1);
    case 'spring':
    default:
      return Easing.inOut(Easing.cubic);
  }
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Deterministic progress [0..1] from startFrame over durationFrames using an EasingSpec.
 */
export function useEasedProgress(
  frame: number,
  fps: number,
  startFrame: number,
  durationSec: number,
  easing?: EasingSpec,
  speedMultiplier = 1
): number {
  const effectiveDuration = Math.max(0.05, durationSec / Math.max(0.2, speedMultiplier));
  const durationFrames = Math.max(1, Math.round(effectiveDuration * fps));
  const localFrame = frame - startFrame;

  if (localFrame <= 0) return 0;

  if (easing === 'spring') {
    return spring({
      frame: localFrame,
      fps,
      config: { damping: 21, mass: 1.0, stiffness: 95 },
      durationInFrames: durationFrames,
    });
  }

  const raw = clamp01(localFrame / durationFrames);
  return getEasingFn(easing)(raw);
}

export interface ComputedMotionTransform {
  visible: boolean;
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  rotation: number;
  /** 0..1 progress for SVG stroke drawing when enter.type === 'draw' */
  drawProgress: number;
  /** 0..1 wipe reveal when enter.type === 'wipe' */
  wipeProgress: number;
  /** Glow intensity (0..1) from emphasis */
  glowIntensity: number;
  glowColor?: string;
}

export interface ComputeMotionParams {
  frame: number;
  timeline: TimelineContextValue;
  theme: VisualDesignConfig;
  baseX: number; // %
  baseY: number; // %
  baseScale?: number;
  baseRotation?: number;
  baseOpacity?: number;
  role?: MotionRole;
  enter?: EnterSpec;
  exit?: ExitSpec;
  idle?: IdleSpec;
  emphasis?: EmphasisSpec[];
  keyframes?: KeyframeSpec[];
}

/**
 * Pure deterministic function that computes an element's transform, opacity,
 * drawProgress, and emphasis state for a given frame.
 */
export function computeElementMotion(params: ComputeMotionParams): ComputedMotionTransform {
  const {
    frame,
    timeline,
    theme,
    baseScale = 1,
    baseRotation = 0,
    baseOpacity = 1,
    role = 'primary',
    enter,
    exit,
    idle,
    emphasis,
    keyframes,
  } = params;

  const { fps } = timeline;
  const roleFactor = ROLE_SCALE[role];
  const speed = theme.defaultAnimationSpeed;
  const intensity = theme.motionIntensity * roleFactor.travel;

  // 1. Enter timing
  const enterDelayFrames = Math.round((enter?.delay ?? 0) * fps);
  const enterStartFrame =
    resolveTriggerToSceneFrame(enter?.at, timeline, timeline.shotStartSec) +
    enterDelayFrames;

  if (frame < enterStartFrame && enter?.type !== 'none') {
    return {
      visible: false,
      opacity: 0,
      translateX: 0,
      translateY: 0,
      scale: baseScale,
      rotation: baseRotation,
      drawProgress: 0,
      wipeProgress: 0,
      glowIntensity: 0,
    };
  }

  const enterDurationSec =
    (enter?.duration ?? (enter?.type === 'draw' ? 1.4 : 0.9)) * roleFactor.duration / Math.max(0.2, speed);
  const enterDurationFrames = Math.max(1, Math.round(enterDurationSec * fps));
  const enterLocal = frame - enterStartFrame;
  const enterT =
    enter?.type === 'none'
      ? 1
      : enter?.easing === 'spring' || enter?.type === 'pop'
      ? spring({
          frame: Math.max(0, enterLocal),
          fps,
          config:
            enter?.type === 'pop'
              ? { damping: 19, mass: 0.9, stiffness: 110 }
              : { damping: 22, mass: 1.0, stiffness: 92 },
        })
      : getEasingFn(enter?.easing)(clamp01(enterLocal / enterDurationFrames));

  let opacity = baseOpacity;
  let translateX = 0;
  let translateY = 0;
  let scale = baseScale;
  let rotation = baseRotation;
  let drawProgress = 1;
  let wipeProgress = 1;

  const dist = (enter?.distance ?? 48) * intensity;

  switch (enter?.type ?? 'fade') {
    case 'none':
      break;
    case 'fade':
      opacity *= enterT;
      break;
    case 'scale':
    case 'pop':
      opacity *= clamp01(enterT * 1.4);
      scale *= interpolate(enterT, [0, 1], [0.72, 1]);
      break;
    case 'scaleDown':
      opacity *= clamp01(enterT * 1.4);
      scale *= interpolate(enterT, [0, 1], [1.25, 1]);
      break;
    case 'rise':
    case 'slideUp':
      opacity *= clamp01(enterT * 1.3);
      translateY += interpolate(enterT, [0, 1], [dist, 0]);
      break;
    case 'slideDown':
      opacity *= clamp01(enterT * 1.3);
      translateY += interpolate(enterT, [0, 1], [-dist, 0]);
      break;
    case 'slideLeft':
      opacity *= clamp01(enterT * 1.3);
      translateX += interpolate(enterT, [0, 1], [dist, 0]);
      break;
    case 'slideRight':
      opacity *= clamp01(enterT * 1.3);
      translateX += interpolate(enterT, [0, 1], [-dist, 0]);
      break;
    case 'rotateIn':
      opacity *= clamp01(enterT * 1.3);
      scale *= interpolate(enterT, [0, 1], [0.8, 1]);
      rotation += interpolate(enterT, [0, 1], [-18 * intensity, 0]);
      break;
    case 'draw':
      opacity *=
        0.02 + 0.98 * clamp01(enterLocal / Math.max(1, Math.round(fps * 0.12)));
      drawProgress = clamp01(enterT);
      break;
    case 'wipe':
      opacity *= 0.02 + 0.98 * clamp01(enterT);
      wipeProgress = clamp01(enterT);
      break;
  }

  // 2. Keyframes (additive/interpolated over element lifetime)
  if (keyframes && keyframes.length > 0) {
    const props: Array<'x' | 'y' | 'scale' | 'rotation' | 'opacity'> = [
      'x',
      'y',
      'scale',
      'rotation',
      'opacity',
    ];
    for (const prop of props) {
      const list = keyframes
        .filter((k) => k.property === prop)
        .map((k) => ({
          frame:
            typeof k.at === 'number'
              ? enterStartFrame + Math.round(k.at * fps)
              : resolveTriggerToSceneFrame(k.at, timeline),
          value: k.value,
          easing: k.easing,
        }))
        .sort((a, b) => a.frame - b.frame);

      if (list.length === 0) continue;

      let resolved = list[0].value;
      if (frame <= list[0].frame) {
        resolved = list[0].value;
      } else if (frame >= list[list.length - 1].frame) {
        resolved = list[list.length - 1].value;
      } else {
        for (let i = 0; i < list.length - 1; i++) {
          const a = list[i];
          const b = list[i + 1];
          if (frame >= a.frame && frame <= b.frame) {
            const span = Math.max(1, b.frame - a.frame);
            const t = getEasingFn(a.easing)(clamp01((frame - a.frame) / span));
            resolved = interpolate(t, [0, 1], [a.value, b.value]);
            break;
          }
        }
      }

      if (prop === 'x') translateX += (resolved - params.baseX) * 19.2; // % -> px @ 1920
      if (prop === 'y') translateY += (resolved - params.baseY) * 10.8; // % -> px @ 1080
      if (prop === 'scale') scale *= resolved;
      if (prop === 'rotation') rotation += resolved;
      if (prop === 'opacity') opacity *= clamp01(resolved);
    }
  }

  // 3. Idle animation (scaled by motionIntensity & role)
  const idleAmp = theme.motionIntensity * roleFactor.idle * (idle?.amplitude ?? 1);
  if (idle && idle.type !== 'none' && idleAmp > 0) {
    const spd = (idle.speed ?? 1) * 0.05;
    const t = enterLocal * spd;
    switch (idle.type) {
      case 'float':
        translateY += Math.sin(t) * 8 * idleAmp;
        break;
      case 'drift':
        translateX += Math.sin(t * 0.8) * 6 * idleAmp;
        translateY += Math.cos(t * 0.6) * 5 * idleAmp;
        break;
      case 'breathe':
        scale *= 1 + Math.sin(t * 1.2) * 0.03 * idleAmp;
        break;
      case 'pulse':
        scale *= 1 + Math.max(0, Math.sin(t * 2)) * 0.05 * idleAmp;
        break;
      case 'spin':
        rotation += (enterLocal / fps) * 36 * (idle.speed ?? 1);
        break;
    }
  }

  // 4. Emphasis cues
  let glowIntensity = 0;
  let glowColor: string | undefined;
  if (emphasis && emphasis.length > 0) {
    for (const emp of emphasis) {
      const empStart = resolveTriggerToSceneFrame(emp.at, timeline);
      const empDur = Math.max(1, Math.round((emp.duration ?? 0.5) * fps));
      if (frame >= empStart && frame <= empStart + empDur) {
        const p = clamp01((frame - empStart) / empDur);
        const bell = Math.sin(p * Math.PI); // 0 -> 1 -> 0
        const empAmp = (emp.intensity ?? 1) * theme.motionIntensity * roleFactor.emphasis;
        switch (emp.type) {
          case 'pop':
          case 'pulse':
            scale *= 1 + bell * 0.14 * empAmp;
            break;
          case 'shake':
            translateX += Math.sin(p * Math.PI * 6) * 10 * bell * empAmp;
            break;
          case 'glow':
          case 'highlight':
            glowIntensity = Math.max(glowIntensity, bell * empAmp);
            glowColor = emp.color;
            break;
        }
      }
    }
  }

  // 5. Exit animation
  if (exit && exit.type !== 'none') {
    const exitDurSec = (exit.duration ?? 0.7) / Math.max(0.2, speed);
    const exitDurFrames = Math.max(1, Math.round(exitDurSec * fps));
    const exitEndFrame = resolveTriggerToSceneFrame(exit.at, timeline, timeline.shotEndSec);
    const exitStartFrame = exitEndFrame - exitDurFrames;

    if (frame >= exitEndFrame) {
      return {
        visible: false,
        opacity: 0,
        translateX,
        translateY,
        scale,
        rotation,
        drawProgress,
        wipeProgress,
        glowIntensity,
        glowColor,
      };
    }

    if (frame > exitStartFrame) {
      const exitRawT = getEasingFn(exit.easing)(
        clamp01((frame - exitStartFrame) / exitDurFrames)
      );
      const exitT = clamp01(exitRawT);
      const exitDist = (exit.distance ?? 48) * intensity;

      switch (exit.type) {
        case 'fade':
          opacity *= 1 - exitT;
          break;
        case 'scale':
        case 'collapse':
          opacity *= 1 - exitT;
          scale *= interpolate(exitRawT, [0, 1], [1, 0.65]);
          break;
        case 'slideUp':
          opacity *= 1 - exitT;
          translateY -= exitRawT * exitDist;
          break;
        case 'slideDown':
          opacity *= 1 - exitT;
          translateY += exitRawT * exitDist;
          break;
        case 'slideLeft':
          opacity *= 1 - exitT;
          translateX -= exitRawT * exitDist;
          break;
        case 'slideRight':
          opacity *= 1 - exitT;
          translateX += exitRawT * exitDist;
          break;
        case 'converge': {
          const [toX, toY] = exit.to ?? [50, 50];
          const dx = (toX - params.baseX) * 19.2;
          const dy = (toY - params.baseY) * 10.8;
          translateX += dx * exitT;
          translateY += dy * exitT;
          scale *= interpolate(exitT, [0, 1], [1, 0.2], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          opacity *= 1 - exitT;
          break;
        }
      }
    }
  }

  return {
    visible: opacity > 0.001,
    opacity: clamp01(opacity),
    translateX,
    translateY,
    scale,
    rotation,
    drawProgress,
    wipeProgress,
    glowIntensity,
    glowColor,
  };
}
