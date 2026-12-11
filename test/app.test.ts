import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/index.js";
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

describe("REST API & discovery routes", () => {
  it("serves Japanese HTML docs on GET / and JSON directory with Accept: application/json", async () => {
    const app = buildTestApp();
    const htmlRes = await app.request("/");
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get("content-type")).toContain("text/html");
    const html = await htmlRes.text();
    expect(html).toContain("kokkai.2-38.com");
    expect(html).toContain("Skills over MCP (SEP-2640)");
    expect(html).toContain("npx skills add kandotrun/kokkai");
    expect(html).toContain("AIエージェントにそのまま貼る導入プロンプト");

    const jsonRes = await app.request("/", { headers: { Accept: "application/json" } });
    expect(jsonRes.status).toBe(200);
    const json = (await jsonRes.json()) as Record<string, unknown>;
    expect(json.service).toBe("kokkai.2-38.com");
    expect(json.endpoints).toBeTruthy();
  });

  it("serves /health with service and upstream info", async () => {
    const app = buildTestApp();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      service: "kokkai.2-38.com",
      upstream: "https://kokkai.ndl.go.jp/api",
    });
  });

  it("serves exact skills/kokkai-mcp/SKILL.md bytes on /skill.md and /SKILL.md", async () => {
    const app = buildTestApp();
    const expected = readFileSync(resolve(process.cwd(), "skills/kokkai-mcp/SKILL.md"), "utf8");

    for (const path of ["/skill.md", "/SKILL.md"]) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
      expect(await res.text()).toBe(expected);
    }
  });

  it("serves /.well-known/mcp.json with SEP-2640 fields", async () => {
    const app = buildTestApp();
    const res = await app.request("/.well-known/mcp.json");
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      endpoint: "https://kokkai.2-38.com/mcp",
      transport: "streamable-http",
      auth: "none",
      readOnly: true,
      extensions: ["io.modelcontextprotocol/skills"],
      skills: [
        {
          name: "kokkai-mcp",
          uri: "skill://kokkai-mcp/SKILL.md",
          url: "https://kokkai.2-38.com/skill.md",
        },
      ],
      repository: "https://github.com/kandotrun/kokkai",
      tools: ["search_speeches", "get_speech", "search_meetings", "get_meeting"],
    });
  });

  it("sets open CORS headers including MCP headers", async () => {
    const app = buildTestApp();
    const res = await app.request("/mcp", {
      method: "OPTIONS",
      headers: {
        Origin: "https://example.com",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, Mcp-Session-Id, MCP-Protocol-Version",
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-headers")).toContain("Mcp-Session-Id");
    expect(res.headers.get("access-control-allow-headers")).toContain("MCP-Protocol-Version");
  });

  it("supports /v1/speeches in JSON and Markdown", async () => {
    const app = buildTestApp();
    const jsonRes = await app.request("/v1/speeches?q=%E4%BA%BA%E5%B7%A5%E7%9F%A5%E8%83%BD&house=upper&limit=5");
    expect(jsonRes.status).toBe(200);
    const data = (await jsonRes.json()) as { speeches: Array<{ speechID: string; speech?: string }> };
    expect(data.speeches[0]!.speechID).toBe(SAMPLE_SPEECH_ID);
    expect(data.speeches[0]!.speech).toBeUndefined();

    const fullRes = await app.request("/v1/speeches?q=%E4%BA%BA%E5%B7%A5%E7%9F%A5%E8%83%BD&full=true");
    const fullData = (await fullRes.json()) as { speeches: Array<{ speech?: string }> };
    expect(fullData.speeches[0]!.speech).toContain("小泉進次郎");

    const mdRes = await app.request("/v1/speeches?q=%E4%BA%BA%E5%B7%A5%E7%9F%A5%E8%83%BD&format=md");
    expect(mdRes.status).toBe(200);
    expect(mdRes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    const md = await mdRes.text();
    expect(md).toContain("# 発言検索結果");
    expect(md).toContain(SAMPLE_SPEECH_ID);
  });

  it("supports /v1/speeches/:speechId in JSON, .md suffix, Accept: text/markdown, and context params", async () => {
    const app = buildTestApp();
    const mdRes = await app.request(
      `/v1/speeches/${SAMPLE_SPEECH_ID}.md?contextBefore=1&contextAfter=1`,
    );
    expect(mdRes.status).toBe(200);
    expect(mdRes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    const md = await mdRes.text();
    expect(md).toContain("## 前の発言");
    expect(md).toContain("## 発言本文");
    expect(md).toContain("## 後の発言");
    expect(md).toContain("山中委員");

    const acceptMd = await app.request(`/v1/speeches/${SAMPLE_SPEECH_ID}`, {
      headers: { Accept: "text/markdown" },
    });
    expect(acceptMd.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
  });

  it("supports /v1/meetings and /v1/meetings/:issueId in JSON and Markdown", async () => {
    const app = buildTestApp();
    const listRes = await app.request("/v1/meetings?q=%E4%BA%BA%E5%B7%A5%E7%9F%A5%E8%83%BD&limit=5");
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { meetings: Array<{ issueID: string }> };
    expect(listJson.meetings[0]!.issueID).toBe(SAMPLE_ISSUE_ID);

    const tocRes = await app.request(`/v1/meetings/${SAMPLE_ISSUE_ID}.md?mode=toc&offset=0&limit=3`);
    expect(tocRes.status).toBe(200);
    expect(tocRes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    const tocMd = await tocRes.text();
    expect(tocMd).toContain(`issueID: \`${SAMPLE_ISSUE_ID}\``);
    expect(tocMd).toContain("#138 小泉進次郎 (防衛大臣)");
    expect(tocMd).toContain("offset=3&limit=3");

    const badMode = await app.request(`/v1/meetings/${SAMPLE_ISSUE_ID}?mode=invalid`);
    expect(badMode.status).toBe(400);
  });
});
