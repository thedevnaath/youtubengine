import React from 'react';
import {
  AbsoluteFill,
  Audio,
  continueRender,
  delayRender,
  Easing,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {
  MotionElementSpec,
  MotionSceneSpec,
  MotionVideoSpec,
  ShotSpec,
  WordTimestamp,
} from './types';
import {
  createDesignConfig,
  DesignThemeProvider,
  invertDesignConfig,
  useDesignTheme,
} from './theme';
import { clamp01, computeElementMotion } from './motion';
import { resolveTriggerToMasterFrame, type TimelineContextValue } from './timeline';
import { CameraSystem } from './CameraSystem';
import { BackgroundLayer, getTransitionFrames, TransitionWrapper } from './TransitionLayer';
import { ElementWrapper } from './components/ElementWrapper';
import { AnimatedIcon } from './components/AnimatedIcon';
import { AnimatedLineChart } from './components/AnimatedLineChart';
import { AnimatedBarChart } from './components/AnimatedBarChart';
import { AnimatedCounter } from './components/AnimatedCounter';
import { ConnectingArrow } from './components/ConnectingArrow';
import { FlowDiagram } from './components/FlowDiagram';
import { GeometricComposition } from './components/GeometricComposition';
import { MinimalText } from './components/MinimalText';

const ElementRenderer: React.FC<{
  spec: MotionElementSpec;
  frame: number;
  timeline: TimelineContextValue;
}> = ({ spec, frame, timeline }) => {
  const theme = useDesignTheme();

  if (spec.type === 'arrow') {
    return <ConnectingArrow spec={spec} frame={frame} timeline={timeline} />;
  }

  const motion = computeElementMotion({
    frame,
    timeline,
    theme,
    baseX: spec.x ?? 50,
    baseY: spec.y ?? 50,
    baseScale: spec.scale ?? 1,
    baseRotation: spec.rotation ?? 0,
    baseOpacity: spec.opacity ?? 1,
    role: spec.motionRole,
    enter: spec.enter,
    exit: spec.exit,
    idle: spec.idle,
    emphasis: spec.emphasis,
    keyframes: spec.keyframes,
  });

  if (!motion.visible) return null;

  let content: React.ReactNode = null;
  switch (spec.type) {
    case 'icon':
      content = <AnimatedIcon spec={spec} drawProgress={motion.drawProgress} />;
      break;
    case 'lineChart':
      content = <AnimatedLineChart spec={spec} frame={frame} timeline={timeline} />;
      break;
    case 'barChart':
      content = <AnimatedBarChart spec={spec} frame={frame} timeline={timeline} />;
      break;
    case 'counter':
      content = <AnimatedCounter spec={spec} frame={frame} timeline={timeline} />;
      break;
    case 'diagram':
      content = <FlowDiagram spec={spec} frame={frame} timeline={timeline} />;
      break;
    case 'geometry':
      content = (
        <GeometricComposition
          spec={spec}
          frame={frame}
          timeline={timeline}
          drawProgress={motion.drawProgress}
        />
      );
      break;
    case 'text':
      content = <MinimalText spec={spec} frame={frame} timeline={timeline} />;
      break;
    case 'group':
      return (
        <ElementWrapper
          spec={spec}
          motion={motion}
          style={{ width: 1920, height: 1080, left: 0, top: 0 }}
        >
          {spec.children.map((child) => (
            <ElementRenderer
              key={child.id}
              spec={child}
              frame={frame}
              timeline={timeline}
            />
          ))}
        </ElementWrapper>
      );
  }

  return (
    <ElementWrapper spec={spec} motion={motion}>
      {content}
    </ElementWrapper>
  );
};

interface ResolvedShot {
  shot: ShotSpec;
  startFrame: number;
  endFrame: number;
}

function resolveShots(
  shots: ShotSpec[],
  sceneStartSec: number,
  sceneEndSec: number,
  fps: number,
  timestamps: WordTimestamp[]
): ResolvedShot[] {
  if (shots.length === 0) return [];

  const sceneDurFrames = Math.max(1, Math.round((sceneEndSec - sceneStartSec) * fps));
  const baseCtx: TimelineContextValue = {
    fps,
    timestamps,
    sceneStartSec,
    sceneEndSec,
    shotStartSec: sceneStartSec,
    shotEndSec: sceneEndSec,
  };

  const starts = shots.map((shot, idx) => {
    if (idx === 0 && !shot.at) return 0;
    if (!shot.at) {
      return Math.round((idx / shots.length) * sceneDurFrames);
    }
    const masterF = resolveTriggerToMasterFrame(shot.at, baseCtx);
    return Math.max(0, Math.min(sceneDurFrames - 2, masterF - Math.round(sceneStartSec * fps)));
  });

  // Ensure monotonic order
  for (let i = 1; i < starts.length; i++) {
    if (starts[i] <= starts[i - 1]) {
      starts[i] = Math.min(sceneDurFrames - 1, starts[i - 1] + 2);
    }
  }

  return shots.map((shot, idx) => ({
    shot,
    startFrame: starts[idx],
    endFrame: idx < shots.length - 1 ? starts[idx + 1] : sceneDurFrames,
  }));
}

export interface MotionSceneViewProps {
  scene: MotionSceneSpec;
  sceneStartFrame: number;
  durationInFrames: number;
  baseDurationInFrames?: number;
  exitTransitionFrames?: number;
  timestamps: WordTimestamp[];
}

export const MotionSceneView: React.FC<MotionSceneViewProps> = ({
  scene,
  sceneStartFrame,
  durationInFrames,
  baseDurationInFrames,
  exitTransitionFrames = 0,
  timestamps,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const baseTheme = useDesignTheme();
  const theme = scene.inverted ? invertDesignConfig(baseTheme) : baseTheme;

  const baseDur = Math.max(1, baseDurationInFrames ?? durationInFrames);
  const sceneStartSec = sceneStartFrame / fps;
  const sceneEndSec = (sceneStartFrame + baseDur) / fps;

  const sceneTimeline: TimelineContextValue = {
    fps,
    timestamps,
    sceneStartSec,
    sceneEndSec,
    shotStartSec: sceneStartSec,
    shotEndSec: sceneEndSec,
  };

  const sceneElements = [...(scene.elements ?? [])].sort(
    (a, b) => (a.z ?? 10) - (b.z ?? 10)
  );
  const belowShot = sceneElements.filter((el) => (el.z ?? 10) < 0);
  const aboveShot = sceneElements.filter((el) => (el.z ?? 10) >= 0);

  const resolvedShots = resolveShots(
    scene.shots ?? [],
    sceneStartSec,
    sceneEndSec,
    fps,
    timestamps
  );

  const sceneExitOpacity =
    exitTransitionFrames > 0 && frame >= baseDur
      ? 1 -
        Easing.inOut(Easing.cubic)(
          clamp01((frame - baseDur) / exitTransitionFrames)
        )
      : 1;

  const sceneEnterDur = getTransitionFrames(
    scene.transitionIn,
    fps,
    theme.defaultAnimationSpeed,
    'fade'
  );
  const sceneBgEnterOpacity =
    sceneEnterDur > 0
      ? Easing.inOut(Easing.cubic)(clamp01(frame / sceneEnterDur))
      : 1;

  return (
    <DesignThemeProvider config={theme}>
      <AbsoluteFill style={{ opacity: sceneExitOpacity }}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: sceneBgEnterOpacity,
          }}
        >
          <BackgroundLayer background={scene.background} />
        </div>
        <TransitionWrapper transition={scene.transitionIn} frame={frame} fps={fps}>
          <CameraSystem
            camera={scene.camera}
            frame={frame}
            durationInFrames={baseDur}
            timeline={sceneTimeline}
          >
            {/* Scene-level background elements (z < 0) */}
            {belowShot.map((el) => (
              <ElementRenderer
                key={el.id}
                spec={el}
                frame={frame}
                timeline={sceneTimeline}
              />
            ))}

            {/* Shots */}
            {resolvedShots.map(({ shot, startFrame, endFrame }, shotIdx) => {
              const nextShot =
                shotIdx < resolvedShots.length - 1
                  ? resolvedShots[shotIdx + 1].shot
                  : null;
              const nextShotOverlap = nextShot
                ? getTransitionFrames(
                    nextShot.transitionIn,
                    fps,
                    theme.defaultAnimationSpeed,
                    'cut'
                  )
                : 0;
              const renderEndFrame =
                shotIdx === resolvedShots.length - 1
                  ? endFrame + exitTransitionFrames
                  : endFrame + nextShotOverlap;

              if (frame < startFrame || frame >= renderEndFrame) return null;

              const shotLocalFrame = frame - startFrame;
              const shotDur = Math.max(1, endFrame - startFrame);
              const shotExitOpacity =
                nextShotOverlap > 0 && frame >= endFrame
                  ? 1 -
                    Easing.inOut(Easing.cubic)(
                      clamp01((frame - endFrame) / nextShotOverlap)
                    )
                  : 1;

              const shotTimeline: TimelineContextValue = {
                fps,
                timestamps,
                sceneStartSec,
                sceneEndSec,
                shotStartSec: sceneStartSec + startFrame / fps,
                shotEndSec: sceneStartSec + endFrame / fps,
              };
              const shotElements = [...shot.elements].sort(
                (a, b) => (a.z ?? 10) - (b.z ?? 10)
              );
              const shotTheme = shot.inverted ? invertDesignConfig(theme) : theme;
              const shotEnterDur = getTransitionFrames(
                shot.transitionIn,
                fps,
                theme.defaultAnimationSpeed,
                'cut'
              );
              const shotBgEnterOpacity =
                shotEnterDur > 0
                  ? Easing.inOut(Easing.cubic)(clamp01(shotLocalFrame / shotEnterDur))
                  : 1;

              return (
                <DesignThemeProvider key={shot.id} config={shotTheme}>
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      opacity: shotExitOpacity,
                    }}
                  >
                    {shot.inverted && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          opacity: shotBgEnterOpacity,
                        }}
                      >
                        <BackgroundLayer background={shot.background ?? { type: 'solid' }} />
                      </div>
                    )}
                    <TransitionWrapper
                      transition={shot.transitionIn ?? { type: 'cut' }}
                      frame={shotLocalFrame}
                      fps={fps}
                    >
                      <CameraSystem
                        camera={shot.camera}
                        frame={shotLocalFrame}
                        durationInFrames={shotDur}
                        timeline={shotTimeline}
                      >
                        {!shot.inverted && shot.background && (
                          <BackgroundLayer background={shot.background} />
                        )}
                        {shotElements.map((el) => (
                          <ElementRenderer
                            key={el.id}
                            spec={el}
                            frame={frame}
                            timeline={shotTimeline}
                          />
                        ))}
                      </CameraSystem>
                    </TransitionWrapper>
                  </div>
                </DesignThemeProvider>
              );
            })}

            {/* Scene-level foreground elements (z >= 0) */}
            {aboveShot.map((el) => (
              <ElementRenderer
                key={el.id}
                spec={el}
                frame={frame}
                timeline={sceneTimeline}
              />
            ))}
          </CameraSystem>
        </TransitionWrapper>
      </AbsoluteFill>
    </DesignThemeProvider>
  );
};

