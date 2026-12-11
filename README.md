# kokkai.2-38.com

国立国会図書館 **国会会議録検索システム API**（`https://kokkai.ndl.go.jp/api`）を AI エージェント向けコンパクト Markdown / JSON ＆ 読み取り専用 Streamable HTTP MCP サーバー（**SEP-2640: Skills over MCP** 対応）として配信する Cloudflare Workers（Hono + TypeScript）です。

- 本番 URL: `https://kokkai.2-38.com/`
- MCP エンドポイント: `https://kokkai.2-38.com/mcp`（認証不要・読み取り専用）
- スキル定義 (`SKILL.md`): `https://kokkai.2-38.com/skill.md`
- MCP ディスカバリ: `https://kokkai.2-38.com/.well-known/mcp.json`

## トークン効率設計

国会の発言は 1 件で 5,000〜20,000 字に達し、予算委員会は 300 発言を超えることがあります。`kokkai.2-38.com` はコンテキスト溢れを防ぐ設計を採用しています。

- **`search_speeches`**: 発言全文は返さず、検索キーワード周辺約 220 字の抜粋（全角・半角 NFKC マッチ対応）＋総文字数（`speechLength`）＋`speechID` のみ返却
- **`get_speech`**: 単一発言の本文を Markdown で返却（既定上限 6,000 字、最大 20,000 字）。`context_before` / `context_after`（0–2）で前後の質疑応答ペアもまとめて取得可能
- **`search_meetings`**: `/api/meeting_list` で本文をダウンロードせずに会議メタデータ（`issueID`・日付・委員会・主な発言者）を検索
- **`get_meeting`**: 既定 `mode: "toc"`（30 件単位）で発言者目次を返し、大規模委員会も 2,000 字前後で俯瞰可能。`mode: "speeches"` で抜粋ページ送りにも対応
- **`tools/list` スキーマ**: 4 ツール合計 1,800 文字以下に圧縮し、すべてのツール結果はコンパクト Markdown のみ返却

## MCP クライアント接続

### Claude Code

```sh
claude mcp add --transport http kokkai https://kokkai.2-38.com/mcp
```

### Codex CLI

```sh
codex mcp add kokkai --url https://kokkai.2-38.com/mcp
```

### Gemini CLI

```sh
gemini mcp add --transport http kokkai https://kokkai.2-38.com/mcp
```

### Orca / 汎用 Streamable HTTP 設定

```json
{
  "mcpServers": {
    "kokkai": {
      "type": "http",
      "url": "https://kokkai.2-38.com/mcp"
    }
  }
}
```

## Skills over MCP (SEP-2640)

`io.modelcontextprotocol/skills` 拡張に完全対応しています（`initialize`, `server/discover`, `skills/list`, `skills/get`, `resources/list`, `resources/read`）。

- Skill URI: `skill://kokkai-mcp/SKILL.md`
- HTTP 配信: `GET https://kokkai.2-38.com/skill.md`（`/SKILL.md` 互換）
- ローカルスキル追加:

```sh
npx skills add kandotrun/kokkai
```

## AIエージェントにそのまま貼る導入プロンプト

```text
国会会議録を調べるための読み取り専用 MCP サーバー「kokkai.2-38.com」をセットアップしてください。

- MCP エンドポイント (Streamable HTTP, 認証不要): https://kokkai.2-38.com/mcp
- スキル定義 (SEP-2640 / SKILL.md): https://kokkai.2-38.com/skill.md
- ディスカバリ JSON: https://kokkai.2-38.com/.well-known/mcp.json
- スキル CLI 導入: npx skills add kandotrun/kokkai

利用時のルール:
1. まず search_speeches（抜粋のみ）または search_meetings → get_meeting(mode="toc") で対象を絞ってから get_speech を呼ぶこと。
2. 質問と答弁をまとめて読む場合は get_speech の context_before / context_after (0〜2) を活用すること。
3. 回答には必ず「日付・院・会議名・発言者・公式URL」と「出典: 国立国会図書館 国会会議録検索システム」を明記すること。
```

## REST API 例

```sh
# 発言検索（JSON / 抜粋）
curl "https://kokkai.2-38.com/v1/speeches?q=人工知能&house=参議院&limit=5"

# 発言検索（コンパクト Markdown）
curl "https://kokkai.2-38.com/v1/speeches?q=人工知能&limit=5&format=md"

# 単一発言詳細＋前後 1 発言の Q&A（Markdown）
curl "https://kokkai.2-38.com/v1/speeches/122213950X00520261119_138.md?contextBefore=1&contextAfter=1"

# 会議メタデータ検索
curl "https://kokkai.2-38.com/v1/meetings?q=人工知能&meeting=法務委員会&limit=5"

# 会議の発言者目次（TOC / Markdown）
curl "https://kokkai.2-38.com/v1/meetings/122213950X00520261119.md?mode=toc&offset=0&limit=30"

# ヘルスチェック
curl "https://kokkai.2-38.com/health"
```

`house` には `衆議院`・`参議院`・`両院`・`両院協議会` に加え `lower`（衆議院）・`upper`（参議院）も指定できます。

## 開発・テスト

```sh
npm ci
npm run typecheck
npm test
npm run dev
```

## 関連サービス

- [hourei.2-38.com](https://hourei.2-38.com/) — 日本の法令（e-Gov 法令 API v2）API ＆ MCP
- [hanrei.2-38.com](https://hanrei.2-38.com/) — 日本の裁判例 API ＆ MCP

## 出典・ライセンス

本サービスは国立国会図書館「[国会会議録検索システム 検索用API](https://kokkai.ndl.go.jp/api.html)」を利用する非公式ラッパーです。コードは MIT License で公開しています。
