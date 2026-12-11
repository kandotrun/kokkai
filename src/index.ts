import { Hono } from "hono";
import { cors } from "hono/cors";
import { renderDocsHtml } from "./docs.js";
import {
  getMeeting,
  getSpeech,
  KokkaiApiError,
  searchMeetings,
  searchSpeeches,
  UPSTREAM_BASE,
  type KokkaiClientOptions,
} from "./kokkai.js";
import {
  formatMeetingDetailMarkdown,
  formatMeetingSearchMarkdown,
  formatSpeechDetailMarkdown,
  formatSpeechSearchMarkdown,
} from "./markdown.js";
import { handleMcpPost, MCP_TOOL_NAMES } from "./mcp.js";
import {
  SKILL_FRONTMATTER,
  SKILL_HTTP_URL,
  SKILL_MARKDOWN,
  SKILL_NAME,
  SKILL_URI,
} from "./skill.js";

const SERVICE_HOST = "kokkai.2-38.com";
const REPOSITORY_URL = "https://github.com/kandotrun/kokkai";

export interface AppOptions {
  fetchFn?: typeof fetch;
  bypassCache?: boolean;
}

function parseOptionalInt(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : NaN;
}

function wantsMarkdown(acceptHeader: string | undefined, formatQuery: string | undefined, suffix?: "md" | "json"): boolean {
  if (suffix === "md") return true;
  if (suffix === "json") return false;
  if (formatQuery === "md" || formatQuery === "markdown") return true;
  if (formatQuery === "json") return false;
  if (!acceptHeader) return false;
  return acceptHeader.includes("text/markdown");
}

function splitIdSuffix(rawId: string): { id: string; suffix?: "md" | "json" } {
  if (rawId.endsWith(".md")) {
    return { id: rawId.slice(0, -3), suffix: "md" };
  }
  if (rawId.endsWith(".json")) {
    return { id: rawId.slice(0, -5), suffix: "json" };
  }
  return { id: rawId };
}

function getClientOptions(
  c: { executionCtx?: { waitUntil: (p: Promise<unknown>) => void } },
  appOptions?: AppOptions,
): KokkaiClientOptions {
  let waitUntil: ((p: Promise<unknown>) => void) | undefined;
  try {
    if (c.executionCtx && typeof c.executionCtx.waitUntil === "function") {
      waitUntil = (p) => c.executionCtx!.waitUntil(p);
    }
  } catch {
    // executionCtx throws outside Workers runtime (e.g. unit tests)
  }
  return {
    fetchFn: appOptions?.fetchFn,
    bypassCache: appOptions?.bypassCache,
    waitUntil,
  };
}

