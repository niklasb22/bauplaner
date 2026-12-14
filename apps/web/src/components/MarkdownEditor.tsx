import { type ReferenceTarget, referenceKinds, referenceLink } from "@bauplaner/core";
import { autocompletion, type CompletionContext } from "@codemirror/autocomplete";
import { markdown } from "@codemirror/lang-markdown";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  MatchDecorator,
  placeholder,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import {
  Alert,
  Button,
  FileButton,
  Group,
  Input,
  Modal,
  Stack,
  Text,
  useComputedColorScheme,
} from "@mantine/core";
import { IconCamera, IconPaperclip, IconPhoto } from "@tabler/icons-react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { useMemo, useRef, useState } from "react";
import { addDocument, uploadImage, useReferences } from "../api.ts";
import { DropZone } from "./DropZone.tsx";
import { useDuplicateDialog } from "./DuplicateDialog.tsx";

const MODE_KEY = "bauplaner.bildmodus";
type Mode = "verkleinert" | "original";

/** Die langen IDs hinter Verweisen stören beim Schreiben und werden als „…“ dargestellt. */
class Ellipsis extends WidgetType {
  toDOM() {
    const span = document.createElement("span");
    span.textContent = "(…)";
    span.style.opacity = "0.5";
    return span;
  }
}
const references = new MatchDecorator({
  regexp: new RegExp(`\\((?:(?:${referenceKinds.join("|")}):[0-9a-f-]{36}|file:[0-9a-f]{64})\\)`, "g"),
  decoration: Decoration.replace({ widget: new Ellipsis() }),
});
const hideIds = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = references.createDeco(view);
    }
    update(update: ViewUpdate) {
      this.decorations = references.updateDeco(update, this.decorations);
    }
  },
  {
    decorations: (v) => v.decorations,
    provide: (plugin) =>
      EditorView.atomicRanges.of((view) => view.plugin(plugin)?.decorations ?? Decoration.none),
  },
);

const KINDS = {
  pos: "Position",
  doc: "Dokument",
  rechnung: "Rechnung",
  angebot: "Angebot",
  wiki: "Wissen",
  aufgabe: "Aufgabe",
};

interface Props {
  label: string;
  value: string;
  onChange(value: string): void;
  /** Datum, unter dem angehängte Dateien abgelegt werden. */
  date?: string;
}

