import type {
  ContextSpeechItem,
  MeetingDetailResult,
  MeetingSearchResult,
  MeetingSpeechExcerptItem,
  MeetingTocItem,
  SpeechDetailResult,
  SpeechSearchResult,
} from "./types.js";

function formatSpeakerMeta(
  speaker: string,
  position?: string | null,
  group?: string | null,
): string {
  const meta = [position, group].filter(Boolean).join(" / ");
  return meta ? `${speaker}（${meta}）` : speaker;
}

export function formatSpeechSearchMarkdown(result: SpeechSearchResult): string {
  if (result.speeches.length === 0) {
    return `# 発言検索結果 (0件)\n\n該当する発言は見つかりませんでした。キーワードや期間・院・会議名の条件を緩めて再検索してください。`;
  }

  const end = result.start + result.speeches.length - 1;
  const lines: string[] = [
    `# 発言検索結果 (${result.total}件中 ${result.start}–${end}件)`,
    "",
  ];

  for (const s of result.speeches) {
    const speakerLabel = formatSpeakerMeta(s.speaker, s.speakerPosition, s.speakerGroup);
    lines.push(
      `- **${s.date} ${s.nameOfHouse} ${s.nameOfMeeting} ${s.issue}**（第${s.session}回） | ${speakerLabel} | \`${s.speechID}\` (${s.speechLength}字)`,
    );
    lines.push(`  ${s.excerpt}`);
  }

  if (result.nextStart !== null) {
    lines.push("", `次ページ: \`start=${result.nextStart}\` | 全文取得: \`get_speech(speech_id)\``);
  } else {
    lines.push("", `全文取得: \`get_speech(speech_id)\``);
  }

  return lines.join("\n");
}

function formatContextBlock(heading: string, items: ContextSpeechItem[]): string[] {
  if (items.length === 0) return [];
  const lines: string[] = ["", `## ${heading}`];
  for (const c of items) {
    const speakerLabel = formatSpeakerMeta(c.speaker, c.speakerPosition, c.speakerGroup);
    const truncNote = c.truncated ? ` ※${c.speechLength}字中抜粋` : "";
    lines.push("", `### #${c.speechOrder} ${speakerLabel} (\`${c.speechID}\`${truncNote})`, c.speech);
  }
  return lines;
}

export function formatSpeechDetailMarkdown(detail: SpeechDetailResult): string {
  const speakerLabel = formatSpeakerMeta(
    detail.speaker,
    detail.speakerPosition,
    detail.speakerGroup,
  );
  const lines: string[] = [
    `# ${detail.date} ${detail.nameOfHouse} ${detail.nameOfMeeting} ${detail.issue} #${detail.speechOrder}`,
    `- 発言者: ${speakerLabel}`,
    `- 回次: 第${detail.session}回 | speechID: \`${detail.speechID}\` | issueID: \`${detail.issueID}\` | 文字数: ${detail.speechLength}字`,
    `- URL: ${detail.speechURL}${detail.pdfURL ? ` | PDF: ${detail.pdfURL}` : ""}`,
  ];

  lines.push(...formatContextBlock("前の発言", detail.contextBefore));

  lines.push("", "## 発言本文", detail.speech);
  if (detail.truncated) {
    lines.push(
      "",
      `> ※ 全${detail.speechLength}字のうち先頭${detail.maxChars}字を表示しています。全文が必要な場合は \`max_chars\`（最大20000）を指定するか公式URLを参照してください。`,
    );
  }

  lines.push(...formatContextBlock("後の発言", detail.contextAfter));

  return lines.join("\n");
}

export function formatMeetingSearchMarkdown(result: MeetingSearchResult): string {
  if (result.meetings.length === 0) {
    return `# 会議検索結果 (0件)\n\n該当する会議は見つかりませんでした。条件を見直して再検索してください。`;
  }

  const end = result.start + result.meetings.length - 1;
  const lines: string[] = [
    `# 会議検索結果 (${result.total}件中 ${result.start}–${end}件)`,
    "",
  ];

  for (const m of result.meetings) {
    const speakerSample =
      m.speakers.length > 0 ? ` | 主な発言者: ${m.speakers.slice(0, 5).join("・")}` : "";
    lines.push(
      `- **${m.date} ${m.nameOfHouse} ${m.nameOfMeeting} ${m.issue}**（第${m.session}回） | \`${m.issueID}\` | 該当発言:${m.speechCount}件${speakerSample}`,
    );
  }

  if (result.nextStart !== null) {
    lines.push(
      "",
      `次ページ: \`start=${result.nextStart}\` | 発言目次: \`get_meeting(issue_id)\``,
    );
  } else {
    lines.push("", `発言目次: \`get_meeting(issue_id)\``);
  }

  return lines.join("\n");
}

export function formatMeetingDetailMarkdown(detail: MeetingDetailResult): string {
  const startIdx = detail.totalSpeeches === 0 ? 0 : detail.offset + 1;
  const endIdx = detail.offset + detail.returned;
  const lines: string[] = [
    `# ${detail.date} ${detail.nameOfHouse} ${detail.nameOfMeeting} ${detail.issue}（第${detail.session}回）`,
    `- issueID: \`${detail.issueID}\` | 全${detail.totalSpeeches}発言（${startIdx}–${endIdx}表示 / mode=${detail.mode}）`,
    `- URL: ${detail.meetingURL}${detail.pdfURL ? ` | PDF: ${detail.pdfURL}` : ""}`,
    "",
  ];

  if (detail.items.length === 0) {
    lines.push("指定範囲の発言はありません。");
    return lines.join("\n");
  }

  if (detail.mode === "toc") {
    for (const item of detail.items as MeetingTocItem[]) {
      const pos = item.speakerPosition ? ` (${item.speakerPosition})` : "";
      lines.push(
        `- #${item.speechOrder} ${item.speaker}${pos} — ${item.speechLength} chars | \`${item.speechID}\``,
      );
    }
  } else {
    for (const item of detail.items as MeetingSpeechExcerptItem[]) {
      const speakerLabel = formatSpeakerMeta(
        item.speaker,
        item.speakerPosition,
        item.speakerGroup,
      );
      lines.push(
        `- **#${item.speechOrder} ${speakerLabel}** (${item.speechLength}字 | \`${item.speechID}\`)`,
      );
      lines.push(`  ${item.excerpt}`);
    }
  }

  if (detail.hasMore && detail.nextOffset !== null) {
    lines.push(
      "",
      `次ページ: \`offset=${detail.nextOffset}&limit=${detail.limit}\` | 全文取得: \`get_speech(speech_id)\``,
    );
  } else {
    lines.push("", `全文取得: \`get_speech(speech_id)\``);
  }

  return lines.join("\n");
}
