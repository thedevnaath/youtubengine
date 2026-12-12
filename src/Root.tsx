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
// Total duration: 102.41s voiceover + 1.09s tail = 3105 frames (103.50s) @ 30fps
const MEASURED_SCENES: SceneItem[] = [
  {
    id: 'scene-1',
    type: 'one-habit',
    startFrame: 0,
    durationInFrames: 308, // 0.00s -> 10.27s
    title: 'One Habit Away',
  },
  {
    id: 'scene-2',
    type: 'motivation-trap',
    startFrame: 308,
    durationInFrames: 306, // 10.27s -> 20.45s
    title: 'Motivation Trap & Keystone Habit',
  },
  {
    id: 'scene-3',
    type: 'kinetic-title',
    startFrame: 614,
    durationInFrames: 243, // 20.45s -> 28.58s
    title: 'Daily Non-Negotiable Output',
  },
  {
    id: 'scene-4',
    type: 'output-showcase',
    startFrame: 857,
    durationInFrames: 457, // 28.58s -> 43.82s
    title: 'Output Examples & Small Is Fine',
  },
  {
    id: 'scene-5',
    type: 'four-pillars',
    startFrame: 1314,
    durationInFrames: 826, // 43.82s -> 71.32s
    title: 'Why This Habit Changes Everything',
  },
  {
    id: 'scene-6',
    type: 'consumption-trap',
    startFrame: 2140,
    durationInFrames: 511, // 71.32s -> 88.37s
    title: 'Infinite Consumption vs. One Rule',
  },
  {
    id: 'scene-7',
    type: 'one-year-volume',
    startFrame: 2651,
    durationInFrames: 282, // 88.37s -> 97.77s
    title: 'One-Year Cumulative Volume',
  },
  {
    id: 'scene-8',
    type: 'final-question',
    startFrame: 2933,
    durationInFrames: 172, // 97.77s -> 103.50s
    title: 'The Closing Question',
  },
];

const TOTAL_FRAMES = 3105; // 103.50s @ 30fps (102.41s voiceover + 1.09s tail)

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
