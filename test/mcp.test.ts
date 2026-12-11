import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/index.js";
import { SKILL_MARKDOWN, SKILL_URI } from "../src/skill.js";
import {
  createMockFetch,
  jsonResponse,
  SAMPLE_ISSUE_ID,
  SAMPLE_MEETING_LIST_RESPONSE,
  SAMPLE_MEETING_RESPONSE,
  SAMPLE_SPEECH_ID,
  SAMPLE_SPEECH_RECORD,
  SAMPLE_SPEECH_SEARCH_RESPONSE,
} from "./fixtures.js";

function buildTestApp() {
  const fetchFn = createMockFetch((url) => {
    if (url.pathname === "/api/speech") {
      if (url.searchParams.get("speechID")) {
        return jsonResponse({
          numberOfRecords: 1,
          numberOfReturn: 1,
          startRecord: 1,
          nextRecordPosition: null,
          speechRecord: [SAMPLE_SPEECH_RECORD],
        });
      }
      return jsonResponse(SAMPLE_SPEECH_SEARCH_RESPONSE);
    }
    if (url.pathname === "/api/meeting_list") {
      return jsonResponse(SAMPLE_MEETING_LIST_RESPONSE);
    }
    if (url.pathname === "/api/meeting") {
      return jsonResponse(SAMPLE_MEETING_RESPONSE);
    }
    return jsonResponse({ message: "Not found" }, 404);
  });
  return createApp({ fetchFn, bypassCache: true });
}

