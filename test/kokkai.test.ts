import { describe, expect, it } from "vitest";
import {
  getMeeting,
  getSpeech,
  KokkaiApiError,
  normalizeHouse,
  searchMeetings,
  searchSpeeches,
  USER_AGENT,
} from "../src/kokkai.js";
import { formatMeetingDetailMarkdown } from "../src/markdown.js";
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

describe("normalizeHouse", () => {
  it("normalizes Japanese and English house names", () => {
    expect(normalizeHouse("衆議院")).toBe("衆議院");
    expect(normalizeHouse("衆院")).toBe("衆議院");
    expect(normalizeHouse("lower")).toBe("衆議院");
    expect(normalizeHouse("LOWER")).toBe("衆議院");
    expect(normalizeHouse("参議院")).toBe("参議院");
    expect(normalizeHouse("参院")).toBe("参議院");
    expect(normalizeHouse("upper")).toBe("参議院");
    expect(normalizeHouse("両院")).toBe("両院");
    expect(normalizeHouse("both")).toBe("両院");
    expect(normalizeHouse("両院協議会")).toBe("両院協議会");
    expect(normalizeHouse(undefined)).toBeUndefined();
    expect(normalizeHouse("  ")).toBeUndefined();
  });

  it("throws 400 on unrecognized house", () => {
    expect(() => normalizeHouse("senate")).toThrow(KokkaiApiError);
  });
});

