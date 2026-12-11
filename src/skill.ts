export const SKILL_NAME = "kokkai-mcp";
export const SKILL_URI = "skill://kokkai-mcp/SKILL.md";
export const SKILL_HTTP_URL = "https://kokkai.2-38.com/skill.md";
export const SKILL_TTL_MS = 3_600_000;
export const SKILL_CACHE_SCOPE = "public";

export const SKILL_FRONTMATTER = {
  name: SKILL_NAME,
  description:
    "Search and read Japanese National Diet minutes (NDL Kokkai API) via the read-only kokkai.2-38.com MCP server without overflowing context windows. Use when researching legislative intent, Diet Q&A, parliamentary debates, or committee hearings.",
  license: "MIT",
  metadata: {
    version: "1.0.0",
    author: "Kan Ninomiya / kandotrun",
  },
} as const;

export const SKILL_MARKDOWN = `---
name: kokkai-mcp
description: Search and read Japanese National Diet minutes (NDL Kokkai API) via the read-only kokkai.2-38.com MCP server without overflowing context windows. Use when researching legislative intent, Diet Q&A, parliamentary debates, or committee hearings.
license: MIT
metadata:
  version: "1.0.0"
  author: "Kan Ninomiya / kandotrun"
---

# kokkai-mcp（国会会議録検索・議事録参照）

\`https://kokkai.2-38.com/mcp\` は国立国会図書館 **国会会議録検索システム API** をラップした認証不要・読み取り専用の Streamable HTTP MCP サーバーです。すべての MCP ツールはトークン効率の高いコンパクト Markdown を返します。

- MCP エンドポイント: \`https://kokkai.2-38.com/mcp\`
- スキル定義 (\`SKILL.md\`): \`https://kokkai.2-38.com/skill.md\`
- MCP ディスカバリ: \`https://kokkai.2-38.com/.well-known/mcp.json\`

## 基本ワークフロー（コンテキスト節約の鉄則）

国会の発言は 1 件で 5,000〜20,000 字に及び、予算委員会などの会議は 300 発言を超えることがあります。必ず次の段階的フローを使ってください。

1. **発言を絞る（抜粋のみ取得）**: \`search_speeches\` を使う（既定 8 件）。
   - 本文全文は返さず、検索キーワード周辺約 220 字の抜粋・総文字数（\`speechLength\`）・\`speechID\` のみを返す。
   - \`query\` はスペース区切りで **AND 検索** になる。\`speaker\` / \`house\` / \`meeting\` / \`from\` / \`until\` を併用して件数を絞る。
2. **必要な発言だけ全文＋前後質疑を読む**: \`get_speech(speech_id)\` を呼ぶ。
   - 議員の質問と大臣・政府参考人の答弁をセットで読む場合は \`context_before: 1\` または \`context_after: 1\`（最大 2）を指定する。
   - 既定上限は 6,000 字（\`max_chars\` で最大 20,000 字まで拡張可）。
3. **会議単位で俯瞰する**: \`search_meetings\` で \`issueID\` を特定し、\`get_meeting(issue_id)\`（既定 \`mode: "toc"\`, 30 件）で発言者目次を取得する。
   - 発言者・肩書・文字数・\`speechID\` の一覧から読むべき発言を選び、\`get_speech\` で取得する。
   - 会議の流れをざっと追いたい場合のみ \`get_meeting(issue_id, mode: "speeches", offset, limit)\` を使う（既定 10 件、最大 20 件）。

## ツール一覧

| ツール | 用途 | 主な引数 |
| --- | --- | --- |
| \`search_speeches\` | 発言検索（キーワード周辺 220 字抜粋＋\`speechID\`） | \`query?\`, \`speaker?\`, \`house?\`, \`meeting?\`, \`from?\`, \`until?\`, \`limit?\`（既定 8）, \`start?\`（1 始まり） |
| \`get_speech\` | 単一発言の全文 Markdown（前後 Q&A 付き可） | \`speech_id\`, \`context_before?\`（0–2）, \`context_after?\`（0–2）, \`max_chars?\`（既定 6000, 最大 20000） |
| \`search_meetings\` | 会議メタデータ検索（本文なし、\`issueID\` 特定） | \`query?\`, \`speaker?\`, \`house?\`, \`meeting?\`, \`from?\`, \`until?\`, \`limit?\`（既定 8）, \`start?\` |
| \`get_meeting\` | 会議の発言者目次（\`toc\`）またはページ抜粋（\`speeches\`） | \`issue_id\`, \`mode?\`（\`toc\` / \`speeches\`）, \`offset?\`（0 始まり）, \`limit?\`（既定 30 / 10） |

## 検索のコツ

- \`house\` には \`衆議院\`・\`参議院\`・\`両院\`・\`両院協議会\` のほか、\`lower\`（衆議院）・\`upper\`（参議院）も指定できます。
- \`from\` / \`until\` は \`YYYY-MM-DD\` 形式です（例: \`from: "2024-01-01"\`）。
- \`search_speeches\` と \`search_meetings\` は最低 1 つの検索条件が必要です。

## 法令・判例 MCP との連携（立法・条文・司法の横断調査）

日本の法制度を立体的に調査する際は、同じ \`2-38.com\` ファミリーの読み取り専用 MCP サーバーと組み合わせて使えます。

1. **条文・改正履歴を確認 (\`hourei.2-38.com\`)**: 対象法律の条文番号・定義・改正経緯を \`hourei-mcp\` で特定する。
2. **立法趣旨・国会答弁を確認 (\`kokkai.2-38.com\`)**: 法案名・条文キーワード・改正時期（\`from\`/\`until\`）と担当委員会（例: \`法務委員会\`・\`経済産業委員会\`）で \`search_speeches\` し、趣旨説明や政府答弁を \`get_speech(context_before: 1, context_after: 1)\` で確認する。
3. **司法解釈・適用事例を確認 (\`hanrei.2-38.com\`)**: 該当条文の判例・裁判例を \`hanrei-mcp\` で確認し、立法趣旨と裁判所の解釈を突き合わせる。

## 出典表示

回答に議事録を引用する際は、**日付・院・会議名・回次・発言者名・公式 URL（\`speechURL\` / \`meetingURL\`）**を明記し、出典として「国立国会図書館 国会会議録検索システム」を示してください。
`;

export interface SkillResourceMeta {
  uri: string;
  digest: string;
  size: number;
}

let cachedMetaPromise: Promise<SkillResourceMeta> | null = null;

async function computeSkillResourceMeta(): Promise<SkillResourceMeta> {
  const bytes = new TextEncoder().encode(SKILL_MARKDOWN);
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return {
    uri: SKILL_URI,
    digest: `sha256:${hex}`,
    size: bytes.byteLength,
  };
}

export function getSkillResourceMeta(): Promise<SkillResourceMeta> {
  if (!cachedMetaPromise) {
    cachedMetaPromise = computeSkillResourceMeta();
  }
  return cachedMetaPromise;
}

export async function getSkillDescriptor() {
  const resource = await getSkillResourceMeta();
  return {
    uri: SKILL_URI,
    frontmatter: SKILL_FRONTMATTER,
    resources: [resource],
  };
}