export function createApp(appOptions?: AppOptions) {
  const app = new Hono();

  app.use(
    "*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "HEAD", "OPTIONS", "DELETE"],
      allowHeaders: ["Content-Type", "Mcp-Session-Id", "MCP-Protocol-Version", "Accept"],
      exposeHeaders: ["Mcp-Session-Id", "MCP-Protocol-Version"],
    }),
  );

  app.onError((err, c) => {
    if (err instanceof KokkaiApiError) {
      return c.json({ error: err.message }, err.status as 400 | 404 | 502);
    }
    const message = err instanceof Error ? err.message : "Internal server error";
    return c.json({ error: message }, 500);
  });

  app.get("/", (c) => {
    const accept = c.req.header("Accept") ?? "";
    if (accept.includes("application/json") && !accept.includes("text/html")) {
      return c.json({
        service: SERVICE_HOST,
        description:
          "Japanese National Diet Minutes REST API (JSON / Markdown) and read-only Streamable HTTP MCP server powered by NDL Kokkai API.",
        upstream: UPSTREAM_BASE,
        mcp: {
          endpoint: `https://${SERVICE_HOST}/mcp`,
          transport: "streamable-http",
          auth: "none",
          readOnly: true,
          extensions: ["io.modelcontextprotocol/skills"],
          skills: [
            {
              name: SKILL_NAME,
              uri: SKILL_URI,
              url: SKILL_HTTP_URL,
            },
          ],
          tools: MCP_TOOL_NAMES,
        },
        endpoints: {
          health: "GET /health",
          skill: "GET /skill.md",
          wellKnownMcp: "GET /.well-known/mcp.json",
          searchSpeeches:
            "GET /v1/speeches?q={query}&speaker={name}&house=衆議院|参議院|両院&meeting={name}&from=YYYY-MM-DD&until=YYYY-MM-DD&sessionFrom=&sessionTo=&limit=10&start=1&full=false[&format=md]",
          speechDetail:
            "GET /v1/speeches/{speechId}[.md|.json]?contextBefore=0..2&contextAfter=0..2&maxChars=6000",
          searchMeetings:
            "GET /v1/meetings?q={query}&speaker={name}&house=衆議院|参議院|両院&meeting={name}&from=YYYY-MM-DD&until=YYYY-MM-DD&limit=10&start=1[&format=md]",
          meetingDetail:
            "GET /v1/meetings/{issueId}[.md|.json]?mode=toc|speeches&offset=0&limit=30",
          mcp: "POST /mcp",
        },
        source: REPOSITORY_URL,
      });
    }
    return c.html(renderDocsHtml(), 200, {
      "Cache-Control": "public, max-age=300",
    });
  });

  app.get("/health", (c) => {
    return c.json({
      ok: true,
      service: SERVICE_HOST,
      upstream: UPSTREAM_BASE,
    });
  });

  const serveSkill = (c: { body: (text: string, status: 200, headers: Record<string, string>) => Response }) =>
    c.body(SKILL_MARKDOWN, 200, {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    });

  app.get("/skill.md", (c) => serveSkill(c));
  app.get("/SKILL.md", (c) => serveSkill(c));

  app.get("/.well-known/mcp.json", (c) => {
    return c.json(
      {
        name: SKILL_NAME,
        description: SKILL_FRONTMATTER.description,
        endpoint: `https://${SERVICE_HOST}/mcp`,
        transport: "streamable-http",
        auth: "none",
        readOnly: true,
        extensions: ["io.modelcontextprotocol/skills"],
        skills: [
          {
            name: SKILL_NAME,
            uri: SKILL_URI,
            url: SKILL_HTTP_URL,
          },
        ],
        repository: REPOSITORY_URL,
        tools: MCP_TOOL_NAMES,
      },
      200,
      { "Cache-Control": "public, max-age=3600" },
    );
  });

  app.get("/v1/speeches", async (c) => {
    const q = c.req.query("q") ?? c.req.query("query");
    const limit = parseOptionalInt(c.req.query("limit"));
    const start = parseOptionalInt(c.req.query("start"));
    const sessionFrom = parseOptionalInt(c.req.query("sessionFrom"));
    const sessionTo = parseOptionalInt(c.req.query("sessionTo"));
    if (
      Number.isNaN(limit) ||
      Number.isNaN(start) ||
      Number.isNaN(sessionFrom) ||
      Number.isNaN(sessionTo)
    ) {
      return c.json({ error: "Numeric query parameters must be valid integers." }, 400);
    }

    const full = c.req.query("full") === "true" || c.req.query("full") === "1";
    const result = await searchSpeeches(
      {
        query: q,
        speaker: c.req.query("speaker"),
        speakerGroup: c.req.query("speakerGroup"),
        speakerPosition: c.req.query("speakerPosition"),
        house: c.req.query("house"),
        meeting: c.req.query("meeting"),
        from: c.req.query("from"),
        until: c.req.query("until"),
        sessionFrom,
        sessionTo,
        issueId: c.req.query("issueId") ?? c.req.query("issueID"),
        limit: limit ?? 10,
        start: start ?? 1,
        full,
      },
      getClientOptions(c, appOptions),
    );

    if (wantsMarkdown(c.req.header("Accept"), c.req.query("format"))) {
      return c.body(formatSpeechSearchMarkdown(result), 200, {
        "Content-Type": "text/markdown; charset=utf-8",
      });
    }
    return c.json(result);
  });

  app.get("/v1/speeches/:speechId", async (c) => {
    const { id, suffix } = splitIdSuffix(c.req.param("speechId"));
    const contextBefore = parseOptionalInt(c.req.query("contextBefore"));
    const contextAfter = parseOptionalInt(c.req.query("contextAfter"));
    const maxChars = parseOptionalInt(c.req.query("maxChars"));
    if (Number.isNaN(contextBefore) || Number.isNaN(contextAfter) || Number.isNaN(maxChars)) {
      return c.json({ error: "Numeric query parameters must be valid integers." }, 400);
    }

    const detail = await getSpeech(
      id,
      {
        contextBefore: contextBefore ?? 0,
        contextAfter: contextAfter ?? 0,
        maxChars: maxChars ?? 6000,
      },
      getClientOptions(c, appOptions),
    );

    if (wantsMarkdown(c.req.header("Accept"), c.req.query("format"), suffix)) {
      return c.body(formatSpeechDetailMarkdown(detail), 200, {
        "Content-Type": "text/markdown; charset=utf-8",
      });
    }
    return c.json(detail);
  });

  app.get("/v1/meetings", async (c) => {
    const q = c.req.query("q") ?? c.req.query("query");
    const limit = parseOptionalInt(c.req.query("limit"));
    const start = parseOptionalInt(c.req.query("start"));
    const sessionFrom = parseOptionalInt(c.req.query("sessionFrom"));
    const sessionTo = parseOptionalInt(c.req.query("sessionTo"));
    if (
      Number.isNaN(limit) ||
      Number.isNaN(start) ||
      Number.isNaN(sessionFrom) ||
      Number.isNaN(sessionTo)
    ) {
      return c.json({ error: "Numeric query parameters must be valid integers." }, 400);
    }

    const result = await searchMeetings(
      {
        query: q,
        speaker: c.req.query("speaker"),
        speakerGroup: c.req.query("speakerGroup"),
        speakerPosition: c.req.query("speakerPosition"),
        house: c.req.query("house"),
        meeting: c.req.query("meeting"),
        from: c.req.query("from"),
        until: c.req.query("until"),
        sessionFrom,
        sessionTo,
        limit: limit ?? 10,
        start: start ?? 1,
      },
      getClientOptions(c, appOptions),
    );

    if (wantsMarkdown(c.req.header("Accept"), c.req.query("format"))) {
      return c.body(formatMeetingSearchMarkdown(result), 200, {
        "Content-Type": "text/markdown; charset=utf-8",
      });
    }
    return c.json(result);
  });

  app.get("/v1/meetings/:issueId", async (c) => {
    const { id, suffix } = splitIdSuffix(c.req.param("issueId"));
    const rawMode = c.req.query("mode");
    if (rawMode && rawMode !== "toc" && rawMode !== "speeches") {
      return c.json({ error: `Invalid mode "${rawMode}". Expected "toc" or "speeches".` }, 400);
    }
    const mode = rawMode === "speeches" ? "speeches" : "toc";
    const offset = parseOptionalInt(c.req.query("offset"));
    const limit = parseOptionalInt(c.req.query("limit"));
    if (Number.isNaN(offset) || Number.isNaN(limit)) {
      return c.json({ error: "Numeric query parameters must be valid integers." }, 400);
    }

    const detail = await getMeeting(
      id,
      {
        mode,
        offset: offset ?? 0,
        limit: limit ?? (mode === "speeches" ? 10 : 30),
      },
      getClientOptions(c, appOptions),
    );

    if (wantsMarkdown(c.req.header("Accept"), c.req.query("format"), suffix)) {
      return c.body(formatMeetingDetailMarkdown(detail), 200, {
        "Content-Type": "text/markdown; charset=utf-8",
      });
    }
    return c.json(detail);
  });

  app.post("/mcp", async (c) => {
    return handleMcpPost(c.req.raw, getClientOptions(c, appOptions));
  });

  app.get("/mcp", (c) => {
    return c.json(
      {
        error: "Method Not Allowed. Send JSON-RPC 2.0 requests via POST /mcp.",
        endpoint: `https://${SERVICE_HOST}/mcp`,
        transport: "streamable-http",
      },
      405,
      { Allow: "POST, OPTIONS" },
    );
  });

  app.delete("/mcp", (c) => {
    return c.body(null, 204);
  });

  return app;
}

export default createApp();
