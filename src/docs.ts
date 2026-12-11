export const AI_INSTALL_PROMPT = `国会会議録を調べるための読み取り専用 MCP サーバー「kokkai.2-38.com」をセットアップしてください。

- MCP エンドポイント (Streamable HTTP, 認証不要): https://kokkai.2-38.com/mcp
- スキル定義 (SEP-2640 / SKILL.md): https://kokkai.2-38.com/skill.md
- ディスカバリ JSON: https://kokkai.2-38.com/.well-known/mcp.json
- スキル CLI 導入: npx skills add kandotrun/kokkai

利用時のルール:
1. まず search_speeches（抜粋のみ）または search_meetings → get_meeting(mode="toc") で対象を絞ってから get_speech を呼ぶこと。
2. 質問と答弁をまとめて読む場合は get_speech の context_before / context_after (0〜2) を活用すること。
3. 回答には必ず「日付・院・会議名・発言者・公式URL」と「出典: 国立国会図書館 国会会議録検索システム」を明記すること。`;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderDocsHtml(): string {
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>kokkai.2-38.com — 国会会議録 API ＆ MCP サーバー</title>
  <meta name="description" content="国立国会図書館 国会会議録検索システム API を AI 向けコンパクト Markdown / JSON と読み取り専用 Streamable HTTP MCP サーバー（Skills over MCP / SEP-2640 対応）として配信するエッジ API。" />
  <style>
    :root {
      color-scheme: light dark;
      --bg: #fafafa;
      --fg: #18181b;
      --muted: #52525b;
      --card: #ffffff;
      --border: #e4e4e7;
      --code-bg: #f4f4f5;
      --accent: #2563eb;
      --badge-bg: #eff6ff;
      --badge-fg: #1d4ed8;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #09090b;
        --fg: #f4f4f5;
        --muted: #a1a1aa;
        --card: #18181b;
        --border: #27272a;
        --code-bg: #111114;
        --accent: #60a5fa;
        --badge-bg: #172554;
        --badge-fg: #93c5fd;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 2.5rem 1.25rem 4rem;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Segoe UI", sans-serif;
      line-height: 1.7;
    }
    main { max-width: 840px; margin: 0 auto; }
    header {
      margin-bottom: 2.25rem;
      border-bottom: 1px solid var(--border);
      padding-bottom: 1.5rem;
    }
    h1 { margin: 0 0 0.5rem; font-size: 1.85rem; letter-spacing: -0.02em; }
    h2 { margin: 2.25rem 0 0.75rem; font-size: 1.25rem; border-bottom: 1px solid var(--border); padding-bottom: 0.35rem; }
    h3 { margin: 1.25rem 0 0.45rem; font-size: 1rem; }
    p { margin: 0.5rem 0; }
    .lead { margin: 0; color: var(--muted); font-size: 0.98rem; }
    .badges { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1rem; }
    .badge {
      display: inline-block;
      padding: 0.2rem 0.65rem;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      background: var(--badge-bg);
      color: var(--badge-fg);
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 1rem 1.2rem;
      margin: 0.85rem 0;
    }
    pre {
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0.85rem 1rem;
      overflow-x: auto;
      font-size: 0.86rem;
      line-height: 1.55;
      margin: 0.5rem 0 1rem;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.88em;
    }
    p code, li code, td code {
      background: var(--code-bg);
      padding: 0.12rem 0.35rem;
      border-radius: 4px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 0.75rem 0 1rem;
      font-size: 0.9rem;
    }
    th, td {
      text-align: left;
      padding: 0.55rem 0.7rem;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    th { color: var(--muted); font-weight: 600; }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .prompt-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 0.5rem;
    }
    button.copy-btn {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--fg);
      border-radius: 6px;
      padding: 0.35rem 0.75rem;
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
    }
    button.copy-btn:hover { border-color: var(--accent); color: var(--accent); }
    footer {
      margin-top: 3rem;
      padding-top: 1.25rem;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-size: 0.86rem;
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>kokkai.2-38.com</h1>
      <p class="lead">国立国会図書館「国会会議録検索システム API」を AI エージェント向けコンパクト Markdown / JSON ＆ 読み取り専用 Streamable HTTP MCP サーバーとして配信するエッジ API。</p>
      <div class="badges">
        <span class="badge">Read-Only</span>
        <span class="badge">No Auth</span>
        <span class="badge">Streamable HTTP MCP</span>
        <span class="badge">SEP-2640 Skills over MCP</span>
        <span class="badge">Token-Efficient</span>
      </div>
    </header>

    <section>
      <h2>MCP クライアント設定</h2>
      <p>エンドポイント: <code>https://kokkai.2-38.com/mcp</code>（認証不要・読み取り専用）</p>

      <h3>Claude Code</h3>
      <pre><code>claude mcp add --transport http kokkai https://kokkai.2-38.com/mcp</code></pre>

      <h3>Codex CLI</h3>
      <pre><code>codex mcp add kokkai --url https://kokkai.2-38.com/mcp</code></pre>

      <h3>Gemini CLI</h3>
      <pre><code>gemini mcp add --transport http kokkai https://kokkai.2-38.com/mcp</code></pre>

      <h3>Orca / 汎用 Streamable HTTP 設定</h3>
      <pre><code>{
  "mcpServers": {
    "kokkai": {
      "type": "http",
      "url": "https://kokkai.2-38.com/mcp"
    }
  }
}</code></pre>
    </section>

    <section>
      <h2>Skills over MCP (SEP-2640)</h2>
      <div class="card">
        <p><code>io.modelcontextprotocol/skills</code> 拡張に完全対応しています（<code>server/discover</code>・<code>skills/list</code>・<code>skills/get</code>・<code>resources/list</code>・<code>resources/read</code>）。</p>
        <ul>
          <li>Skill URI: <code>skill://kokkai-mcp/SKILL.md</code></li>
          <li>HTTP 配信: <a href="/skill.md"><code>GET /skill.md</code></a>（<code>/SKILL.md</code> 互換）</li>
          <li>Discovery JSON: <a href="/.well-known/mcp.json"><code>GET /.well-known/mcp.json</code></a></li>
        </ul>
        <p>スキル CLI からローカル導入する場合:</p>
        <pre><code>npx skills add kandotrun/kokkai</code></pre>
      </div>
    </section>

    <section>
      <div class="prompt-header">
        <h2 style="margin:0;border:none;padding:0;">AIエージェントにそのまま貼る導入プロンプト</h2>
        <button class="copy-btn" type="button" id="copy-prompt-btn">コピー</button>
      </div>
      <pre id="ai-prompt"><code>${escapeHtml(AI_INSTALL_PROMPT)}</code></pre>
    </section>

    <section>
      <h2>MCP ツール（全 4 ツール・トークン最適化）</h2>
      <table>
        <thead>
          <tr><th>ツール名</th><th>概要</th><th>コンテキスト節約設計</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><code>search_speeches</code></td>
            <td>発言検索（キーワード・発言者・院・会議名・期間）</td>
            <td>キーワード周辺約 220 字の抜粋＋総文字数＋<code>speechID</code> のみ返却</td>
          </tr>
          <tr>
            <td><code>get_speech</code></td>
            <td>単一発言の全文 Markdown 取得</td>
            <td><code>context_before</code> / <code>context_after</code> (0–2) で前後 Q&amp;A 取得、既定 6,000 字上限</td>
          </tr>
          <tr>
            <td><code>search_meetings</code></td>
            <td>会議メタデータ検索（<code>meeting_list</code>）</td>
            <td>発言本文をダウンロードせず <code>issueID</code> と主な発言者を一覧</td>
          </tr>
          <tr>
            <td><code>get_meeting</code></td>
            <td>会議の発言者目次・ページ抜粋</td>
            <td>既定 <code>mode="toc"</code>（30 件）で 300 発言超の会議も 2,000 字以内に圧縮</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section>
      <h2>REST API 例（JSON / Markdown）</h2>
      <pre><code># 発言検索（キーワード周辺抜粋・JSON）
curl "https://kokkai.2-38.com/v1/speeches?q=人工知能&amp;house=参議院&amp;limit=5"

# 発言検索（コンパクト Markdown）
curl "https://kokkai.2-38.com/v1/speeches?q=人工知能&amp;limit=5&amp;format=md"

# 単一発言詳細＋前後 1 発言の Q&amp;A（Markdown）
curl "https://kokkai.2-38.com/v1/speeches/122213950X00520261119_138.md?contextBefore=1&amp;contextAfter=1"

# 会議メタデータ検索
curl "https://kokkai.2-38.com/v1/meetings?q=人工知能&amp;meeting=法務委員会&amp;limit=5"

# 会議の発言者目次（TOC / Markdown）
curl "https://kokkai.2-38.com/v1/meetings/122213950X00520261119.md?mode=toc&amp;offset=0&amp;limit=30"</code></pre>
      <p>ルート <code>GET /</code> に <code>Accept: application/json</code> を付けるとエンドポイント一覧 JSON を返します。</p>
    </section>

    <section>
      <h2>関連サービス（2-38.com ファミリー）</h2>
      <ul>
        <li><a href="https://hourei.2-38.com/">hourei.2-38.com</a> — 日本の法令（e-Gov 法令 API v2）MCP ＆ REST API</li>
        <li><a href="https://hanrei.2-38.com/">hanrei.2-38.com</a> — 日本の裁判例 MCP ＆ REST API</li>
        <li>GitHub: <a href="https://github.com/kandotrun/kokkai">kandotrun/kokkai</a></li>
      </ul>
    </section>

    <footer>
      <p>出典: 本サービスは国立国会図書館「<a href="https://kokkai.ndl.go.jp/">国会会議録検索システム 検索用API</a>」を利用しています。非公式のコミュニティ提供ラッパーです。</p>
    </footer>
  </main>
  <script>
    document.getElementById("copy-prompt-btn")?.addEventListener("click", async function () {
      const text = document.getElementById("ai-prompt")?.textContent || "";
      try {
        await navigator.clipboard.writeText(text);
        this.textContent = "コピーしました";
        setTimeout(() => { this.textContent = "コピー"; }, 1800);
      } catch {
        this.textContent = "選択してコピー";
      }
    });
  </script>
</body>
</html>`;
}