export function MarkdownEditor({ label, value, onChange, date }: Props) {
  const scheme = useComputedColorScheme("light");
  const targets = useReferences();
  const editor = useRef<ReactCodeMirrorRef>(null);
  const [pending, setPending] = useState<File[]>([]);
  // Der Titel soll beim Ausblenden des Dialogs nicht auf "0 Bilder" springen.
  const count = useRef(1);
  if (pending.length > 0) count.current = pending.length;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastMode = (localStorage.getItem(MODE_KEY) as Mode | null) ?? "verkleinert";
  const duplicate = useDuplicateDialog("Link einfügen");

  // Über eine Ref, damit die Erweiterungen nicht bei jeder Änderung neu aufgebaut werden.
  const candidates = useRef<ReferenceTarget[]>([]);
  candidates.current = (targets.data ?? []).filter((t) => !t.archiviert);
  const drop = useRef<(files: File[]) => void>(() => {});

  const extensions = useMemo(() => {
    const mention = (context: CompletionContext) => {
      const typed = context.matchBefore(/@[^@\n[\]()]{0,40}/);
      if (!typed) return null;
      const term = typed.text.slice(1).toLocaleLowerCase("de");
      const options = candidates.current
        .filter((c) => `${KINDS[c.art]} ${c.name} ${c.detail}`.toLocaleLowerCase("de").includes(term))
        .slice(0, 30)
        .map((c) => ({
          label: c.name,
          detail:
            c.art === "pos" ? (c.detail === c.name ? undefined : c.detail) : `${KINDS[c.art]}, ${c.detail}`,
          apply: `${referenceLink(c.art, c.id, c.name)} `,
        }));
      return options.length ? { from: typed.from, options, filter: false } : null;
    };
    const receive = (event: Event, list: FileList | null | undefined) => {
      const files = [...(list ?? [])];
      if (files.length === 0) return false;
      event.preventDefault();
      drop.current(files);
      return true;
    };
    return [
      markdown(),
      EditorView.lineWrapping,
      autocompletion({ override: [mention], icons: false }),
      hideIds,
      placeholder("Was ist passiert? Mit @ verknüpfen."),
      EditorView.contentAttributes.of({
        "aria-label": label,
        spellcheck: "true",
        autocapitalize: "sentences",
      }),
      EditorView.domEventHandlers({
        paste: (event) => receive(event, event.clipboardData?.files),
        drop: (event) => receive(event, event.dataTransfer?.files),
      }),
    ];
  }, [label]);

  const insert = (text: string) => {
    const view = editor.current?.view;
    if (!view) return;
    const at = view.state.selection.main.head;
    const before = at > 0 && view.state.sliceDoc(at - 1, at) !== "\n" ? "\n" : "";
    const block = `${before}${text}\n`;
    view.dispatch({ changes: { from: at, insert: block }, selection: { anchor: at + block.length } });
  };

  /** Andere Dateien als Bilder werden Dokumente, der Text verweist darauf. */
  const attach = async (files: File[]) => {
    setBusy(true);
    setError(null);
    try {
      for (const file of files) {
        // Ist der Inhalt schon abgelegt, lässt sich stattdessen auf das vorhandene Dokument verweisen.
        const document = await addDocument(file, duplicate.ask, { datum: date });
        if (document) insert(referenceLink(document.art, document.id, document.titel));
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  drop.current = (files) => {
    const pictures = files.filter((f) => f.type.startsWith("image/"));
    const others = files.filter((f) => !f.type.startsWith("image/"));
    if (pictures.length) setPending(pictures);
    if (others.length) void attach(others);
  };

  const upload = async (mode: Mode) => {
    localStorage.setItem(MODE_KEY, mode);
    setBusy(true);
    setError(null);
    try {
      for (const file of pending) {
        const info = await uploadImage(file, mode);
        insert(`![${info.name.replace(/[[\]]/g, "")}](file:${info.hash})`);
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
      setPending([]);
    }
  };

  return (
    <Input.Wrapper label={label}>
      <DropZone onFiles={(files) => drop.current(files)}>
        <div style={{ border: "1px solid var(--mantine-color-default-border)", borderRadius: 4 }}>
          <CodeMirror
            ref={editor}
            value={value}
            onChange={onChange}
            theme={scheme}
            minHeight="160px"
            extensions={extensions}
            basicSetup={{
              lineNumbers: false,
              foldGutter: false,
              highlightActiveLine: false,
              highlightActiveLineGutter: false,
              autocompletion: false,
            }}
            style={{ fontSize: 16 }}
          />
        </div>
        <Group gap="xs" mt="xs">
          <FileButton accept="image/*" capture="environment" onChange={(file) => file && setPending([file])}>
            {(props) => (
              <Button {...props} variant="light" leftSection={<IconCamera size={16} />}>
                Foto aufnehmen
              </Button>
            )}
          </FileButton>
          <FileButton accept="image/*" multiple onChange={(files) => setPending(files)}>
            {(props) => (
              <Button {...props} variant="default" leftSection={<IconPhoto size={16} />}>
                Bilder wählen
              </Button>
            )}
          </FileButton>
          <FileButton multiple onChange={(files) => drop.current(files)}>
            {(props) => (
              <Button
                {...props}
                variant="default"
                loading={busy && pending.length === 0}
                leftSection={<IconPaperclip size={16} />}
              >
                Datei anhängen
              </Button>
            )}
          </FileButton>
        </Group>
        {error && (
          <Alert color="red" mt="xs" withCloseButton onClose={() => setError(null)}>
            {error}
          </Alert>
        )}
      </DropZone>
      <Modal
        opened={pending.length > 0}
        onClose={() => !busy && setPending([])}
        title={count.current === 1 ? "Bild hinzufügen" : `${count.current} Bilder hinzufügen`}
      >
        <Stack>
          <Text size="sm">Verkleinert spart Platz und lädt auf der Baustelle schneller.</Text>
          <Group grow>
            {(["verkleinert", "original"] as const).map((mode) => (
              <Button
                key={mode}
                variant={mode === lastMode ? "filled" : "default"}
                loading={busy && mode === lastMode}
                disabled={busy}
                onClick={() => void upload(mode)}
              >
                {mode === "verkleinert" ? "Verkleinert" : "Original"}
              </Button>
            ))}
          </Group>
        </Stack>
      </Modal>
      {duplicate.dialog}
    </Input.Wrapper>
  );
}
