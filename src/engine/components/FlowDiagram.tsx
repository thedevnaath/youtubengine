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
        {spec.layout === 'cycle' && spec.edges.length > 0 && frame > startFrame + nodeDurFrames && (() => {
          const cycleEdges = spec.edges
            .map((edge) => ({ edge, a: nodeMap.get(edge.from), b: nodeMap.get(edge.to) }))
            .filter((item): item is { edge: typeof spec.edges[number]; a: (typeof positionedNodes)[number]; b: (typeof positionedNodes)[number] } => Boolean(item.a && item.b));
          if (cycleEdges.length === 0) return null;
          const totalCycleSec = Math.max(4, cycleEdges.length * 1.6);
          const rawProgress = (((frame - startFrame - nodeDurFrames) / fps) / totalCycleSec) % 1;
          const scaled = rawProgress * cycleEdges.length;
          const eIdx = Math.min(cycleEdges.length - 1, Math.floor(scaled));
          const u = scaled - eIdx;
          const { edge, a, b } = cycleEdges[eIdx];
          const dx = b.cx - a.cx;
          const dy = b.cy - a.cy;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const trim = Math.min(dist * 0.36, Math.max(nodeSize * 0.64, Math.round(nodeSize * 0.52 * 1.55 * 0.5 + 18)));
          const sx = a.cx + (dx / dist) * trim;
          const sy = a.cy + (dy / dist) * trim;
          const ex = b.cx - (dx / dist) * trim;
          const ey = b.cy - (dy / dist) * trim;
          const curve = edge.curve ?? 0.2;
          const mx = (sx + ex) / 2 - (dy / dist) * (dist * 0.25 * curve);
          const my = (sy + ey) / 2 + (dx / dist) * (dist * 0.25 * curve);
          const iu = 1 - u;
          const dotX = iu * iu * sx + 2 * iu * u * mx + u * u * ex;
          const dotY = iu * iu * sy + 2 * iu * u * my + u * u * ey;
          return (
            <circle
              cx={dotX}
              cy={dotY}
              r={6}
              fill={theme.primaryIconColor}
              opacity={clamp01((frame - startFrame - nodeDurFrames) / (0.6 * fps)) * 0.9}
            />
          );
        })()}
      </svg>

      {/* Nodes layer */}
      {positionedNodes.map((node) => {
        const nodeStart = nodeStartFrames[node.index] ?? startFrame;
        const t = Easing.out(Easing.back(1.3))(
          clamp01((frame - nodeStart) / nodeDurFrames)
        );
        if (t <= 0.01) return null;

        const col = resolveColor(node.color, theme, defaultColor);
        const relX = node.cx - width / 2;
        const relY = node.cy - height / 2;
        const isRadialLayout = spec.layout === 'cycle' || (spec.layout === 'hub' && node.index > 0);
        const labelAbove =
          isRadialLayout &&
          Math.abs(relX) < nodeSize * 0.8 &&
          relY < -20;
        const labelSide: 'left' | 'right' | null =
          spec.layout === 'cycle' && Math.abs(relY) < nodeSize * 0.7 && Math.abs(relX) > 40
            ? relX < 0
              ? 'left'
              : 'right'
            : null;

        const labelStyle: React.CSSProperties =
          labelSide === 'left'
            ? {
                position: 'absolute',
                right: '100%',
                top: '50%',
                transform: 'translateY(-50%)',
                marginRight: 14,
              }
            : labelSide === 'right'
            ? {
                position: 'absolute',
                left: '100%',
                top: '50%',
                transform: 'translateY(-50%)',
                marginLeft: 14,
              }
            : labelAbove
            ? {
                position: 'absolute',
                bottom: '100%',
                left: '50%',
                transform: 'translateX(-50%)',
                marginBottom: 10,
              }
            : {
                position: 'absolute',
                top: '100%',
                left: '50%',
                transform: 'translateX(-50%)',
                marginTop: 10,
              };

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
              alignItems: 'center',
              justifyContent: 'center',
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
                  ...labelStyle,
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
