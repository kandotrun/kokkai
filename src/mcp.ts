import {
  getMeeting,
  getSpeech,
  KokkaiApiError,
  searchMeetings,
  searchSpeeches,
  type KokkaiClientOptions,
} from "./kokkai.js";
import {
  formatMeetingDetailMarkdown,
  formatMeetingSearchMarkdown,
  formatSpeechDetailMarkdown,
  formatSpeechSearchMarkdown,
} from "./markdown.js";
import {
  getSkillDescriptor,
  SKILL_CACHE_SCOPE,
  SKILL_FRONTMATTER,
  SKILL_MARKDOWN,
  SKILL_NAME,
  SKILL_TTL_MS,
  SKILL_URI,
} from "./skill.js";

export const MCP_PROTOCOL_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18"] as const;
export const DEFAULT_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SERVER_INFO = {
  name: "kokkai.2-38.com",
  version: "1.0.0",
} as const;
export const MCP_INSTRUCTIONS =
  "Read-only Japanese Diet minutes (NDL Kokkai API) MCP server. See skill://kokkai-mcp/SKILL.md; use search_speeches or get_meeting(toc) before get_speech.";

const CAPABILITIES = {
  tools: {},
  resources: {},
  extensions: {
    "io.modelcontextprotocol/skills": {},
  },
} as const;