async function rpc(
  app: ReturnType<typeof createApp>,
  method: string,
  params?: Record<string, unknown>,
  accept = "application/json, text/event-stream",
) {
  const res = await app.request("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: accept,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return { status: res.status, headers: res.headers, json: (await res.json()) as Record<string, any> };
}

describe("MCP server & SEP-2640 Skills over MCP", () => {
  it("keeps src/skill.ts byte-for-byte identical to skills/kokkai-mcp/SKILL.md", () => {
    const fileContent = readFileSync(resolve(process.cwd(), "skills/kokkai-mcp/SKILL.md"), "utf8");
    expect(SKILL_MARKDOWN).toBe(fileContent);
  });

  it("handles initialize with SEP-2640 extension capability and concise instructions", async () => {
    const app = buildTestApp();
    const { status, json } = await rpc(
      app,
      "initialize",
      { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "vitest", version: "1" } },
      "application/json",
    );
    expect(status).toBe(200);
    expect(json.result.protocolVersion).toBe("2025-03-26");
    expect(json.result.capabilities).toEqual({
      tools: {},
      resources: {},
      extensions: { "io.modelcontextprotocol/skills": {} },
    });
    expect(json.result.instructions).toContain(SKILL_URI);
  });

  it("returns 202 for notifications/initialized and supports server/discover + ping", async () => {
    const app = buildTestApp();
    const notifRes = await app.request("/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    });
    expect(notifRes.status).toBe(202);

    const discover = await rpc(app, "server/discover", {});
    expect(discover.status).toBe(200);
    expect(discover.json.result.capabilities.extensions["io.modelcontextprotocol/skills"]).toEqual({});
    expect(discover.json.result.cacheScope).toBe("public");

    const ping = await rpc(app, "ping", {});
    expect(ping.json.result).toEqual({});
  });

  it("serves skills/list, skills/get, resources/list, resources/read with exact SHA-256 & byteLength", async () => {
    const app = buildTestApp();
    const diskBytes = readFileSync(resolve(process.cwd(), "skills/kokkai-mcp/SKILL.md"));
    const expectedDigest = `sha256:${createHash("sha256").update(diskBytes).digest("hex")}`;
    const expectedSize = diskBytes.byteLength;

    const list = await rpc(app, "skills/list", {});
    expect(list.status).toBe(200);
    expect(list.json.result.resultType).toBe("complete");
    expect(list.json.result.cacheScope).toBe("public");
    expect(list.json.result.ttlMs).toBeGreaterThan(0);
    expect(list.json.result.skills).toHaveLength(1);
    expect(list.json.result.skills[0].uri).toBe(SKILL_URI);
    expect(list.json.result.skills[0].resources[0]).toEqual({
      uri: SKILL_URI,
      digest: expectedDigest,
      size: expectedSize,
    });

    const getOk = await rpc(app, "skills/get", { uri: SKILL_URI });
    expect(getOk.json.result.resultType).toBe("complete");
    expect(getOk.json.result.skill.resources[0].digest).toBe(expectedDigest);

    const getMissing = await rpc(app, "skills/get", { uri: "skill://missing/SKILL.md" });
    expect(getMissing.json.error.code).toBe(-32002);

    const getInvalid = await rpc(app, "skills/get", {});
    expect(getInvalid.json.error.code).toBe(-32602);

    const resList = await rpc(app, "resources/list", {});
    expect(resList.json.result.resources[0]).toMatchObject({
      uri: SKILL_URI,
      name: "kokkai-mcp",
      mimeType: "text/markdown",
    });

    const resRead = await rpc(app, "resources/read", { uri: SKILL_URI });
    expect(resRead.json.result.contents[0].text).toBe(diskBytes.toString("utf8"));

    const resMissing = await rpc(app, "resources/read", { uri: "skill://missing/SKILL.md" });
    expect(resMissing.json.error.code).toBe(-32002);
  });

  it("keeps tools/list total JSON length <= 1,800 chars across all 4 read-only tools", async () => {
    const app = buildTestApp();
    const { status, json } = await rpc(app, "tools/list", {});
    expect(status).toBe(200);
    const tools = json.result.tools as Array<Record<string, any>>;
    expect(tools.map((t) => t.name)).toEqual([
      "search_speeches",
      "get_speech",
      "search_meetings",
      "get_meeting",
    ]);

    for (const t of tools) {
      expect(t.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
    }

    const serializedResult = JSON.stringify(json.result);
    const serializedEnvelope = JSON.stringify(json);
    expect(serializedResult.length).toBeLessThanOrEqual(1800);
    expect(serializedEnvelope.length).toBeLessThanOrEqual(1800);
  });

  it("executes all 4 MCP tools returning compact Markdown only (no structuredContent)", async () => {
    const app = buildTestApp();

    const s1 = await rpc(app, "tools/call", {
      name: "search_speeches",
      arguments: { query: "人工知能", house: "upper", limit: 5 },
    });
    expect(s1.json.result.isError).toBeUndefined();
    expect(s1.json.result.structuredContent).toBeUndefined();
    expect(s1.json.result.content).toHaveLength(1);
    expect(s1.json.result.content[0].text).toContain(SAMPLE_SPEECH_ID);
    expect(s1.json.result.content[0].text).toContain("人工知能");

    const s2 = await rpc(app, "tools/call", {
      name: "get_speech",
      arguments: { speech_id: SAMPLE_SPEECH_ID, context_before: 1, context_after: 1 },
    });
    expect(s2.json.result.structuredContent).toBeUndefined();
    expect(s2.json.result.content[0].text).toContain("## 前の発言");
    expect(s2.json.result.content[0].text).toContain("## 発言本文");
    expect(s2.json.result.content[0].text).toContain("## 後の発言");

    const s3 = await rpc(app, "tools/call", {
      name: "search_meetings",
      arguments: { query: "人工知能", limit: 5 },
    });
    expect(s3.json.result.structuredContent).toBeUndefined();
    expect(s3.json.result.content[0].text).toContain(SAMPLE_ISSUE_ID);

    const s4 = await rpc(app, "tools/call", {
      name: "get_meeting",
      arguments: { issue_id: SAMPLE_ISSUE_ID, mode: "toc", offset: 0, limit: 30 },
    });
    expect(s4.json.result.structuredContent).toBeUndefined();
    expect(s4.json.result.content[0].text).toContain("#138 小泉進次郎 (防衛大臣)");
  });

  it("returns tool isError=true when filters are missing or params invalid", async () => {
    const app = buildTestApp();
    const res = await rpc(app, "tools/call", { name: "search_speeches", arguments: {} });
    expect(res.json.result.isError).toBe(true);
    expect(res.json.result.content[0].text).toContain("At least one filter parameter");
  });
});
