// Hilfsprozess für den Absturztest: schreibt endlos Stapel zu je zwei Ereignissen.
import { randomUUID } from "node:crypto";
import { EventStore } from "../src/eventStore.ts";

const store = new EventStore(process.argv[2]!);
let batch = 0;

const write = () => {
  const events = ["a", "b"].map((streamId) => ({
    id: randomUUID(),
    streamId,
    type: "ProjectSettingsChanged",
    schemaVersion: 1,
    data: { name: "x".repeat(2000) },
  }));
  store.append(events, { source: "system", correlationId: "crash" });
  process.stdout.write(`${++batch}\n`);
  setImmediate(write);
};
write();