export const MCP_TOOLS = [
  {
    name: "search_speeches",
    description: "Search Diet speeches (keyword excerpts + speechID). Need >=1 filter.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        speaker: { type: "string" },
        house: { type: "string", description: "衆議院|参議院|両院|lower|upper" },
        meeting: { type: "string" },
        from: { type: "string", description: "YYYY-MM-DD" },
        until: { type: "string" },
        limit: { type: "integer" },
        start: { type: "integer" },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "get_speech",
    description: "Get full text of one Diet speech in Markdown + optional Q&A context.",
    inputSchema: {
      type: "object",
      properties: {
        speech_id: { type: "string" },
        context_before: { type: "integer", description: "0-2" },
        context_after: { type: "integer", description: "0-2" },
        max_chars: { type: "integer" },
      },
      required: ["speech_id"],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "search_meetings",
    description: "Search Diet meetings metadata (issueID, date, committee).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        speaker: { type: "string" },
        house: { type: "string" },
        meeting: { type: "string" },
        from: { type: "string" },
        until: { type: "string" },
        limit: { type: "integer" },
        start: { type: "integer" },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "get_meeting",
    description: "Get speaker TOC or paginated excerpts for a Diet meeting.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: { type: "string" },
        mode: { type: "string", enum: ["toc", "speeches"] },
        offset: { type: "integer" },
        limit: { type: "integer" },
      },
      required: ["issue_id"],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
] as const;

export const MCP_TOOL_NAMES = MCP_TOOLS.map((t) => t.name);

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

function ok(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function fail(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

function asOptionalString(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asOptionalInt(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return Math.trunc(n);
  }
  return undefined;
}

async function handleToolCall(
  name: string,
  args: Record<string, unknown>,
  options?: KokkaiClientOptions,
): Promise<{ content: Array<{ type: "text"; text: string }>; isError?: boolean }> {
  try {
    switch (name) {
      case "search_speeches": {
        const result = await searchSpeeches(
          {
            query: asOptionalString(args.query),
            speaker: asOptionalString(args.speaker),
            house: asOptionalString(args.house),
            meeting: asOptionalString(args.meeting),
            from: asOptionalString(args.from),
            until: asOptionalString(args.until),
            limit: asOptionalInt(args.limit) ?? 8,
            start: asOptionalInt(args.start) ?? 1,
          },
          options,
        );
        return {
          content: [{ type: "text", text: formatSpeechSearchMarkdown(result) }],
        };
      }

      case "get_speech": {
        const speechId = asOptionalString(args.speech_id);
        if (!speechId) {
          return {
            content: [{ type: "text", text: "Error: 'speech_id' is required." }],
            isError: true,
          };
        }
        const detail = await getSpeech(
          speechId,
          {
            contextBefore: asOptionalInt(args.context_before) ?? 0,
            contextAfter: asOptionalInt(args.context_after) ?? 0,
            maxChars: asOptionalInt(args.max_chars) ?? 6000,
          },
          options,
        );
        return {
          content: [{ type: "text", text: formatSpeechDetailMarkdown(detail) }],
        };
      }

      case "search_meetings": {
        const result = await searchMeetings(
          {
            query: asOptionalString(args.query),
            speaker: asOptionalString(args.speaker),
            house: asOptionalString(args.house),
            meeting: asOptionalString(args.meeting),
            from: asOptionalString(args.from),
            until: asOptionalString(args.until),
            limit: asOptionalInt(args.limit) ?? 8,
            start: asOptionalInt(args.start) ?? 1,
          },
          options,
        );
        return {
          content: [{ type: "text", text: formatMeetingSearchMarkdown(result) }],
        };
      }

      case "get_meeting": {
        const issueId = asOptionalString(args.issue_id);
        if (!issueId) {
          return {
            content: [{ type: "text", text: "Error: 'issue_id' is required." }],
            isError: true,
          };
        }
        const rawMode = asOptionalString(args.mode);
        if (rawMode && rawMode !== "toc" && rawMode !== "speeches") {
          return {
            content: [
              { type: "text", text: `Error: Invalid mode "${rawMode}". Expected "toc" or "speeches".` },
            ],
            isError: true,
          };
        }
        const mode = rawMode === "speeches" ? "speeches" : "toc";
        const detail = await getMeeting(
          issueId,
          {
            mode,
            offset: asOptionalInt(args.offset) ?? 0,
            limit: asOptionalInt(args.limit) ?? (mode === "speeches" ? 10 : 30),
          },
          options,
        );
        return {
          content: [{ type: "text", text: formatMeetingDetailMarkdown(detail) }],
        };
      }

      default:
        return {
          content: [{ type: "text", text: `Unknown tool: ${name}` }],
          isError: true,
        };
    }
  } catch (err) {
    const message =
      err instanceof KokkaiApiError || err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
      isError: true,
    };
  }
}

export async function handleJsonRpcMessage(
  msg: JsonRpcRequest,
  options?: KokkaiClientOptions,
): Promise<JsonRpcResponse | null> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return fail(msg?.id ?? null, -32600, "Invalid Request");
  }

  const isNotification = msg.id === undefined;
  const id = msg.id ?? null;
  const params =
    msg.params && typeof msg.params === "object" && !Array.isArray(msg.params)
      ? msg.params
      : {};

  switch (msg.method) {
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;

    case "ping":
      return isNotification ? null : ok(id, {});

    case "initialize": {
      const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
        ? requested
        : DEFAULT_PROTOCOL_VERSION;
      return ok(id, {
        protocolVersion,
        capabilities: CAPABILITIES,
        serverInfo: MCP_SERVER_INFO,
        instructions: MCP_INSTRUCTIONS,
      });
    }

    case "server/discover": {
      return ok(id, {
        supportedVersions: [...MCP_PROTOCOL_VERSIONS],
        capabilities: CAPABILITIES,
        instructions: MCP_INSTRUCTIONS,
        ttlMs: SKILL_TTL_MS,
        cacheScope: SKILL_CACHE_SCOPE,
      });
    }

    case "skills/list": {
      const skill = await getSkillDescriptor();
      return ok(id, {
        resultType: "complete",
        skills: [skill],
        ttlMs: SKILL_TTL_MS,
        cacheScope: SKILL_CACHE_SCOPE,
      });
    }

    case "skills/get": {
      const uri = params.uri;
      if (typeof uri !== "string" || uri.trim() === "") {
        return fail(id, -32602, "Invalid params: 'uri' must be a string.");
      }
      if (uri !== SKILL_URI) {
        return fail(id, -32002, `Skill not found: ${uri}`, { uri });
      }
      const skill = await getSkillDescriptor();
      return ok(id, {
        resultType: "complete",
        skill,
        ttlMs: SKILL_TTL_MS,
        cacheScope: SKILL_CACHE_SCOPE,
      });
    }

    case "resources/list": {
      return ok(id, {
        resources: [
          {
            uri: SKILL_URI,
            name: SKILL_NAME,
            description: SKILL_FRONTMATTER.description,
            mimeType: "text/markdown",
          },
        ],
        ttlMs: SKILL_TTL_MS,
        cacheScope: SKILL_CACHE_SCOPE,
      });
    }

    case "resources/read": {
      const uri = params.uri;
      if (typeof uri !== "string" || uri.trim() === "") {
        return fail(id, -32602, "Invalid params: 'uri' must be a string.");
      }
      if (uri !== SKILL_URI) {
        return fail(id, -32002, `Resource not found: ${uri}`, { uri });
      }
      return ok(id, {
        contents: [
          {
            uri: SKILL_URI,
            mimeType: "text/markdown",
            text: SKILL_MARKDOWN,
          },
        ],
      });
    }

    case "tools/list": {
      return ok(id, { tools: MCP_TOOLS });
    }

    case "tools/call": {
      const toolName = params.name;
      if (typeof toolName !== "string" || toolName.trim() === "") {
        return fail(id, -32602, "Invalid params: 'name' must be a string.");
      }
      const toolArgs =
        params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};
      if (!MCP_TOOL_NAMES.includes(toolName as (typeof MCP_TOOL_NAMES)[number])) {
        return fail(id, -32602, `Unknown tool: ${toolName}`);
      }
      const result = await handleToolCall(toolName, toolArgs, options);
      return ok(id, result);
    }

    default:
      return isNotification ? null : fail(id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function handleMcpPost(
  request: Request,
  options?: KokkaiClientOptions,
): Promise<Response> {
  const accept = request.headers.get("Accept") ?? "";
  if (
    accept &&
    !accept.includes("*/*") &&
    !accept.includes("application/json") &&
    !accept.includes("text/event-stream")
  ) {
    return new Response(
      JSON.stringify(
        fail(null, -32000, "Not Acceptable: Client must accept application/json or text/event-stream."),
      ),
      {
        status: 406,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    );
  }

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return new Response(JSON.stringify(fail(null, -32700, "Parse error: Invalid JSON.")), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return new Response(JSON.stringify(fail(null, -32600, "Invalid Request: Empty batch.")), {
        status: 400,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
    const responses = (
      await Promise.all(parsed.map((item) => handleJsonRpcMessage(item as JsonRpcRequest, options)))
    ).filter((r): r is JsonRpcResponse => r !== null);

    if (responses.length === 0) {
      return new Response(null, { status: 202 });
    }
    return new Response(JSON.stringify(responses), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const response = await handleJsonRpcMessage(parsed as JsonRpcRequest, options);
  if (response === null) {
    return new Response(null, { status: 202 });
  }
  return new Response(JSON.stringify(response), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
