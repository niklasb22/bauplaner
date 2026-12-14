import { EXIF_HEAD, exifDate, type ReferenceTarget, referenceKinds, referenceLink } from "@bauplaner/core";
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
  Anchor,
  Button,
  Checkbox,
  FileButton,
  Group,
  Input,
  Modal,
  Stack,
  Text,
  useComputedColorScheme,
} from "@mantine/core";
import { IconCamera, IconPaperclip, IconPhoto } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { useEffect, useMemo, useRef, useState } from "react";
import { addDocument, command, uploadImage, useReferences } from "../api.ts";
import { formatDate } from "../format.ts";
import { DropZone } from "./DropZone.tsx";
import { useDuplicateDialog } from "./DuplicateDialog.tsx";

const MODE_KEY = "bauplaner.bildmodus";
const SPREAD_KEY = "bauplaner.bilderverteilen";
type Mode = "verkleinert" | "original";

/** Aufnahmetag laut EXIF, null ohne. */
const captureDay = async (file: File) =>
  exifDate(new Uint8Array(await file.slice(0, EXIF_HEAD).arrayBuffer()));

const pictures = (n: number) => (n === 1 ? "1 Bild" : `${n} Bilder`);

/** „1 von 3 Bildern wurde am 12.07.2025 aufgenommen. Es kommt dann gleich in den Eintrag dieses Tages.“ */
function spreadHint(moved: number, total: number, days: string[]): string {
  const one = moved === 1;
  const who =
    moved === total
      ? one
        ? "Das Bild wurde"
        : "Alle wurden"
      : `${moved} von ${total} Bildern ${one ? "wurde" : "wurden"}`;
  const when =
    days.length === 1
      ? `am ${formatDate(days[0]!)}`
      : `an anderen Tagen (${days.sort().map(formatDate).join(", ")})`;
  const where = days.length === 1 ? "in den Eintrag dieses Tages" : "in die Einträge dieser Tage";
  return `${who} ${when} aufgenommen. ${one ? "Es kommt" : "Sie kommen"} dann gleich ${where}.`;
}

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
  /** Bilder, die laut EXIF an einem anderen Tag aufgenommen wurden, auf Wunsch dort ins Tagebuch legen. */
  distribute?: boolean;
}

export function MarkdownEditor({ label, value, onChange, date, distribute }: Props) {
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
  const [days, setDays] = useState(new Map<File, string | null>());
  const [spread, setSpread] = useState(() => localStorage.getItem(SPREAD_KEY) !== "nein");
  const [placed, setPlaced] = useState<{ datum: string; anzahl: number }[]>([]);

  useEffect(() => {
    if (!distribute || pending.length === 0) return;
    let current = true;
    void Promise.all(pending.map(async (file) => [file, await captureDay(file)] as const)).then(
      (found) => current && setDays(new Map(found)),
    );
    return () => {
      current = false;
    };
  }, [distribute, pending]);
  // Bilder, die an einem anderen Tag aufgenommen wurden, nach Tag.
  const elsewhere = new Map<string, number>();
  for (const file of pending) {
    const day = days.get(file);
    if (distribute && day && day !== date) elsewhere.set(day, (elsewhere.get(day) ?? 0) + 1);
  }
  const moved = [...elsewhere.values()].reduce((sum, n) => sum + n, 0);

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
    if (moved > 0) localStorage.setItem(SPREAD_KEY, spread ? "ja" : "nein");
    setBusy(true);
    setError(null);
    setPlaced([]);
    const others = new Map<string, string[]>();
    const done: { datum: string; anzahl: number }[] = [];
    try {
      for (const file of pending) {
        const info = await uploadImage(file, mode);
        const image = `![${info.name.replace(/[[\]]/g, "")}](file:${info.hash})`;
        const day = spread ? days.get(file) : undefined;
        if (distribute && day && day !== date) others.set(day, [...(others.get(day) ?? []), image]);
        else insert(image);
      }
      // Ans Ende des Eintrags jenes Tages, der Eintrag entsteht bei Bedarf.
      for (const [datum, images] of [...others].sort(([a], [b]) => a.localeCompare(b))) {
        await command("tagebuch_schreiben", { datum, anhaengen: images.join("\n") });
        done.push({ datum, anzahl: images.length });
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setPlaced(done);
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
        {placed.length > 0 && (
          <Alert color="green" mt="xs" withCloseButton onClose={() => setPlaced([])}>
            Am Aufnahmetag ins Tagebuch gelegt:{" "}
            {placed.map(({ datum, anzahl }, i) => (
              <span key={datum}>
                {i > 0 && ", "}
                {pictures(anzahl)} am{" "}
                <Anchor
                  inherit
                  renderRoot={(props) => <Link {...props} to="/tagebuch/$datum" params={{ datum }} />}
                >
                  {formatDate(datum)}
                </Anchor>
              </span>
            ))}
          </Alert>
        )}
      </DropZone>
      <Modal
        opened={pending.length > 0}
        onClose={() => !busy && setPending([])}
        title={count.current === 1 ? "Bild hinzufügen" : `${count.current} Bilder hinzufügen`}
      >
        <Stack>
          {moved > 0 && (
            <Checkbox
              label="Auf ihre Aufnahmetage verteilen"
              description={spreadHint(moved, pending.length, [...elsewhere.keys()])}
              checked={spread}
              disabled={busy}
              onChange={(e) => setSpread(e.currentTarget.checked)}
            />
          )}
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