export interface MotionVideoProps extends Record<string, unknown> {
  spec: MotionVideoSpec;
  timestamps: WordTimestamp[];
  audioSrc?: string;
}

/**
 * Top-level deterministic Motion Graphics Video renderer.
 */
export const MotionVideoRenderer: React.FC<MotionVideoProps> = ({
  spec,
  timestamps,
  audioSrc,
}) => {
  const { fps, durationInFrames } = useVideoConfig();
  const resolvedTheme = createDesignConfig(spec.design, spec.preset);

  const [fontHandle] = React.useState(() =>
    typeof window !== 'undefined' && typeof FontFace !== 'undefined'
      ? delayRender('Loading Dekko font')
      : null
  );

  React.useEffect(() => {
    if (fontHandle === null) return;
    let cancelled = false;
    const face = new FontFace(
      'Dekko',
      `url(${staticFile('fonts/Dekko-Regular.ttf')})`,
      { weight: '400', style: 'normal' }
    );
    face
      .load()
      .then((loaded) => {
        if (!cancelled) {
          document.fonts.add(loaded);
          continueRender(fontHandle);
        }
      })
      .catch(() => {
        if (!cancelled) {
          continueRender(fontHandle);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fontHandle]);

  // Resolve scene start & duration sequentially if not explicitly provided
  const resolvedScenes = spec.scenes.map((scene, idx) => {
    let startFrame = scene.startFrame;
    if (startFrame === undefined && scene.at) {
      startFrame = resolveTriggerToMasterFrame(scene.at, {
        fps,
        timestamps,
        sceneStartSec: 0,
        sceneEndSec: durationInFrames / fps,
        shotStartSec: 0,
        shotEndSec: durationInFrames / fps,
      });
    }
    if (startFrame === undefined) {
      startFrame = Math.round((idx / Math.max(1, spec.scenes.length)) * durationInFrames);
    }
    return { scene, startFrame };
  });

  return (
    <DesignThemeProvider config={spec.design} preset={spec.preset}>
      <AbsoluteFill style={{ backgroundColor: resolvedTheme.backgroundColor }}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: resolvedTheme.backgroundColor,
          }}
        />
        {audioSrc && <Audio src={audioSrc} />}
        {resolvedScenes.map(({ scene, startFrame }, idx) => {
          const nextScene =
            idx < resolvedScenes.length - 1 ? resolvedScenes[idx + 1] : null;
          const nextStart = nextScene ? nextScene.startFrame : durationInFrames;
          const baseDur =
            scene.durationInFrames ?? Math.max(1, nextStart - startFrame);
          const overlapFrames = nextScene
            ? getTransitionFrames(
                nextScene.scene.transitionIn,
                fps,
                resolvedTheme.defaultAnimationSpeed,
                'fade'
              )
            : 0;
          const seqDur = Math.max(
            baseDur,
            Math.min(durationInFrames - startFrame, baseDur + overlapFrames)
          );
          const exitFrames = Math.max(0, seqDur - baseDur);

          return (
            <Sequence
              key={scene.id}
              from={startFrame}
              durationInFrames={seqDur}
            >
              <MotionSceneView
                scene={scene}
                sceneStartFrame={startFrame}
                durationInFrames={seqDur}
                baseDurationInFrames={baseDur}
                exitTransitionFrames={exitFrames}
                timestamps={timestamps}
              />
            </Sequence>
          );
        })}
      </AbsoluteFill>
    </DesignThemeProvider>
  );
};
