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
  const defaultColor = resolveColor(spec.color, theme, theme.primaryIconColor);

  const startFrame = resolveTriggerToSceneFrame(
    spec.animateAt ?? spec.enter?.at,
    timeline,
    timeline.shotStartSec
  );
  const localFrame = Math.max(0, frame - startFrame);
  const staggerFrames = Math.round(
    ((spec.stagger ?? 0.22) / Math.max(0.2, theme.defaultAnimationSpeed)) * fps
  );
  const nodeDurFrames = Math.max(8, Math.round(0.42 * fps));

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
          const angle = ((idx - 1) / spokes) * Math.PI * 2 - Math.PI / 2;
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

          const edgeStart =
            Math.max(a.index, b.index) * staggerFrames -
            Math.round(staggerFrames * 0.35);
          const edgeT = Easing.out(Easing.cubic)(
            clamp01((localFrame - Math.max(0, edgeStart)) / nodeDurFrames)
          );
          if (edgeT <= 0.01) return null;

          const dx = b.cx - a.cx;
          const dy = b.cy - a.cy;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const trim = nodeSize * 0.68;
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
              {edgeT > 0.7 && (
                <g
                  transform={`translate(${ex}, ${ey}) rotate(${(angle * 180) / Math.PI}) scale(${clamp01((edgeT - 0.7) / 0.3)})`}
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
        const nodeStart = node.index * staggerFrames;
        const t = Easing.out(Easing.back(1.3))(
          clamp01((localFrame - nodeStart) / nodeDurFrames)
        );
        if (t <= 0.01) return null;

        const col = resolveColor(node.color, theme, defaultColor);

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
              flexDirection: 'column',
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
                  marginTop: 10,
                  fontFamily: theme.fontFamily.body,
                  fontSize: 18,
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
