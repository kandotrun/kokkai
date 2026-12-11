export type HouseName = "衆議院" | "参議院" | "両院" | "両院協議会";

export interface NdlSpeechRecord {
  speechID: string;
  issueID: string;
  imageKind?: string | null;
  searchObject?: number;
  session: number;
  nameOfHouse: string;
  nameOfMeeting: string;
  issue: string;
  date: string;
  closing?: string | null;
  speechOrder: number;
  speaker: string;
  speakerYomi?: string | null;
  speakerGroup?: string | null;
  speakerPosition?: string | null;
  speakerRole?: string | null;
  speech: string;
  startPage?: number;
  createTime?: string | null;
  updateTime?: string | null;
  speechURL: string;
  meetingURL?: string | null;
  pdfURL?: string | null;
}

export interface NdlSpeechResponse {
  numberOfRecords?: number;
  numberOfReturn?: number;
  startRecord?: number;
  nextRecordPosition?: number | null;
  speechRecord?: NdlSpeechRecord[];
  message?: string;
  details?: string[];
}

export interface NdlMeetingListSpeechSummary {
  speechID: string;
  speechOrder: number;
  speaker: string;
  speechURL: string;
}

export interface NdlMeetingListRecord {
  issueID: string;
  imageKind?: string | null;
  searchObject?: number;
  session: number;
  nameOfHouse: string;
  nameOfMeeting: string;
  issue: string;
  date: string;
  closing?: string | null;
  speechRecord?: NdlMeetingListSpeechSummary[];
  meetingURL: string;
  pdfURL?: string | null;
}

export interface NdlMeetingListResponse {
  numberOfRecords?: number;
  numberOfReturn?: number;
  startRecord?: number;
  nextRecordPosition?: number | null;
  meetingRecord?: NdlMeetingListRecord[];
  message?: string;
  details?: string[];
}

export interface NdlMeetingSpeechRecord {
  speechID: string;
  speechOrder: number;
  speaker: string;
  speakerYomi?: string | null;
  speakerGroup?: string | null;
  speakerPosition?: string | null;
  speakerRole?: string | null;
  speech: string;
  startPage?: number;
  createTime?: string | null;
  updateTime?: string | null;
  speechURL: string;
}

export interface NdlMeetingRecord {
  issueID: string;
  imageKind?: string | null;
  searchObject?: number;
  session: number;
  nameOfHouse: string;
  nameOfMeeting: string;
  issue: string;
  date: string;
  closing?: string | null;
  speechRecord?: NdlMeetingSpeechRecord[];
  meetingURL: string;
  pdfURL?: string | null;
}

export interface NdlMeetingResponse {
  numberOfRecords?: number;
  numberOfReturn?: number;
  startRecord?: number;
  nextRecordPosition?: number | null;
  meetingRecord?: NdlMeetingRecord[];
  message?: string;
  details?: string[];
}

export interface SpeechSearchParams {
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
  limit?: number;
  start?: number;
  full?: boolean;
}

export interface CompactSpeechItem {
  speechID: string;
  issueID: string;
  session: number;
  nameOfHouse: string;
  nameOfMeeting: string;
  issue: string;
  date: string;
  speechOrder: number;
  speaker: string;
  speakerGroup: string | null;
  speakerPosition: string | null;
  excerpt: string;
  speechLength: number;
  speech?: string;
  speechURL: string;
  meetingURL: string | null;
  pdfURL: string | null;
}

export interface SpeechSearchResult {
  total: number;
  returned: number;
  start: number;
  nextStart: number | null;
  query: string | null;
  speeches: CompactSpeechItem[];
}

export interface ContextSpeechItem {
  speechID: string;
  speechOrder: number;
  speaker: string;
  speakerPosition: string | null;
  speakerGroup: string | null;
  speech: string;
  speechLength: number;
  truncated: boolean;
  speechURL: string;
}

export interface SpeechDetailResult {
  speechID: string;
  issueID: string;
  session: number;
  nameOfHouse: string;
  nameOfMeeting: string;
  issue: string;
  date: string;
  speechOrder: number;
  speaker: string;
  speakerYomi: string | null;
  speakerGroup: string | null;
  speakerPosition: string | null;
  speakerRole: string | null;
  speech: string;
  speechLength: number;
  truncated: boolean;
  maxChars: number;
  speechURL: string;
  meetingURL: string | null;
  pdfURL: string | null;
  contextBefore: ContextSpeechItem[];
  contextAfter: ContextSpeechItem[];
}

export interface MeetingSearchParams {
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
  limit?: number;
  start?: number;
}

export interface MeetingSummaryItem {
  issueID: string;
  session: number;
  nameOfHouse: string;
  nameOfMeeting: string;
  issue: string;
  date: string;
  closing: string | null;
  speechCount: number;
  speakers: string[];
  meetingURL: string;
  pdfURL: string | null;
}

export interface MeetingSearchResult {
  total: number;
  returned: number;
  start: number;
  nextStart: number | null;
  meetings: MeetingSummaryItem[];
}

export interface MeetingTocItem {
  speechOrder: number;
  speechID: string;
  speaker: string;
  speakerPosition: string | null;
  speakerGroup: string | null;
  speechLength: number;
  speechURL: string;
}

export interface MeetingSpeechExcerptItem {
  speechOrder: number;
  speechID: string;
  speaker: string;
  speakerPosition: string | null;
  speakerGroup: string | null;
  speechLength: number;
  excerpt: string;
  speechURL: string;
}

export interface MeetingDetailResult {
  issueID: string;
  session: number;
  nameOfHouse: string;
  nameOfMeeting: string;
  issue: string;
  date: string;
  closing: string | null;
  totalSpeeches: number;
  meetingURL: string;
  pdfURL: string | null;
  mode: "toc" | "speeches";
  offset: number;
  limit: number;
  returned: number;
  hasMore: boolean;
  nextOffset: number | null;
  items: MeetingTocItem[] | MeetingSpeechExcerptItem[];
}
