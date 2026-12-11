import { extractExcerpt, normalizeSpeechText, truncateSpeech } from "./excerpt.js";
import type {
  CompactSpeechItem,
  ContextSpeechItem,
  HouseName,
  MeetingDetailResult,
  MeetingSearchParams,
  MeetingSearchResult,
  MeetingSpeechExcerptItem,
  MeetingSummaryItem,
  MeetingTocItem,
  NdlMeetingListResponse,
  NdlMeetingRecord,
  NdlMeetingResponse,
  NdlSpeechResponse,
  SpeechDetailResult,
  SpeechSearchParams,
  SpeechSearchResult,
} from "./types.js";

export const UPSTREAM_BASE = "https://kokkai.ndl.go.jp/api";
export const USER_AGENT = "kokkai.2-38.com/1.0";

const SEARCH_CACHE_TTL = 3600;
const DETAIL_CACHE_TTL = 86400;
const CONTEXT_SPEECH_MAX_CHARS = 1500;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export class KokkaiApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "KokkaiApiError";
    this.status = status;
  }
}

export interface KokkaiClientOptions {
  fetchFn?: typeof fetch;
  waitUntil?: (promise: Promise<unknown>) => void;
  bypassCache?: boolean;
}

const HOUSE_MAP: Record<string, HouseName> = {
  "衆議院": "衆議院",
  "衆院": "衆議院",
  lower: "衆議院",
  representatives: "衆議院",
  house_of_representatives: "衆議院",
  shugiin: "衆議院",
  "参議院": "参議院",
  "参院": "参議院",
  upper: "参議院",
  councillors: "参議院",
  house_of_councillors: "参議院",
  sangiin: "参議院",
  "両院": "両院",
  both: "両院",
  joint: "両院",
  "両院協議会": "両院協議会",
  conference: "両院協議会",
};

export function normalizeHouse(input?: string | null): HouseName | undefined {
  if (input == null) return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  const mapped = HOUSE_MAP[trimmed] ?? HOUSE_MAP[trimmed.toLowerCase()];
  if (!mapped) {
    throw new KokkaiApiError(
      400,
      `Invalid house "${input}". Use one of: 衆議院 (lower), 参議院 (upper), 両院 (both), 両院協議会.`,
    );
  }
  return mapped;
}

function validateDate(value: string | undefined, field: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!DATE_RE.test(trimmed)) {
    throw new KokkaiApiError(400, `Invalid ${field} date "${value}". Expected YYYY-MM-DD.`);
  }
  return trimmed;
}

function validatePositiveInt(value: number | undefined, field: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || value < 1) {
    throw new KokkaiApiError(400, `Invalid ${field}: must be a positive integer.`);
  }
  return value;
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function getDefaultCache(): Cache | null {
  if (typeof caches !== "undefined" && caches && "default" in caches) {
    return (caches as unknown as { default: Cache }).default;
  }
  return null;
}

function isZeroRecordMessage(message?: string): boolean {
  if (!message) return false;
  return /0件|該当する.*ありません|見つかりません|records?\s*not\s*found/i.test(message);
}

