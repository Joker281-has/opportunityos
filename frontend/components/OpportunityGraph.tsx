"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { OpportunityGraph, GraphNode } from "../lib/api";

interface OpportunityGraphProps {
  graph: OpportunityGraph;
}

type Position = {
  x: number;
  y: number;
};

const NODE_BASE_RADIUS = 30;

const getNodeRadius = (node: GraphNode): number => {
  switch (node.type) {
    case "user":
      return NODE_BASE_RADIUS + 10;
    case "opportunity":
      return NODE_BASE_RADIUS + 4;
    default:
      return NODE_BASE_RADIUS - 10;
  }
};

const getNodeColor = (node: GraphNode): string => {
  switch (node.type) {
    case "user":
      return "#6366F1";
    case "opportunity":
      return "#0EA5E9";
    default:
      return "#22C55E";
  }
};

const getNodeStroke = (node: GraphNode): string => {
  switch (node.type) {
    case "user":
      return "#312E81";
    case "opportunity":
      return "#0F172A";
    default:
      return "#14532D";
  }
};

const formatTooltip = (node: GraphNode): string => {
  if (node.type === "opportunity") {
    const score = node.score !== undefined ? `${node.score.toFixed(1)} score` : "No score";
    const roe =
      node.returnOnEffort !== undefined ? `${node.returnOnEffort.toFixed(1)} return on effort` : "";
    return `${node.label}\n${score}${roe ? ` • ${roe}` : ""}`;
  }

  return node.label;
};

const computeLayout = (graph: OpportunityGraph) => {
  const width = 760;
  const height = 540;
  const center: Position = { x: width / 2, y: height / 2 };

  const skills = graph.nodes.filter((node) => node.type === "skill");
  const opportunities = graph.nodes.filter((node) => node.type === "opportunity");
  const user = graph.nodes.find((node) => node.type === "user");

  const positions = new Map<string, Position>();

  if (user) {
    positions.set(user.id, center);
  }

  const placeOnRing = (nodes: GraphNode[], radius: number, offset = 0) => {
    if (nodes.length === 0) {
      return;
    }

    const step = (Math.PI * 2) / nodes.length;
    nodes.forEach((node, index) => {
      const angle = step * index + offset;
      positions.set(node.id, {
        x: center.x + radius * Math.cos(angle),
        y: center.y + radius * Math.sin(angle),
      });
    });
  };

  placeOnRing(skills, Math.min(width, height) * 0.3);
  placeOnRing(opportunities, Math.min(width, height) * 0.42, Math.PI / 8);

  return { width, height, positions };
};

const OpportunityGraphViz = ({ graph }: OpportunityGraphProps) => {
  const router = useRouter();
  const [hovered, setHovered] = useState<GraphNode | null>(null);

  const layout = useMemo(() => computeLayout(graph), [graph]);
  const edges = useMemo(() => graph.edges, [graph.edges]);

  const handleNodeClick = (node: GraphNode) => {
    if (node.type === "opportunity") {
      router.push(`/opportunity/${node.id}`);
    }
  };

  const tooltip = hovered ? formatTooltip(hovered) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
        <svg width={layout.width} height={layout.height} role="presentation">
          <defs>
            <marker
              id="arrow"
              markerWidth="10"
              markerHeight="10"
              refX="10"
              refY="5"
              orient="auto"
              markerUnits="strokeWidth"
            >
              <path d="M0,0 L0,10 L10,5 z" fill="#1E293B" />
            </marker>
          </defs>
          {edges.map((edge) => {
            const from = layout.positions.get(edge.from);
            const to = layout.positions.get(edge.to);
            if (!from || !to) {
              return null;
            }

            const strokeWidth = 1 + (edge.weight / 10) * 2;

            const labelX = (from.x + to.x) / 2;
            const labelY = (from.y + to.y) / 2;

            return (
              <g key={edge.id}>
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke="#1E293B"
                  strokeWidth={strokeWidth}
                  markerEnd="url(#arrow)"
                  opacity={0.8}
                />
                {edge.label && (
                  <text
                    x={labelX}
                    y={labelY - 6}
                    fill="#94A3B8"
                    fontSize="11"
                    textAnchor="middle"
                  >
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}

          {graph.nodes.map((node) => {
            const position = layout.positions.get(node.id);
            if (!position) {
              return null;
            }

            const radius = getNodeRadius(node);
            const fill = getNodeColor(node);
            const stroke = getNodeStroke(node);

            return (
              <g
                key={node.id}
                transform={`translate(${position.x}, ${position.y})`}
                className={node.type === "opportunity" ? "cursor-pointer" : "cursor-default"}
                onMouseEnter={() => setHovered(node)}
                onMouseLeave={() => setHovered((current) => (current?.id === node.id ? null : current))}
                onClick={() => handleNodeClick(node)}
              >
                <circle r={radius} fill={fill} stroke={stroke} strokeWidth={3} opacity={0.9} />
                <text
                  y={radius + 16}
                  fill="#E2E8F0"
                  fontSize="12"
                  textAnchor="middle"
                >
                  {node.label}
                </text>
              </g>
            );
          })}
        </svg>
        {tooltip && (
          <div className="pointer-events-none absolute bottom-4 left-4 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs text-slate-200 shadow-lg">
            {tooltip.split("\n").map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-slate-300">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-indigo-500" />
          User
        </div>
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-sky-500" />
          Opportunity
        </div>
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-emerald-500" />
          Skill
        </div>
      </div>
    </div>
  );
};

export default OpportunityGraphViz;
