import { type Graph, type GraphKind, type GraphNode, graphKinds } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Button,
  Card,
  Chip,
  Group,
  Loader,
  Select,
  Stack,
  Text,
  Title,
  useComputedColorScheme,
} from "@mantine/core";
import { Link, type LinkProps } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { useData } from "../api.ts";
import { ShapeIcon } from "../components/graphStyle.tsx";

const GraphCanvas = lazy(() => import("../components/GraphCanvas.tsx"));

const HIDDEN = "bauplaner.graph.ausgeblendet";

/** Wohin „Öffnen“ führt. */
function target(node: GraphNode): LinkProps {
  switch (node.art) {
    case "position":
      return { to: "/positionen", search: { position: node.ziel } };
    case "angebot":
      return { to: "/positionen", search: { position: node.ueber } };
    case "kontakt":
      return { to: "/kontakte", search: { kontakt: node.ziel } };
    case "rechnung":
      return { to: "/kosten", search: { rechnung: node.ziel } };
    case "wissen":
      return { to: "/wissen", search: { seite: node.ziel } };
    case "tag":
      return { to: "/tagebuch/$datum", params: { datum: node.ziel } };
    case "notiz":
      return { to: "/tagebuch/$datum", params: { datum: node.ueber! }, search: { notiz: node.ziel } };
    default:
      return { to: "/dokumente", search: { dokument: node.ziel } };
  }
}

export function GraphPage() {
  const graph = useData<Graph>("graph_lesen");
  const dark = useComputedColorScheme("light") === "dark";
  const [hidden, setHidden] = useState<GraphKind[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(HIDDEN) ?? "[]");
    } catch {
      return [];
    }
  });
  const [selected, setSelected] = useState<string | null>(null);

  const all = graph.data?.knoten ?? [];
  const nodes = all.filter((n) => !hidden.includes(n.art));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = (graph.data?.kanten ?? []).filter(([a, b]) => byId.has(a) && byId.has(b));
  const node = selected ? byId.get(selected) : undefined;
  const neighbors = node
    ? edges
        .flatMap(([a, b]) => (a === node.id ? [byId.get(b)!] : b === node.id ? [byId.get(a)!] : []))
        .sort((a, b) => a.art.localeCompare(b.art) || a.name.localeCompare(b.name, "de"))
    : [];
  const kinds = (Object.keys(graphKinds) as GraphKind[]).filter((k) => all.some((n) => n.art === k));

  const show = (visible: string[]) => {
    const next = kinds.filter((k) => !visible.includes(k));
    localStorage.setItem(HIDDEN, JSON.stringify(next));
    setHidden(next);
  };

  return (
    <Stack>
      <Title order={2}>Zusammenhänge</Title>
      <Chip.Group multiple value={kinds.filter((k) => !hidden.includes(k))} onChange={show}>
        <Group gap={6}>
          {kinds.map((kind) => (
            <Chip key={kind} value={kind} size="xs" variant="outline">
              <Group gap={5} wrap="nowrap" component="span" display="inline-flex">
                <ShapeIcon kind={kind} dark={dark} />
                {graphKinds[kind]}
              </Group>
            </Chip>
          ))}
        </Group>
      </Chip.Group>
      <Select
        aria-label="Im Graphen suchen"
        placeholder="Suchen"
        searchable
        clearable
        limit={30}
        value={node ? node.id : null}
        onChange={setSelected}
        data={nodes.map((n) => ({ value: n.id, label: `${n.name} (${graphKinds[n.art]})` }))}
      />
      {graph.error && <Alert color="red">{graph.error.message}</Alert>}
      {!graph.data && !graph.error && <Loader />}
      {graph.data && (
        <>
          <Text size="sm" c="dimmed">
            {nodes.length} Einträge, {edges.length} Verbindungen. Antippen zeigt, was zusammenhängt.
          </Text>
          <Card withBorder p={0} h="min(60vh, 640px)" mih={320}>
            <Suspense fallback={<Loader m="md" />}>
              <GraphCanvas
                data={{ knoten: nodes, kanten: edges }}
                selected={selected}
                onSelect={setSelected}
              />
            </Suspense>
          </Card>
        </>
      )}
      {node && (
        <Card withBorder component="section" aria-label="Auswahl">
          <Group justify="space-between" wrap="nowrap">
            <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
              <ShapeIcon kind={node.art} dark={dark} />
              <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                {node.name}
              </Text>
            </Group>
            <Button
              size="compact-sm"
              renderRoot={(props) => <Link {...props} {...(target(node) as object)} />}
            >
              Öffnen
            </Button>
          </Group>
          {neighbors.length === 0 && <Text c="dimmed">Keine Verbindungen.</Text>}
          {neighbors.map((n) => (
            <Anchor
              key={n.id}
              component="button"
              type="button"
              ta="left"
              size="sm"
              onClick={() => setSelected(n.id)}
            >
              <Group gap={6} wrap="nowrap" py={4}>
                <ShapeIcon kind={n.art} dark={dark} />
                <span style={{ overflowWrap: "anywhere" }}>
                  {n.name}{" "}
                  <Text span c="dimmed" inherit>
                    ({graphKinds[n.art]})
                  </Text>
                </span>
              </Group>
            </Anchor>
          ))}
        </Card>
      )}
    </Stack>
  );
}