async function fetchUpstreamJson<T extends { message?: string; details?: string[] }>(
  path: string,
  searchParams: URLSearchParams,
  cacheTtl: number,
  options?: KokkaiClientOptions,
): Promise<T> {
  searchParams.set("recordPacking", "json");
  const url = `${UPSTREAM_BASE}${path}?${searchParams.toString()}`;
  const cache = options?.bypassCache ? null : getDefaultCache();
  const cacheKey = cache ? new Request(url, { method: "GET" }) : null;

  if (cache && cacheKey) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        return (await cached.json()) as T;
      }
    } catch {
      // Ignore cache read failures and fall through to upstream fetch.
    }
  }

  const fetchImpl = options?.fetchFn ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new KokkaiApiError(502, `Upstream NDL Kokkai API request failed: ${detail}`);
  }

  const bodyText = await res.text();
  let data: T;
  try {
    data = JSON.parse(bodyText) as T;
  } catch {
    throw new KokkaiApiError(
      502,
      `Upstream NDL Kokkai API returned non-JSON response (HTTP ${res.status}).`,
    );
  }

  if (!res.ok) {
    if (res.status === 400 && isZeroRecordMessage(data.message)) {
      return data;
    }
    const msg = data.message
      ? `NDL Kokkai API error: ${data.message}`
      : `NDL Kokkai API returned HTTP ${res.status}.`;
    throw new KokkaiApiError(res.status >= 400 && res.status < 500 ? 400 : 502, msg);
  }

  if (data.message && !isZeroRecordMessage(data.message)) {
    throw new KokkaiApiError(400, `NDL Kokkai API error: ${data.message}`);
  }

  if (cache && cacheKey) {
    const cacheResp = new Response(bodyText, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, s-maxage=${cacheTtl}`,
      },
    });
    const putPromise = cache.put(cacheKey, cacheResp).catch(() => {});
    if (options?.waitUntil) {
      options.waitUntil(putPromise);
    } else {
      await putPromise;
    }
  }

  return data;
}

function buildFilterParams(params: {
  query?: string;
  speaker?: string;
  speakerGroup?: string;
  speakerPosition?: string;
  house?: string;
  meeting?: string;
  from?: string;
  until?: string;
  sessionFrom?: number;
  sessionTo?: number;
  issueId?: string;
}): URLSearchParams {
  const sp = new URLSearchParams();
  const query = params.query?.trim();
  const speaker = params.speaker?.trim();
  const speakerGroup = params.speakerGroup?.trim();
  const speakerPosition = params.speakerPosition?.trim();
  const house = normalizeHouse(params.house);
  const meeting = params.meeting?.trim();
  const from = validateDate(params.from, "from");
  const until = validateDate(params.until, "until");
  const sessionFrom = validatePositiveInt(params.sessionFrom, "sessionFrom");
  const sessionTo = validatePositiveInt(params.sessionTo, "sessionTo");
  const issueId = params.issueId?.trim();

  if (query) sp.set("any", query);
  if (speaker) sp.set("speaker", speaker);
  if (speakerGroup) sp.set("speakerGroup", speakerGroup);
  if (speakerPosition) sp.set("speakerPosition", speakerPosition);
  if (house) sp.set("nameOfHouse", house);
  if (meeting) sp.set("nameOfMeeting", meeting);
  if (from) sp.set("from", from);
  if (until) sp.set("until", until);
  if (sessionFrom !== undefined) sp.set("sessionFrom", String(sessionFrom));
  if (sessionTo !== undefined) sp.set("sessionTo", String(sessionTo));
  if (issueId) sp.set("issueID", issueId);

  if ([...sp.keys()].length === 0) {
    throw new KokkaiApiError(
      400,
      "At least one filter parameter is required (e.g. query, speaker, house, meeting, from, until, sessionFrom, sessionTo).",
    );
  }
  return sp;
}

export async function searchSpeeches(
  params: SpeechSearchParams,
  options?: KokkaiClientOptions,
): Promise<SpeechSearchResult> {
  const sp = buildFilterParams(params);
  const limit = clampInt(params.limit, 10, 1, 100);
  const start = clampInt(params.start, 1, 1, 100000);
  sp.set("maximumRecords", String(limit));
  sp.set("startRecord", String(start));

  const data = await fetchUpstreamJson<NdlSpeechResponse>(
    "/speech",
    sp,
    SEARCH_CACHE_TTL,
    options,
  );

  const records = Array.isArray(data.speechRecord) ? data.speechRecord : [];
  const query = params.query?.trim() || null;

  const speeches: CompactSpeechItem[] = records.map((r) => {
    const rawSpeech = r.speech ?? "";
    const normalized = normalizeSpeechText(rawSpeech);
    const item: CompactSpeechItem = {
      speechID: r.speechID,
      issueID: r.issueID,
      session: r.session,
      nameOfHouse: r.nameOfHouse,
      nameOfMeeting: r.nameOfMeeting,
      issue: r.issue,
      date: r.date,
      speechOrder: r.speechOrder,
      speaker: r.speaker,
      speakerGroup: r.speakerGroup ?? null,
      speakerPosition: r.speakerPosition ?? null,
      excerpt: extractExcerpt(rawSpeech, query ?? undefined, 220),
      speechLength: normalized.length,
      speechURL: r.speechURL,
      meetingURL: r.meetingURL ?? null,
      pdfURL: r.pdfURL ?? null,
    };
    if (params.full) {
      item.speech = normalized;
    }
    return item;
  });

  return {
    total: data.numberOfRecords ?? speeches.length,
    returned: data.numberOfReturn ?? speeches.length,
    start: data.startRecord ?? start,
    nextStart: data.nextRecordPosition ?? null,
    query,
    speeches,
  };
}

async function fetchMeetingRecordById(
  issueId: string,
  options?: KokkaiClientOptions,
): Promise<NdlMeetingRecord | null> {
  const sp = new URLSearchParams();
  sp.set("issueID", issueId);
  sp.set("maximumRecords", "1");

  const data = await fetchUpstreamJson<NdlMeetingResponse>(
    "/meeting",
    sp,
    DETAIL_CACHE_TTL,
    options,
  );
  const records = Array.isArray(data.meetingRecord) ? data.meetingRecord : [];
  return records[0] ?? null;
}

export async function getSpeech(
  speechId: string,
  params?: {
    contextBefore?: number;
    contextAfter?: number;
    maxChars?: number;
  },
  options?: KokkaiClientOptions,
): Promise<SpeechDetailResult> {
  const trimmedId = speechId.trim();
  if (!trimmedId) {
    throw new KokkaiApiError(400, "speech_id is required.");
  }

  const contextBeforeCount = clampInt(params?.contextBefore, 0, 0, 2);
  const contextAfterCount = clampInt(params?.contextAfter, 0, 0, 2);
  const maxChars = clampInt(params?.maxChars, 6000, 200, 20000);

  const sp = new URLSearchParams();
  sp.set("speechID", trimmedId);
  sp.set("maximumRecords", "1");

  const data = await fetchUpstreamJson<NdlSpeechResponse>(
    "/speech",
    sp,
    DETAIL_CACHE_TTL,
    options,
  );
  const record = Array.isArray(data.speechRecord) ? data.speechRecord[0] : undefined;
  if (!record) {
    throw new KokkaiApiError(404, `Speech not found: ${trimmedId}`);
  }

  const { text, truncated, originalLength } = truncateSpeech(record.speech ?? "", maxChars);

  let contextBefore: ContextSpeechItem[] = [];
  let contextAfter: ContextSpeechItem[] = [];

  if ((contextBeforeCount > 0 || contextAfterCount > 0) && record.issueID) {
    const meeting = await fetchMeetingRecordById(record.issueID, options);
    const allSpeeches = Array.isArray(meeting?.speechRecord) ? meeting.speechRecord : [];
    const idx = allSpeeches.findIndex(
      (s) => s.speechID === record.speechID || s.speechOrder === record.speechOrder,
    );
    if (idx !== -1) {
      const toContextItem = (s: (typeof allSpeeches)[number]): ContextSpeechItem => {
        const t = truncateSpeech(s.speech ?? "", CONTEXT_SPEECH_MAX_CHARS);
        return {
          speechID: s.speechID,
          speechOrder: s.speechOrder,
          speaker: s.speaker,
          speakerPosition: s.speakerPosition ?? null,
          speakerGroup: s.speakerGroup ?? null,
          speech: t.text,
          speechLength: t.originalLength,
          truncated: t.truncated,
          speechURL: s.speechURL,
        };
      };
      if (contextBeforeCount > 0) {
        const startIdx = Math.max(0, idx - contextBeforeCount);
        contextBefore = allSpeeches.slice(startIdx, idx).map(toContextItem);
      }
      if (contextAfterCount > 0) {
        contextAfter = allSpeeches
          .slice(idx + 1, idx + 1 + contextAfterCount)
          .map(toContextItem);
      }
    }
  }

  return {
    speechID: record.speechID,
    issueID: record.issueID,
    session: record.session,
    nameOfHouse: record.nameOfHouse,
    nameOfMeeting: record.nameOfMeeting,
    issue: record.issue,
    date: record.date,
    speechOrder: record.speechOrder,
    speaker: record.speaker,
    speakerYomi: record.speakerYomi ?? null,
    speakerGroup: record.speakerGroup ?? null,
    speakerPosition: record.speakerPosition ?? null,
    speakerRole: record.speakerRole ?? null,
    speech: text,
    speechLength: originalLength,
    truncated,
    maxChars,
    speechURL: record.speechURL,
    meetingURL: record.meetingURL ?? null,
    pdfURL: record.pdfURL ?? null,
    contextBefore,
    contextAfter,
  };
}

export async function searchMeetings(
  params: MeetingSearchParams,
  options?: KokkaiClientOptions,
): Promise<MeetingSearchResult> {
  const sp = buildFilterParams(params);
  const limit = clampInt(params.limit, 10, 1, 100);
  const start = clampInt(params.start, 1, 1, 100000);
  sp.set("maximumRecords", String(limit));
  sp.set("startRecord", String(start));

  const data = await fetchUpstreamJson<NdlMeetingListResponse>(
    "/meeting_list",
    sp,
    SEARCH_CACHE_TTL,
    options,
  );

  const records = Array.isArray(data.meetingRecord) ? data.meetingRecord : [];
  const meetings: MeetingSummaryItem[] = records.map((m) => {
    const speechList = Array.isArray(m.speechRecord) ? m.speechRecord : [];
    const uniqueSpeakers: string[] = [];
    const seen = new Set<string>();
    for (const s of speechList) {
      if (!s.speaker || s.speaker === "会議録情報" || seen.has(s.speaker)) continue;
      seen.add(s.speaker);
      uniqueSpeakers.push(s.speaker);
      if (uniqueSpeakers.length >= 8) break;
    }
    return {
      issueID: m.issueID,
      session: m.session,
      nameOfHouse: m.nameOfHouse,
      nameOfMeeting: m.nameOfMeeting,
      issue: m.issue,
      date: m.date,
      closing: m.closing ?? null,
      speechCount: speechList.length,
      speakers: uniqueSpeakers,
      meetingURL: m.meetingURL,
      pdfURL: m.pdfURL ?? null,
    };
  });

  return {
    total: data.numberOfRecords ?? meetings.length,
    returned: data.numberOfReturn ?? meetings.length,
    start: data.startRecord ?? start,
    nextStart: data.nextRecordPosition ?? null,
    meetings,
  };
}

export async function getMeeting(
  issueId: string,
  params?: {
    mode?: "toc" | "speeches";
    offset?: number;
    limit?: number;
  },
  options?: KokkaiClientOptions,
): Promise<MeetingDetailResult> {
  const trimmedId = issueId.trim();
  if (!trimmedId) {
    throw new KokkaiApiError(400, "issue_id is required.");
  }

  const mode = params?.mode === "speeches" ? "speeches" : "toc";
  const offset = clampInt(params?.offset, 0, 0, 100000);
  const limit =
    mode === "speeches"
      ? clampInt(params?.limit, 10, 1, 20)
      : clampInt(params?.limit, 30, 1, 100);

  const meeting = await fetchMeetingRecordById(trimmedId, options);
  if (!meeting) {
    throw new KokkaiApiError(404, `Meeting not found: ${trimmedId}`);
  }

  const allSpeeches = Array.isArray(meeting.speechRecord) ? meeting.speechRecord : [];
  const slice = allSpeeches.slice(offset, offset + limit);
  const hasMore = offset + slice.length < allSpeeches.length;
  const nextOffset = hasMore ? offset + slice.length : null;

  const items: MeetingTocItem[] | MeetingSpeechExcerptItem[] =
    mode === "toc"
      ? slice.map((s) => ({
          speechOrder: s.speechOrder,
          speechID: s.speechID,
          speaker: s.speaker,
          speakerPosition: s.speakerPosition ?? null,
          speakerGroup: s.speakerGroup ?? null,
          speechLength: normalizeSpeechText(s.speech ?? "").length,
          speechURL: s.speechURL,
        }))
      : slice.map((s) => ({
          speechOrder: s.speechOrder,
          speechID: s.speechID,
          speaker: s.speaker,
          speakerPosition: s.speakerPosition ?? null,
          speakerGroup: s.speakerGroup ?? null,
          speechLength: normalizeSpeechText(s.speech ?? "").length,
          excerpt: extractExcerpt(s.speech ?? "", undefined, 300),
          speechURL: s.speechURL,
        }));

  return {
    issueID: meeting.issueID,
    session: meeting.session,
    nameOfHouse: meeting.nameOfHouse,
    nameOfMeeting: meeting.nameOfMeeting,
    issue: meeting.issue,
    date: meeting.date,
    closing: meeting.closing ?? null,
    totalSpeeches: allSpeeches.length,
    meetingURL: meeting.meetingURL,
    pdfURL: meeting.pdfURL ?? null,
    mode,
    offset,
    limit,
    returned: slice.length,
    hasMore,
    nextOffset,
    items,
  };
}
