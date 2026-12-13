import { commands, DomainError, queries } from "@bauplaner/core";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { APP_VERSION } from "./config.ts";
import type { Bauplaner } from "./service.ts";

const text = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });

function run(task: () => unknown) {
  try {
    return text(task());
  } catch (error) {
    if (!(error instanceof DomainError)) console.error(error);
    const message = error instanceof DomainError ? error.message : "Interner Fehler";
    return { ...text({ fehler: message }), isError: true };
  }
}

/** Erzeugt die MCP-Werkzeuge aus derselben Registry wie die REST-Routen. */
export function createMcpServer(app: Bauplaner): McpServer {
  const server = new McpServer({ name: "bauplaner", version: APP_VERSION });
  for (const command of commands) {
    server.registerTool(
      command.name,
      { title: command.title, description: command.description, inputSchema: command.input.shape },
      async (input: unknown) => run(() => app.execute(command.name, input, { source: "mcp" })),
    );
  }
  for (const query of queries) {
    server.registerTool(
      query.name,
      {
        title: query.title,
        description: query.description,
        inputSchema: query.input.shape,
        annotations: { readOnlyHint: true },
      },
      async (input: unknown) => run(() => app.query(query.name, input)),
    );
  }
  return server;
}
