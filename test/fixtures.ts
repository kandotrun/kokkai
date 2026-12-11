import type {
  NdlMeetingListResponse,
  NdlMeetingResponse,
  NdlMeetingSpeechRecord,
  NdlSpeechRecord,
  NdlSpeechResponse,
} from "../src/types.js";

export const SAMPLE_SPEECH_ID = "122213950X00520261119_138";
export const SAMPLE_ISSUE_ID = "122213950X00520261119";

export const SAMPLE_SPEECH_RECORD: NdlSpeechRecord = {
  speechID: SAMPLE_SPEECH_ID,
  issueID: SAMPLE_ISSUE_ID,
  imageKind: "会議録",
  searchObject: 138,
  session: 222,
  nameOfHouse: "参議院",
  nameOfMeeting: "外交防衛委員会",
  issue: "第5号",
  date: "2026-11-19",
  closing: null,
  speechOrder: 138,
  speaker: "小泉進次郎",
  speakerYomi: "こいずみしんじろう",
  speakerGroup: "自由民主党・無所属の会",
  speakerPosition: "防衛大臣",
  speakerRole: null,
  speech:
    "○国務大臣（小泉進次郎君）　今、山中委員が述べていただいたとおり、\r\n" +
    "　ＡＩをめぐる技術開発と実装はかつてない速さで進んでいます。\r\n" +
    "　大量のデータを活用して意思決定を支援するなど、防衛の在り方そのものを変えつつある一方、人工知能を悪用したサイバー攻撃への対処も急務となっています。",
  startPage: 0,
  speechURL: "https://kokkai.ndl.go.jp/txt/122213950X00520261119/138",
  meetingURL: "https://kokkai.ndl.go.jp/txt/122213950X00520261119",
  pdfURL: "https://kokkai.ndl.go.jp/img/122213950X00520261119",
};

export const SAMPLE_SPEECH_SEARCH_RESPONSE: NdlSpeechResponse = {
  numberOfRecords: 1212,
  numberOfReturn: 1,
  startRecord: 1,
  nextRecordPosition: 2,
  speechRecord: [SAMPLE_SPEECH_RECORD],
};

export const SAMPLE_MEETING_SPEECHES: NdlMeetingSpeechRecord[] = [
  {
    speechID: `${SAMPLE_ISSUE_ID}_136`,
    speechOrder: 136,
    speaker: "委員長",
    speakerPosition: "委員長",
    speakerGroup: null,
    speech: "○委員長　次に、山中委員の質疑を行います。",
    speechURL: `https://kokkai.ndl.go.jp/txt/${SAMPLE_ISSUE_ID}/136`,
  },
  {
    speechID: `${SAMPLE_ISSUE_ID}_137`,
    speechOrder: 137,
    speaker: "山中委員",
    speakerPosition: null,
    speakerGroup: "立憲民主・社民",
    speech: "○山中委員　防衛省におけるＡＩ活用の基本方針と安全管理について大臣の見解を伺います。",
    speechURL: `https://kokkai.ndl.go.jp/txt/${SAMPLE_ISSUE_ID}/137`,
  },
  {
    speechID: SAMPLE_SPEECH_ID,
    speechOrder: 138,
    speaker: "小泉進次郎",
    speakerPosition: "防衛大臣",
    speakerGroup: "自由民主党・無所属の会",
    speech: SAMPLE_SPEECH_RECORD.speech,
    speechURL: SAMPLE_SPEECH_RECORD.speechURL,
  },
  {
    speechID: `${SAMPLE_ISSUE_ID}_139`,
    speechOrder: 139,
    speaker: "山中委員",
    speakerPosition: null,
    speakerGroup: "立憲民主・社民",
    speech: "○山中委員　ありがとうございます。続けて人的関与の原則についても確認します。",
    speechURL: `https://kokkai.ndl.go.jp/txt/${SAMPLE_ISSUE_ID}/139`,
  },
  {
    speechID: `${SAMPLE_ISSUE_ID}_140`,
    speechOrder: 140,
    speaker: "政府参考人",
    speakerPosition: "防衛政策局長",
    speakerGroup: null,
    speech: "○政府参考人　最終的な判断は必ず人間が行う原則を堅持しております。",
    speechURL: `https://kokkai.ndl.go.jp/txt/${SAMPLE_ISSUE_ID}/140`,
  },
];

export const SAMPLE_MEETING_RESPONSE: NdlMeetingResponse = {
  numberOfRecords: 1,
  numberOfReturn: 1,
  startRecord: 1,
  nextRecordPosition: null,
  meetingRecord: [
    {
      issueID: SAMPLE_ISSUE_ID,
      imageKind: "会議録",
      session: 222,
      nameOfHouse: "参議院",
      nameOfMeeting: "外交防衛委員会",
      issue: "第5号",
      date: "2026-11-19",
      closing: null,
      speechRecord: SAMPLE_MEETING_SPEECHES,
      meetingURL: `https://kokkai.ndl.go.jp/txt/${SAMPLE_ISSUE_ID}`,
      pdfURL: `https://kokkai.ndl.go.jp/img/${SAMPLE_ISSUE_ID}`,
    },
  ],
};

export const SAMPLE_MEETING_LIST_RESPONSE: NdlMeetingListResponse = {
  numberOfRecords: 42,
  numberOfReturn: 1,
  startRecord: 1,
  nextRecordPosition: 2,
  meetingRecord: [
    {
      issueID: SAMPLE_ISSUE_ID,
      imageKind: "会議録",
      session: 222,
      nameOfHouse: "参議院",
      nameOfMeeting: "外交防衛委員会",
      issue: "第5号",
      date: "2026-11-19",
      closing: null,
      speechRecord: [
        {
          speechID: `${SAMPLE_ISSUE_ID}_000`,
          speechOrder: 0,
          speaker: "会議録情報",
          speechURL: `https://kokkai.ndl.go.jp/txt/${SAMPLE_ISSUE_ID}/0`,
        },
        {
          speechID: `${SAMPLE_ISSUE_ID}_137`,
          speechOrder: 137,
          speaker: "山中委員",
          speechURL: `https://kokkai.ndl.go.jp/txt/${SAMPLE_ISSUE_ID}/137`,
        },
        {
          speechID: SAMPLE_SPEECH_ID,
          speechOrder: 138,
          speaker: "小泉進次郎",
          speechURL: SAMPLE_SPEECH_RECORD.speechURL,
        },
      ],
      meetingURL: `https://kokkai.ndl.go.jp/txt/${SAMPLE_ISSUE_ID}`,
      pdfURL: `https://kokkai.ndl.go.jp/img/${SAMPLE_ISSUE_ID}`,
    },
  ],
};

export function createMockFetch(
  handlers: (url: URL, init?: RequestInit) => Response | Promise<Response>,
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return handlers(new URL(rawUrl), init);
  }) as typeof fetch;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
