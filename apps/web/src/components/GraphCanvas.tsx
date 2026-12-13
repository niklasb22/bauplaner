import type { Graph, GraphKind } from "@bauplaner/core";
import { useComputedColorScheme } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useEffect, useMemo, useRef } from "react";
import ForceGraph, { type ForceGraphMethods } from "react-force-graph-2d";
import { drawShape, STYLES } from "./graphStyle.tsx";

interface Node {
  id: string;
  art: GraphKind;
  name: string;
  x?: number;
  y?: number;
}

interface Props {
  data: Graph;
  selected: string | null;
  onSelect(id: string | null): void;
}

export default function GraphCanvas({ data, selected, onSelect }: Props) {
  const dark = useComputedColorScheme("light") === "dark";
  const { ref, width, height } = useElementSize();
  const graph = useRef<ForceGraphMethods<Node>>(undefined);
  const known = useRef(new Map<string, Node>());
  const fitted = useRef(false);

  // Die Bibliothek merkt sich die Lage in den Objekten: Bekannte Knoten werden wiederverwendet, damit
  // nicht bei jeder Änderung alles durcheinanderspringt.
  const signature = JSON.stringify(data);
  const graphData = useMemo(() => {
    const nodes = data.knoten.map((k) => {
      const node = Object.assign(known.current.get(k.id) ?? { id: k.id }, { art: k.art, name: k.name });
      known.current.set(k.id, node);
      return node as Node;
    });
    return { nodes, links: data.kanten.map(([source, target]) => ({ source, target })) };
  }, [signature]);

  const neighbors = useMemo(
    () => new Set(data.kanten.flatMap(([a, b]) => (a === selected ? [b] : b === selected ? [a] : []))),
    [data, selected],
  );

  useEffect(() => {
    const node = selected ? known.current.get(selected) : undefined;
    if (node?.x !== undefined && node.y !== undefined) graph.current?.centerAt(node.x, node.y, 400);
  }, [selected]);

  // Ohne Begrenzung treiben unverbundene Knoten weit nach außen, und alles andere wird winzig.
  const mounted = width > 0;
  useEffect(() => {
    if (!mounted) return;
    graph.current?.d3Force("charge")?.strength(-70).distanceMax(120);
    graph.current?.d3ReheatSimulation();
  }, [mounted]);

  const text = dark ? "#efefef" : "#191919";
  const line = dark ? "#4a4a4a" : "#c9c9c9";
  const strong = dark ? "#bbbbbb" : "#555555";
  const touches = (end: unknown) => (typeof end === "object" ? (end as Node).id : end) === selected;

  return (
    <div ref={ref} style={{ height: "100%", touchAction: "none" }}>
      {width > 0 && (
        <ForceGraph<Node>
          ref={graph}
          width={width}
          height={height}
          graphData={graphData}
          cooldownTicks={120}
          onEngineStop={() => {
            if (fitted.current) return;
            fitted.current = true;
            graph.current?.zoomToFit(300, 30);
          }}
          linkColor={(l) => (touches(l.source) || touches(l.target) ? strong : line)}
          linkWidth={(l) => (touches(l.source) || touches(l.target) ? 2 : 1)}
          nodeCanvasObject={(node, ctx, scale) => {
            const { color, shape } = STYLES[node.art];
            const active = !selected || node.id === selected || neighbors.has(node.id);
            const r = node.id === selected ? 8 : 5;
            ctx.globalAlpha = active ? 1 : 0.25;
            ctx.fillStyle = dark ? color.dark : color.light;
            drawShape(ctx, shape, node.x!, node.y!, r);
            // Namen erst, wenn sie lesbar sind, bei der Auswahl und ihren Nachbarn immer.
            if (scale > 1.1 || (selected && active)) {
              const size = 12 / scale;
              ctx.font = `${size}px system-ui, sans-serif`;
              ctx.textAlign = "center";
              ctx.textBaseline = "top";
              ctx.fillStyle = text;
              const name = node.name.length > 30 ? `${node.name.slice(0, 29)}…` : node.name;
              ctx.fillText(name, node.x!, node.y! + r + 2 / scale);
            }
            ctx.globalAlpha = 1;
          }}
          // Die Trefferfläche ist größer als das Zeichen, damit man sie mit dem Finger erwischt.
          nodePointerAreaPaint={(node, color, ctx, scale) => {
            ctx.fillStyle = color;
            drawShape(ctx, "kreis", node.x!, node.y!, Math.max(8, 14 / scale));
          }}
          nodeLabel={() => ""}
          onNodeClick={(node) => onSelect(node.id)}
          onBackgroundClick={() => onSelect(null)}
        />
      )}
    </div>
  );
}
