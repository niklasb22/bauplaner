import type {
  ContactInfo,
  ExportJob,
  ExportOptions,
  FileDocument,
  PositionNode,
  ProjectOverview,
  ReferenceTarget,
  SearchHit,
  Statistics,
} from "@bauplaner/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import type { AskDuplicate } from "./components/DuplicateDialog.tsx";

export interface CommandResult {
  geaendert: boolean;
  standSeq: number;
  id?: string;
}

async function send<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, init).catch(() => {
    throw new Error("Keine Verbindung zum Server. Die Eingaben bleiben erhalten.");
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.fehler ?? `Serverfehler ${response.status}`);
  return body as T;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const query = <T>(name: string, input: object = {}) => send<T>(`/api/abfragen/${name}`, json(input));
export const search = async (q: string) =>
  (await send<{ treffer: SearchHit[] }>(`/api/suche?q=${encodeURIComponent(q)}`, {})).treffer;

export const command = (name: string, input: object) =>
  send<CommandResult>(`/api/befehle/${name}`, json(input));

export function uploadImage(file: File, mode: "original" | "verkleinert") {
  const form = new FormData();
  form.append("datei", file);
  return send<{ hash: string; name: string }>(`/api/bilder?modus=${mode}`, { method: "POST", body: form });
}

export function uploadFile(file: File) {
  const form = new FormData();
  form.append("datei", file);
  return send<{
    hash: string;
    name: string;
    mail?: { subject: string };
    chat?: { titel: string };
    dokumente: FileDocument[];
  }>("/api/dateien", {
    method: "POST",
    body: form,
  });
}

/**
 * Datei hochladen und als Dokument ablegen. Ist genau dieser Inhalt schon abgelegt, entscheidet `ask`:
 * das vorhandene Dokument verwenden, trotzdem ein neues anlegen oder nichts tun (dann null).
 */
export async function addDocument(
  file: File,
  ask: AskDuplicate,
  options: { datum?: string; plan?: boolean } = {},
): Promise<Filed | null> {
  const info = await uploadFile(file);
  if (info.dokumente.length > 0) {
    const choice = await ask(file, info.dokumente, !info.mail);
    if (choice.art === "vorhanden") return choice.ziel;
    if (choice.art === "abbrechen") return null;
  }
  if (info.chat) {
    // Titel und Datum folgen dem Chat; ein neuerer Export desselben Chats wird dessen neue Fassung.
    const result = await command("dokument_erfassen", { datei: info.hash });
    return { art: "doc", id: result.id!, titel: `WhatsApp: ${info.chat.titel}` };
  }
  if (info.mail) {
    // Titel und Datum folgen Betreff und Sendetag.
    const result = await command("dokument_erfassen", { datei: info.hash });
    return { art: "doc", id: result.id!, titel: info.mail.subject || "E-Mail" };
  }
  // Der Titel folgt dem Namen dieser Datei, auch wenn derselbe Inhalt schon anders hochgeladen wurde.
  const titel = file.name.replace(/\.[^.]{1,8}$/, "").slice(0, 200) || undefined;
  const result = await command("dokument_erfassen", { datei: info.hash, titel, ...options });
  return { art: "doc", id: result.id!, titel: titel ?? info.name };
}

/** Wo eine Datei liegt: in einem Dokument oder, schon vorhanden, in einem Angebot. */
export type Filed = Pick<FileDocument, "art" | "id" | "titel">;

/** Mehrere Dateien nacheinander als Dokumente oder Pläne ablegen. Liefert sie, auch gewählte vorhandene. */
export async function addDocuments(files: File[], plan: boolean, ask: AskDuplicate): Promise<Filed[]> {
  const filed: Filed[] = [];
  for (const file of files) {
    const document = await addDocument(file, ask, { plan });
    if (document) filed.push(document);
  }
  return filed;
}

export interface MailBody {
  text: string;
  html: string | null;
  anhaenge: { nummer: number; name: string; mimeType: string; groesse: number }[];
}
export const fetchMail = (hash: string) => send<MailBody>(`/api/mails/${hash}`, {});

export const fetchWeather = (date: string) =>
  send<unknown>(`/api/wetter/${date}/abrufen`, { method: "POST" });

export const searchPlaces = (name: string) =>
  send<{ name: string; region: string; latitude: number; longitude: number }[]>(
    `/api/orte?name=${encodeURIComponent(name)}`,
    {},
  );

export function restore(file: File) {
  const form = new FormData();
  form.append("datei", file);
  return send<{ ereignisse: number }>("/api/wiederherstellen", { method: "POST", body: form });
}

export const fetchStatistics = () => send<Statistics>("/api/statistik", {});

export const startExport = (options: ExportOptions) => send<ExportJob>("/api/export", json(options));
export const exportStatus = (id: string) => send<ExportJob>(`/api/export/${id}`, {});

/** Gewählter früherer Datenstand. `undefined` = aktueller Stand, nur dann darf bearbeitet werden. */
export const useStand = (): number | undefined => useSearch({ strict: false }).stand;

/** Abfrage, die dem gewählten Datenstand folgt. */
export function useData<T>(name: string, input: object = {}, enabled = true) {
  const standSeq = useStand();
  return useQuery({
    queryKey: [name, input, standSeq ?? null],
    queryFn: () => query<T>(name, { ...input, standSeq }),
    enabled,
  });
}

export const useProject = () => useData<ProjectOverview>("projekt_uebersicht");
export const usePositions = (mitArchivierten = false) =>
  useData<PositionNode[]>("positionen_lesen", { mitArchivierten });
export const useReferences = () => useData<ReferenceTarget[]>("verweise_lesen");
export const useContacts = (mitArchivierten = false) =>
  useData<ContactInfo[]>("kontakte_lesen", { mitArchivierten });

/** Führt einen Befehl aus. Die Ansichten aktualisieren sich über die Server-Ereignisse. */
export const useCommand = (onSuccess?: (result: CommandResult) => void) =>
  useMutation({
    mutationFn: ({ name, input }: { name: string; input: object }) => command(name, input),
    onSuccess,
  });

/** Alle Positionen des Baums als flache Liste. */
export const flatten = (nodes: PositionNode[]): PositionNode[] =>
  nodes.flatMap((node) => [node, ...flatten(node.kinder)]);
