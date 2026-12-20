import { type PositionNode, statusLabels } from "@bauplaner/core";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Drawer,
  Group,
  Menu,
  Modal,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  Tree,
  type TreeDragDropPayload,
  type TreeNodeData,
  useTree,
} from "@mantine/core";
import {
  IconArchive,
  IconArrowBackUp,
  IconArrowDown,
  IconArrowUp,
  IconChevronDown,
  IconChevronRight,
  IconCornerDownRight,
  IconDots,
  IconPlus,
} from "@tabler/icons-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { flatten, useCommand, usePositions, useStand } from "../api.ts";
import { PositionEditor } from "../components/PositionEditor.tsx";

const toTreeData = (nodes: PositionNode[]): TreeNodeData[] =>
  nodes.map((n) => ({
    value: n.id,
    label: n.name,
    children: n.kinder.length ? toTreeData(n.kinder) : undefined,
  }));

export function PositionsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const positions = usePositions(showArchived);
  const readOnly = useStand() !== undefined;
  const run = useCommand();
  // In der Adresse, damit Verweise aus dem Tagebuch direkt zur Position führen.
  const selected = useSearch({ strict: false }).position ?? null;
  const navigate = useNavigate();
  const setSelected = (id: string | null) =>
    void navigate({ to: "/positionen", search: { position: id ?? undefined } });
  const [adding, setAdding] = useState<{ parent: PositionNode | null } | null>(null);
  const [moving, setMoving] = useState<PositionNode | null>(null);
  // Zugeklappte Knoten merken, damit neue Positionen von selbst sichtbar sind.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const roots = positions.data ?? [];
  const all = flatten(roots);
  const movingIds = new Set(moving ? flatten([moving]).map((n) => n.id) : []);
  const byId = new Map(all.map((n) => [n.id, n]));
  const tree = useTree({
    expandedState: Object.fromEntries(all.map((n) => [n.id, !collapsed.has(n.id)])),
  });

  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** Aktive Geschwister in Anzeigereihenfolge. */
  const siblings = (parentId: string | null) =>
    (parentId ? (byId.get(parentId)?.kinder ?? []) : roots).filter((n) => !n.archiviert);

  const move = (node: PositionNode, uebergeordnet: string | null, index?: number) =>
    run.mutate({
      name: "position_verschieben",
      input: { position: node.id, uebergeordnet, index, erwarteteVersion: node.version },
    });

  const drop = ({ draggedNode, targetNode, position }: TreeDragDropPayload) => {
    const dragged = byId.get(draggedNode);
    const target = byId.get(targetNode);
    if (!dragged || !target) return;
    if (position === "inside") return move(dragged, target.id);
    const parent = target.uebergeordnetId;
    const others = siblings(parent).filter((n) => n.id !== dragged.id);
    const at = others.findIndex((n) => n.id === target.id);
    move(dragged, parent, position === "after" ? at + 1 : at);
  };

  const actions = (node: PositionNode) => {
    const list = siblings(node.uebergeordnetId);
    const at = list.findIndex((n) => n.id === node.id);
    const input = { position: node.id, erwarteteVersion: node.version };
    return (
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <ActionIcon variant="subtle" aria-label={`Aktionen für ${node.name}`}>
            <IconDots size={18} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {node.archiviert ? (
            <Menu.Item
              leftSection={<IconArrowBackUp size={16} />}
              onClick={() => run.mutate({ name: "position_wiederherstellen", input })}
            >
              Wiederherstellen
            </Menu.Item>
          ) : (
            <>
              <Menu.Item leftSection={<IconPlus size={16} />} onClick={() => setAdding({ parent: node })}>
                Unterposition anlegen
              </Menu.Item>
              <Menu.Item
                leftSection={<IconArrowUp size={16} />}
                disabled={at === 0}
                onClick={() => move(node, node.uebergeordnetId, at - 1)}
              >
                Nach oben
              </Menu.Item>
              <Menu.Item
                leftSection={<IconArrowDown size={16} />}
                disabled={at === list.length - 1}
                onClick={() => move(node, node.uebergeordnetId, at + 1)}
              >
                Nach unten
              </Menu.Item>
              <Menu.Item leftSection={<IconCornerDownRight size={16} />} onClick={() => setMoving(node)}>
                Verschieben nach…
              </Menu.Item>
              <Menu.Item
                color="red"
                leftSection={<IconArchive size={16} />}
                onClick={() => run.mutate({ name: "position_archivieren", input })}
              >
                Archivieren
              </Menu.Item>
            </>
          )}
        </Menu.Dropdown>
      </Menu>
    );
  };

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Positionen</Title>
        {!readOnly && (
          <Button leftSection={<IconPlus size={16} />} onClick={() => setAdding({ parent: null })}>
            Position anlegen
          </Button>
        )}
      </Group>
      <Switch
        label="Archivierte anzeigen"
        checked={showArchived}
        onChange={(e) => setShowArchived(e.target.checked)}
      />
      {positions.error && <Alert color="red">{positions.error.message}</Alert>}
      {run.error && (
        <Alert color="red" withCloseButton onClose={() => run.reset()}>
          {run.error.message}
        </Alert>
      )}
      <Card withBorder p="xs">
        {positions.data && roots.length === 0 && <Text c="dimmed">Noch keine Positionen.</Text>}
        <Tree
          data={toTreeData(roots)}
          tree={tree}
          levelOffset="md"
          expandOnClick={false}
          onDragDrop={readOnly ? undefined : drop}
          renderNode={({ node: item, expanded, hasChildren, elementProps }) => {
            const node = byId.get(item.value)!;
            return (
              <Group {...elementProps} gap="xs" wrap="nowrap" py={4}>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label={expanded ? "Zuklappen" : "Aufklappen"}
                  style={{ visibility: hasChildren ? "visible" : "hidden" }}
                  onClick={() => toggle(node.id)}
                >
                  {expanded ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
                </ActionIcon>
                <div style={{ flex: 1, minWidth: 0, cursor: "pointer" }}>
                  <Text
                    component="button"
                    type="button"
                    fw={500}
                    td={node.archiviert ? "line-through" : undefined}
                    onClick={() => setSelected(node.id)}
                    style={{ all: "unset", fontWeight: 500, display: "block", cursor: "pointer" }}
                  >
                    {node.name}
                  </Text>
                  <Group gap={6}>
                    <Badge size="xs" variant="light">
                      {statusLabels[node.status]}
                    </Badge>
                    <Text size="xs" c="dimmed">
                      {[
                        `${node.fortschritt} %`,
                        node.dauerTage !== null && `${node.dauerTage} Tage`,
                        node.eigenleistung ? "Eigenleistung" : node.kontakt?.name,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </Group>
                </div>
                {!readOnly && actions(node)}
              </Group>
            );
          }}
        />
      </Card>

      <Drawer
        opened={selected !== null}
        onClose={() => setSelected(null)}
        position="right"
        title="Position"
        size="md"
      >
        {selected && <PositionEditor key={selected} id={selected} />}
      </Drawer>

      <Modal
        opened={adding !== null}
        onClose={() => setAdding(null)}
        title={adding?.parent ? `Unterposition von „${adding.parent.name}“` : "Neue Position"}
      >
        {adding && (
          <AddForm
            parent={adding.parent}
            onDone={() => {
              if (adding.parent && collapsed.has(adding.parent.id)) toggle(adding.parent.id);
              setAdding(null);
            }}
          />
        )}
      </Modal>

      <Modal opened={moving !== null} onClose={() => setMoving(null)} title={`„${moving?.name}“ verschieben`}>
        {moving && (
          <Select
            label="Neue übergeordnete Position"
            placeholder="Name oder Pfad suchen"
            value={null}
            data-autofocus
            data={[
              { value: "", label: "Oberste Ebene" },
              ...all
                .filter((n) => !n.archiviert && !movingIds.has(n.id))
                .map((n) => ({ value: n.id, label: n.pfad })),
            ]}
            onChange={(value) => {
              if (value === null) return;
              move(moving, value || null);
              setMoving(null);
            }}
          />
        )}
      </Modal>
    </Stack>
  );
}

function AddForm({ parent, onDone }: { parent: PositionNode | null; onDone(): void }) {
  const [name, setName] = useState("");
  const add = useCommand();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate(
      { name: "position_anlegen", input: { name, uebergeordnet: parent?.id ?? null } },
      { onSuccess: onDone },
    );
  };
  return (
    <Stack component="form" onSubmit={submit}>
      <TextInput
        label="Name"
        required
        data-autofocus
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      {add.error && <Alert color="red">{add.error.message}</Alert>}
      <Group justify="flex-end">
        <Button type="submit" loading={add.isPending} disabled={!name.trim()}>
          Anlegen
        </Button>
      </Group>
    </Stack>
  );
}
