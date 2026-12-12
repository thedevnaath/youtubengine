import React, { useMemo } from 'react';
import { Easing } from 'remotion';
import type { DiagramElementSpec } from '../types';
import type { TimelineContextValue } from '../timeline';
import { resolveTriggerToSceneFrame } from '../timeline';
import { resolveColor, useDesignTheme } from '../theme';
import { clamp01 } from '../motion';
import { AnimatedIcon } from './AnimatedIcon';

export interface FlowDiagramProps {
  spec: DiagramElementSpec;
  frame: number;
  timeline: TimelineContextValue;
}

/**
 * Symbolic, minimalist SVG Diagrams & Flowcharts (no clunky PowerPoint boxes).
 * Layouts: flow-horizontal, flow-vertical, hub, cycle, custom.
 * Nodes appear with staggered timing and edges draw progressively between them.
 */
export const FlowDiagram: React.FC<FlowDiagramProps> = ({
  spec,
  frame,
  timeline,
}) => {
  const theme = useDesignTheme();
  const { fps } = timeline;

  const width = spec.width ?? 1100;
  const height = spec.height ?? 560;
  const nodeSize = spec.nodeSize ?? 84;
  const nodeLabelSize = spec.nodeLabelSize ?? 20;
  const defaultColor = resolveColor(spec.color, theme, theme.primaryIconColor);

  const startFrame = resolveTriggerToSceneFrame(
    spec.animateAt ?? spec.enter?.at,
    timeline,
    timeline.shotStartSec
  );
  const endFrame = spec.endAt
    ? resolveTriggerToSceneFrame(spec.endAt, timeline, timeline.shotEndSec)
    : undefined;
  const staggerFrames = Math.round(
    ((spec.stagger ?? 0.22) / Math.max(0.2, theme.defaultAnimationSpeed)) * fps
  );
  const nodeDurFrames = Math.max(
    8,
    Math.round((0.42 / Math.max(0.2, theme.defaultAnimationSpeed)) * fps)
  );
  const edgeDurFrames = Math.max(
    8,
    Math.round((0.45 / Math.max(0.2, theme.defaultAnimationSpeed)) * fps)
  );

  const positionedNodes = useMemo(() => {
    const n = spec.nodes.length;
    if (n === 0) return [];

    return spec.nodes.map((node, idx) => {
      let nx = width / 2;
      let ny = height / 2;

      if (spec.layout === 'custom' && node.x !== undefined && node.y !== undefined) {
        nx = (node.x / 100) * width;
        ny = (node.y / 100) * height;
      } else if (spec.layout === 'flow-horizontal') {
        const pad = nodeSize * 0.9;
        const usable = width - pad * 2;
        nx = n === 1 ? width / 2 : pad + (idx / (n - 1)) * usable;
        ny = height / 2;
      } else if (spec.layout === 'flow-vertical') {
        const pad = nodeSize * 0.9;
        const usable = height - pad * 2;
        nx = width / 2;
        ny = n === 1 ? height / 2 : pad + (idx / (n - 1)) * usable;
      } else if (spec.layout === 'hub') {
        if (idx === 0) {
          nx = width / 2;
          ny = height / 2;
        } else {
          const spokes = n - 1;
          const startAngle = spokes === 4 ? -Math.PI * 0.75 : -Math.PI / 2;
          const angle = ((idx - 1) / spokes) * Math.PI * 2 + startAngle;
          const rx = width * 0.34;
          const ry = height * 0.34;
          nx = width / 2 + Math.cos(angle) * rx;
          ny = height / 2 + Math.sin(angle) * ry;
        }
      } else if (spec.layout === 'cycle') {
        const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
        const rx = width * 0.34;
        const ry = height * 0.34;
        nx = width / 2 + Math.cos(angle) * rx;
        ny = height / 2 + Math.sin(angle) * ry;
      }

      return { ...node, cx: nx, cy: ny, index: idx };
    });
  }, [spec.nodes, spec.layout, width, height, nodeSize]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, (typeof positionedNodes)[number]>();
    positionedNodes.forEach((n) => m.set(n.id, n));
    return m;
  }, [positionedNodes]);

  const nodeStartFrames = spec.nodes.map((_, idx) => {
    if (spec.nodeTriggers && spec.nodeTriggers[idx] !== undefined) {
      return resolveTriggerToSceneFrame(
        spec.nodeTriggers[idx],
        timeline,
        timeline.shotStartSec
      );
    }
    if (endFrame !== undefined) {
      if (spec.nodes.length <= 1) return startFrame;
      const span = Math.max(1, endFrame - startFrame - nodeDurFrames);
      return Math.round(startFrame + (idx / (spec.nodes.length - 1)) * span);
    }
    return startFrame + idx * staggerFrames;
  });

  return (
    <div style={{ position: 'relative', width, height }}>
      {/* Edges SVG layer */}
      <svg
        width={width}
        height={height}
        style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
      >
        {spec.edges.map((edge, idx) => {
          const a = nodeMap.get(edge.from);
          const b = nodeMap.get(edge.to);
          if (!a || !b) return null;

          const fromStart = nodeStartFrames[a.index] ?? startFrame;
          const toStart = nodeStartFrames[b.index] ?? startFrame;
          const isClosingCycle = a.index > b.index;
          const rawEdgeStart = isClosingCycle
            ? Math.max(fromStart, toStart)
            : Math.max(fromStart, toStart - Math.round(edgeDurFrames * 0.4));
          const edgeStart = Math.max(startFrame, rawEdgeStart);

          const edgeT = Easing.out(Easing.cubic)(
            clamp01((frame - edgeStart) / edgeDurFrames)
          );
          if (edgeT <= 0.01) return null;

          const dx = b.cx - a.cx;
          const dy = b.cy - a.cy;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const trim = Math.min(dist * 0.36, Math.max(nodeSize * 0.64, Math.round(nodeSize * 0.52 * 1.55 * 0.5 + 18)));
          const sx = a.cx + (dx / dist) * trim;
          const sy = a.cy + (dy / dist) * trim;
          const ex = b.cx - (dx / dist) * trim;
          const ey = b.cy - (dy / dist) * trim;

          const curve = edge.curve ?? (spec.layout === 'cycle' ? 0.2 : 0);
          const mx = (sx + ex) / 2 - (dy / dist) * (dist * 0.25 * curve);
          const my = (sy + ey) / 2 + (dx / dist) * (dist * 0.25 * curve);

          const d =
            Math.abs(curve) < 0.01
              ? `M ${sx} ${sy} L ${ex} ${ey}`
              : `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`;

          const angle =
            Math.abs(curve) < 0.01
              ? Math.atan2(ey - sy, ex - sx)
              : Math.atan2(ey - my, ex - mx);

          return (
            <g key={idx}>
              <path
                d={d}
                fill="none"
                stroke={theme.mutedColor}
                strokeWidth={Math.max(2, theme.iconStrokeWidth)}
                strokeLinecap="round"
                strokeDasharray={edge.dashed ? '8 8' : '1'}
                pathLength={edge.dashed ? undefined : 1}
                strokeDashoffset={edge.dashed ? undefined : 1 - edgeT}
                opacity={edge.dashed ? edgeT * 0.8 : 0.85}
              />
              {edgeT >= 0.9 && (
                <g
                  transform={`translate(${ex}, ${ey}) rotate(${(angle * 180) / Math.PI}) scale(${0.6 + 0.4 * clamp01((edgeT - 0.9) / 0.1)})`}
                  opacity={clamp01((edgeT - 0.9) / 0.1)}
                >
                  <path
                    d="M -10 -6 L 0 0 L -10 6"
                    fill="none"
                    stroke={theme.mutedColor}
                    strokeWidth={Math.max(2, theme.iconStrokeWidth)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              )}
              {edge.label && edgeT > 0.6 && (
                <text
                  x={mx}
                  y={my - 10}
                  textAnchor="middle"
                  fill={theme.mutedColor}
                  fontSize={14}
                  fontFamily={theme.fontFamily.body}
                  opacity={clamp01((edgeT - 0.6) * 2.5)}
                >
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* Nodes layer */}
      {positionedNodes.map((node) => {
        const nodeStart = nodeStartFrames[node.index] ?? startFrame;
        const t = Easing.out(Easing.back(1.3))(
          clamp01((frame - nodeStart) / nodeDurFrames)
        );
        if (t <= 0.01) return null;

        const col = resolveColor(node.color, theme, defaultColor);
        const labelAbove =
          spec.layout === 'hub' &&
          node.index > 0 &&
          Math.abs(node.cx - width / 2) < nodeSize * 0.6 &&
          node.cy < height / 2 - 20;

        return (
          <div
            key={node.id}
            style={{
              position: 'absolute',
              left: node.cx,
              top: node.cy,
              transform: `translate(-50%, -50%) scale(${0.7 + 0.3 * t})`,
              opacity: clamp01(t * 1.4),
              display: 'flex',
              flexDirection: labelAbove ? 'column-reverse' : 'column',
              alignItems: 'center',
            }}
          >
            <AnimatedIcon
              spec={{
                id: `${spec.id}-node-${node.id}`,
                type: 'icon',
                name: node.icon ?? 'circle',
                library: node.library ?? 'lucide',
                size: Math.round(nodeSize * 0.52),
                color: col,
                halo: 'soft-circle',
                haloColor: col,
              }}
              drawProgress={t}
            />
            {node.label && (
              <div
                style={{
                  marginTop: labelAbove ? 0 : 10,
                  marginBottom: labelAbove ? 10 : 0,
                  fontFamily: theme.fontFamily.body,
                  fontSize: nodeLabelSize,
                  fontWeight: 600,
                  color: theme.textColor,
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                }}
              >
                {node.label}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
