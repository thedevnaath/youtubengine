import React from 'react';
import { interpolate } from 'remotion';
import type { CameraSpec } from './types';
import type { TimelineContextValue } from './timeline';
import { resolveTriggerToSceneFrame } from './timeline';
import { clamp01, getEasingFn } from './motion';
import { useDesignTheme } from './theme';

export interface CameraSystemProps {
  camera?: CameraSpec;
  frame: number;
  durationInFrames: number;
  timeline: TimelineContextValue;
  children: React.ReactNode;
}

/**
 * Smooth, deterministic camera rig supporting preset moves (pushIn, pullOut, pan, drift)
 * as well as keyframed focus/zoom targets to guide viewer attention or pull out into negative space.
 */
export const CameraSystem: React.FC<CameraSystemProps> = ({
  camera,
  frame,
  durationInFrames,
  timeline,
  children,
}) => {
  const theme = useDesignTheme();
  const intensity = theme.cameraIntensity;

  if (!camera || (camera.type === 'static' && !camera.keyframes?.length) || intensity <= 0) {
    return (
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        {children}
      </div>
    );
  }

  const progress = clamp01(frame / Math.max(1, durationInFrames));
  const amt = (camera.amount ?? 0.045) * intensity;

  let zoom = 1;
  let focusX = camera.focusX ?? 50;
  let focusY = camera.focusY ?? 50;
  let panX = 0;
  let panY = 0;

  switch (camera.type) {
    case 'pushIn':
      zoom = interpolate(progress, [0, 1], [1, 1 + amt * 2]);
      break;
    case 'pullOut':
      zoom = interpolate(progress, [0, 1], [1 + amt * 2, 1]);
      break;
    case 'panLeft':
      zoom = 1 + amt;
      panX = interpolate(progress, [0, 1], [amt * 600, -amt * 600]);
      break;
    case 'panRight':
      zoom = 1 + amt;
      panX = interpolate(progress, [0, 1], [-amt * 600, amt * 600]);
      break;
    case 'panUp':
      zoom = 1 + amt;
      panY = interpolate(progress, [0, 1], [amt * 400, -amt * 400]);
      break;
    case 'panDown':
      zoom = 1 + amt;
      panY = interpolate(progress, [0, 1], [-amt * 400, amt * 400]);
      break;
    case 'drift':
      zoom = 1 + amt * 0.5;
      panX = Math.sin((frame / 90) * Math.PI) * 14 * intensity;
      panY = Math.cos((frame / 110) * Math.PI) * 10 * intensity;
      break;
    case 'static':
    default:
      break;
  }

  // Keyframed camera targets override/augment zoom & focus
  if (camera.keyframes && camera.keyframes.length > 0) {
    const shotFrameOffset = Math.round(
      (timeline.shotStartSec - timeline.sceneStartSec) * timeline.fps
    );
    const kfs = camera.keyframes
      .map((kf) => ({
        frame:
          typeof kf.at === 'number'
            ? Math.round(kf.at * timeline.fps)
            : resolveTriggerToSceneFrame(kf.at, timeline) - shotFrameOffset,
        zoom: kf.zoom !== undefined ? 1 + (kf.zoom - 1) * intensity : zoom,
        focusX: kf.focusX ?? focusX,
        focusY: kf.focusY ?? focusY,
        easing: kf.easing,
      }))
      .sort((a, b) => a.frame - b.frame);

    if (frame <= kfs[0].frame) {
      zoom = kfs[0].zoom;
      focusX = kfs[0].focusX;
      focusY = kfs[0].focusY;
    } else if (frame >= kfs[kfs.length - 1].frame) {
      const last = kfs[kfs.length - 1];
      zoom = last.zoom;
      focusX = last.focusX;
      focusY = last.focusY;
    } else {
      for (let i = 0; i < kfs.length - 1; i++) {
        const a = kfs[i];
        const b = kfs[i + 1];
        if (frame >= a.frame && frame <= b.frame) {
          const t = getEasingFn(a.easing)(
            clamp01((frame - a.frame) / Math.max(1, b.frame - a.frame))
          );
          zoom = interpolate(t, [0, 1], [a.zoom, b.zoom]);
          focusX = interpolate(t, [0, 1], [a.focusX, b.focusX]);
          focusY = interpolate(t, [0, 1], [a.focusY, b.focusY]);
          break;
        }
      }
    }
  }

  zoom = Math.max(1.0, zoom);
  const offsetX = (50 - focusX) * 19.2 * (zoom - 1);
  const offsetY = (50 - focusY) * 10.8 * (zoom - 1);

  // Edge-coverage invariant: ensure scaled frame always covers full 1920x1080 viewport
  zoom = Math.max(
    1.0,
    zoom,
    1 + Math.abs(panX + offsetX) / 960,
    1 + Math.abs(panY + offsetY) / 540
  );

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        transform: `translate3d(${(panX + offsetX).toFixed(2)}px, ${(panY + offsetY).toFixed(2)}px, 0) scale(${zoom.toFixed(4)})`,
        transformOrigin: 'center center',
        willChange: 'transform',
      }}
    >
      {children}
    </div>
  );
};
