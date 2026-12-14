import React from 'react';
import { Composition, staticFile } from 'remotion';
import { getAudioDurationInSeconds } from '@remotion/media-utils';
import { MainExplainer } from './MainExplainer';
import { MAIN_MOTION_SPEC } from './motionSpec';
import { MotionVideoRenderer, type MotionVideoProps } from './engine';
import { ENGINE_SHOWCASE_SPEC } from './engine/showcaseSpec';
import { VideoConfig, SceneItem, WordTimestamp } from './types';
import rawTimestamps from './timestamps.json';

const FPS = 30;
const WIDTH = 1920;
const HEIGHT = 1080;

const TIMESTAMPS: WordTimestamp[] = rawTimestamps as WordTimestamp[];

// Exactly mapped to measured word timestamps in public/current/timestamps.json:
// Total duration: 461.58s audio (last word ends 461.28s) + tail = 13875 frames (462.50s) @ 30fps
const MEASURED_SCENES: SceneItem[] = [
  { id: 'scene-01', type: 'one-habit', startFrame: 0, durationInFrames: 1044, title: 'Seven Years of Pushing' },
  { id: 'scene-02', type: 'motivation-trap', startFrame: 1044, durationInFrames: 521, title: 'Lightning vs Flywheels' },
  { id: 'scene-03', type: 'output-showcase', startFrame: 1565, durationInFrames: 1899, title: 'The Massive Metal Wheel' },
  { id: 'scene-04', type: 'four-pillars', startFrame: 3464, durationInFrames: 1252, title: 'Virtuous Cycle' },
  { id: 'scene-05', type: 'consumption-trap', startFrame: 4716, durationInFrames: 1648, title: 'Five Half-Built Wheels' },
  { id: 'scene-06', type: 'one-year-volume', startFrame: 6364, durationInFrames: 1018, title: 'Small vs Massive Wheels' },
  { id: 'scene-07', type: 'kinetic-title', startFrame: 7382, durationInFrames: 1821, title: 'What Compounds' },
  { id: 'scene-08', type: 'bar-chart', startFrame: 9203, durationInFrames: 1038, title: 'Patience Over Years' },
  { id: 'scene-09', type: 'process-flow', startFrame: 10241, durationInFrames: 1167, title: 'Self-Sustaining Momentum' },
  { id: 'scene-10', type: 'one-habit', startFrame: 11408, durationInFrames: 964, title: 'Choose Your Wheel' },
  { id: 'scene-11', type: 'final-question', startFrame: 12372, durationInFrames: 1503, title: 'Push Until It Spins' },
];

const TOTAL_FRAMES = 13875; // 462.50s @ 30fps (461.58s voiceover + 0.92s tail)

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition<never, VideoConfig>
        id="MainExplainer"
        component={MainExplainer}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{
          fps: FPS,
          width: WIDTH,
          height: HEIGHT,
          durationInFrames: TOTAL_FRAMES,
          scenes: MEASURED_SCENES,
          timestamps: TIMESTAMPS,
          motionSpec: MAIN_MOTION_SPEC,
        }}
        calculateMetadata={async () => {
          let totalFrames = TOTAL_FRAMES;
          try {
            const audioSrc = staticFile('current/audio.mp3');
            const durationInSeconds = await getAudioDurationInSeconds(audioSrc);
            totalFrames = Math.max(totalFrames, Math.ceil(durationInSeconds * FPS));
          } catch {
            // Graceful fallback to measured duration
          }

          // Ensure the last scene extends to cover any trailing audio frames seamlessly
          const scenes = MEASURED_SCENES.map((scene, idx) => {
            if (idx === MEASURED_SCENES.length - 1) {
              return {
                ...scene,
                durationInFrames: Math.max(scene.durationInFrames, totalFrames - scene.startFrame),
              };
            }
            return scene;
          });

          const props: VideoConfig = {
            fps: FPS,
            width: WIDTH,
            height: HEIGHT,
            durationInFrames: totalFrames,
            scenes,
            timestamps: TIMESTAMPS,
            motionSpec: MAIN_MOTION_SPEC,
          };

          return {
            durationInFrames: totalFrames,
            props,
          };
        }}
      />
      <Composition<never, MotionVideoProps>
        id="EngineShowcase"
        component={MotionVideoRenderer}
        durationInFrames={300}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{
          spec: ENGINE_SHOWCASE_SPEC,
          timestamps: TIMESTAMPS,
        }}
      />
    </>
  );
};
