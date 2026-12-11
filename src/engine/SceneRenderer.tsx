import React from 'react';
import { AbsoluteFill, Audio, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import type {
  MotionElementSpec,
  MotionSceneSpec,
  MotionVideoSpec,
  ShotSpec,
  WordTimestamp,
} from './types';
import { DesignThemeProvider, useDesignTheme } from './theme';
import { computeElementMotion } from './motion';
import { resolveTriggerToMasterFrame, type TimelineContextValue } from './timeline';
import { CameraSystem } from './CameraSystem';
import { BackgroundLayer, TransitionWrapper } from './TransitionLayer';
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
  timestamps: WordTimestamp[];
}

export const MotionSceneView: React.FC<MotionSceneViewProps> = ({
  scene,
  sceneStartFrame,
  durationInFrames,
  timestamps,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const sceneStartSec = sceneStartFrame / fps;
  const sceneEndSec = (sceneStartFrame + durationInFrames) / fps;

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

  return (
    <AbsoluteFill>
      <TransitionWrapper transition={scene.transitionIn} frame={frame} fps={fps}>
        <CameraSystem
          camera={scene.camera}
          frame={frame}
          durationInFrames={durationInFrames}
          timeline={sceneTimeline}
        >
          <BackgroundLayer background={scene.background} />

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
          {resolvedShots.map(({ shot, startFrame, endFrame }) => {
            if (frame < startFrame || frame >= endFrame) return null;
            const shotLocalFrame = frame - startFrame;
            const shotDur = Math.max(1, endFrame - startFrame);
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

            return (
              <TransitionWrapper
                key={shot.id}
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
                  {shot.background && <BackgroundLayer background={shot.background} />}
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
      <AbsoluteFill>
        {audioSrc && <Audio src={audioSrc} />}
        {resolvedScenes.map(({ scene, startFrame }, idx) => {
          const nextStart =
            idx < resolvedScenes.length - 1
              ? resolvedScenes[idx + 1].startFrame
              : durationInFrames;
          const dur =
            scene.durationInFrames ?? Math.max(1, nextStart - startFrame);

          return (
            <Sequence
              key={scene.id}
              from={startFrame}
              durationInFrames={dur}
            >
              <MotionSceneView
                scene={scene}
                sceneStartFrame={startFrame}
                durationInFrames={dur}
                timestamps={timestamps}
              />
            </Sequence>
          );
        })}
      </AbsoluteFill>
    </DesignThemeProvider>
  );
};