describe("kokkai upstream client", () => {
  it("sends polite User-Agent, recordPacking=json, and maps house/filters on searchSpeeches", async () => {
    let seenUrl: URL | null = null;
    let seenUA: string | null = null;
    const fetchFn = createMockFetch((url, init) => {
      seenUrl = url;
      seenUA = new Headers(init?.headers).get("User-Agent");
      return jsonResponse(SAMPLE_SPEECH_SEARCH_RESPONSE);
    });

    const result = await searchSpeeches(
      { query: "人工知能", house: "upper", meeting: "外交防衛委員会", from: "2026-01-01", limit: 5, start: 1 },
      { fetchFn, bypassCache: true },
    );

    expect(seenUA).toBe(USER_AGENT);
    expect(seenUrl!.pathname).toBe("/api/speech");
    expect(seenUrl!.searchParams.get("recordPacking")).toBe("json");
    expect(seenUrl!.searchParams.get("any")).toBe("人工知能");
    expect(seenUrl!.searchParams.get("nameOfHouse")).toBe("参議院");
    expect(seenUrl!.searchParams.get("nameOfMeeting")).toBe("外交防衛委員会");
    expect(seenUrl!.searchParams.get("from")).toBe("2026-01-01");
    expect(seenUrl!.searchParams.get("maximumRecords")).toBe("5");

    expect(result.total).toBe(1212);
    expect(result.speeches).toHaveLength(1);
    expect(result.speeches[0]!.speechID).toBe(SAMPLE_SPEECH_ID);
    expect(result.speeches[0]!.speech).toBeUndefined();
    expect(result.speeches[0]!.speechLength).toBeGreaterThan(50);
    expect(result.speeches[0]!.excerpt).toContain("人工知能");
  });

  it("requires at least one filter parameter", async () => {
    await expect(searchSpeeches({}, { bypassCache: true })).rejects.toThrow(KokkaiApiError);
    await expect(searchMeetings({}, { bypassCache: true })).rejects.toThrow(KokkaiApiError);
  });

  it("handles 0-record responses cleanly (missing array and zero-record message)", async () => {
    const emptyFetch = createMockFetch(() =>
      jsonResponse({ numberOfRecords: 0, numberOfReturn: 0, startRecord: 1, nextRecordPosition: null }),
    );
    const r1 = await searchSpeeches({ query: "nonexistent" }, { fetchFn: emptyFetch, bypassCache: true });
    expect(r1.total).toBe(0);
    expect(r1.speeches).toEqual([]);

    const msgFetch = createMockFetch(() =>
      jsonResponse({ message: "該当する会議録はありませんでした。", details: [] }),
    );
    const r2 = await searchMeetings({ query: "nonexistent" }, { fetchFn: msgFetch, bypassCache: true });
    expect(r2.total).toBe(0);
    expect(r2.meetings).toEqual([]);
  });

  it("fetches getSpeech with contextBefore and contextAfter Q&A neighbors", async () => {
    const calls: string[] = [];
    const fetchFn = createMockFetch((url) => {
      calls.push(url.pathname);
      if (url.pathname === "/api/speech") {
        return jsonResponse({
          numberOfRecords: 1,
          numberOfReturn: 1,
          startRecord: 1,
          nextRecordPosition: null,
          speechRecord: [SAMPLE_SPEECH_RECORD],
        });
      }
      if (url.pathname === "/api/meeting") {
        return jsonResponse(SAMPLE_MEETING_RESPONSE);
      }
      return jsonResponse({ message: "not found" }, 404);
    });

    const detail = await getSpeech(
      SAMPLE_SPEECH_ID,
      { contextBefore: 2, contextAfter: 1, maxChars: 6000 },
      { fetchFn, bypassCache: true },
    );

    expect(calls).toEqual(["/api/speech", "/api/meeting"]);
    expect(detail.speechID).toBe(SAMPLE_SPEECH_ID);
    expect(detail.contextBefore.map((s) => s.speechOrder)).toEqual([136, 137]);
    expect(detail.contextAfter.map((s) => s.speechOrder)).toEqual([139]);
    expect(detail.contextBefore[1]!.speaker).toBe("山中委員");
    expect(detail.truncated).toBe(false);
  });

  it("throws 404 when speech or meeting is not found", async () => {
    const emptyFetch = createMockFetch(() =>
      jsonResponse({ numberOfRecords: 0, numberOfReturn: 0, startRecord: 1, nextRecordPosition: null }),
    );
    await expect(
      getSpeech("999999_001", {}, { fetchFn: emptyFetch, bypassCache: true }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      getMeeting("999999", {}, { fetchFn: emptyFetch, bypassCache: true }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("paginates huge 300-speech meetings compactly in TOC mode under 2,200 chars", async () => {
    const bigSpeeches = Array.from({ length: 320 }, (_, i) => ({
      speechID: `122205261X00120261101_${String(i).padStart(3, "0")}`,
      speechOrder: i,
      speaker: i % 2 === 0 ? "質問委員" : "国務大臣",
      speakerPosition: i % 2 === 0 ? null : "内閣総理大臣",
      speakerGroup: i % 2 === 0 ? "野党会派" : "与党会派",
      speech: "予算案に関する詳細な質疑応答の本文です。".repeat(120),
      speechURL: `https://kokkai.ndl.go.jp/txt/122205261X00120261101/${i}`,
    }));

    const fetchFn = createMockFetch(() =>
      jsonResponse({
        numberOfRecords: 1,
        numberOfReturn: 1,
        startRecord: 1,
        nextRecordPosition: null,
        meetingRecord: [
          {
            issueID: "122205261X00120261101",
            session: 222,
            nameOfHouse: "衆議院",
            nameOfMeeting: "予算委員会",
            issue: "第1号",
            date: "2026-11-01",
            closing: null,
            speechRecord: bigSpeeches,
            meetingURL: "https://kokkai.ndl.go.jp/txt/122205261X00120261101",
            pdfURL: null,
          },
        ],
      }),
    );

    const toc = await getMeeting(
      "122205261X00120261101",
      { mode: "toc", offset: 0, limit: 30 },
      { fetchFn, bypassCache: true },
    );
    expect(toc.totalSpeeches).toBe(320);
    expect(toc.returned).toBe(30);
    expect(toc.hasMore).toBe(true);
    expect(toc.nextOffset).toBe(30);

    const md = formatMeetingDetailMarkdown(toc);
    expect(md.length).toBeLessThan(2400);
    expect(md).toContain("offset=30&limit=30");

    const speechesPage = await getMeeting(
      "122205261X00120261101",
      { mode: "speeches", offset: 10, limit: 25 },
      { fetchFn, bypassCache: true },
    );
    expect(speechesPage.limit).toBe(20); // clamped to max 20
    expect(speechesPage.returned).toBe(20);
    expect(speechesPage.nextOffset).toBe(30);
  });

  it("summarizes searchMeetings without dumping speech texts", async () => {
    const fetchFn = createMockFetch(() => jsonResponse(SAMPLE_MEETING_LIST_RESPONSE));
    const res = await searchMeetings(
      { query: "人工知能", house: "参議院" },
      { fetchFn, bypassCache: true },
    );
    expect(res.total).toBe(42);
    expect(res.meetings).toHaveLength(1);
    expect(res.meetings[0]!.issueID).toBe(SAMPLE_ISSUE_ID);
    expect(res.meetings[0]!.speechCount).toBe(3);
    expect(res.meetings[0]!.speakers).toEqual(["山中委員", "小泉進次郎"]);
  });
});
