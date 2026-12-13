async function send<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, init);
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
export const command = (name: string, input: object) => send(`/api/befehle/${name}`, json(input));

export function restore(file: File) {
  const form = new FormData();
  form.append("datei", file);
  return send<{ ereignisse: number }>("/api/wiederherstellen", { method: "POST", body: form });
}
