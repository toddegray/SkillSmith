// skillsmith mcp — expose lint/score/graph as MCP tools over stdio so agents
// can audit their own skill directories.
//
// We depend on @modelcontextprotocol/sdk but degrade gracefully if it's not
// installed, so `skillsmith lint/score/graph` still work standalone.

import { lint, formatLintJson, formatLintText } from "./lint.ts";
import { score, formatScoreJson, formatScoreText } from "./score.ts";
import { buildGraph, renderGraphHtml } from "./graph.ts";

export async function serveMcp(): Promise<void> {
  let Server: any, StdioServerTransport: any;
  try {
    const mod = await import("@modelcontextprotocol/sdk/server/index.js");
    const transport = await import("@modelcontextprotocol/sdk/server/stdio.js");
    Server = mod.Server;
    StdioServerTransport = transport.StdioServerTransport;
  } catch {
    console.error(
      "skillsmith mcp requires @modelcontextprotocol/sdk.\n" +
        "Install it: bun add @modelcontextprotocol/sdk",
    );
    process.exit(1);
  }

  const server = new Server(
    { name: "skillsmith", version: "0.1.0" },
    { capabilities: { tools: {} } },
  );

  const tools = [
    {
      name: "skillsmith_lint",
      description: "Lint a skills directory. Returns issues with severity/code/scope.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path to the skills root directory" },
          format: {
            type: "string",
            enum: ["text", "json"],
            default: "json",
          },
        },
        required: ["path"],
      },
    },
    {
      name: "skillsmith_score",
      description:
        "Score each skill in a directory on a 100-point rubric. Returns per-skill scores and average.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string" },
          format: { type: "string", enum: ["text", "json"], default: "json" },
        },
        required: ["path"],
      },
    },
    {
      name: "skillsmith_graph",
      description:
        "Build the skill dispatcher graph. Returns nodes and edges as JSON, or an HTML visualization.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string" },
          format: { type: "string", enum: ["json", "html"], default: "json" },
        },
        required: ["path"],
      },
    },
  ];

  const { ListToolsRequestSchema, CallToolRequestSchema } = await import(
    "@modelcontextprotocol/sdk/types.js"
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

  server.setRequestHandler(CallToolRequestSchema, async (req: any) => {
    const { name, arguments: args } = req.params;
    const path = String(args?.path ?? "");
    if (!path) {
      return { content: [{ type: "text", text: "missing `path`" }], isError: true };
    }

    try {
      if (name === "skillsmith_lint") {
        const report = lint(path);
        const format = args?.format ?? "json";
        const text = format === "text" ? formatLintText(report) : formatLintJson(report);
        return { content: [{ type: "text", text }] };
      }
      if (name === "skillsmith_score") {
        const report = score(path);
        const format = args?.format ?? "json";
        const text = format === "text" ? formatScoreText(report) : formatScoreJson(report);
        return { content: [{ type: "text", text }] };
      }
      if (name === "skillsmith_graph") {
        const graph = buildGraph(path);
        const format = args?.format ?? "json";
        const text =
          format === "html"
            ? renderGraphHtml(graph)
            : JSON.stringify(graph, null, 2);
        return { content: [{ type: "text", text }] };
      }
      return {
        content: [{ type: "text", text: `unknown tool: ${name}` }],
        isError: true,
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text",
            text: `error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
