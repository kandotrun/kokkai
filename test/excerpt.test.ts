import { describe, expect, it } from "vitest";
import {
  collapseWhitespace,
  extractExcerpt,
  extractKeywords,
  normalizeSpeechText,
  truncateSpeech,
} from "../src/excerpt.js";

describe("excerpt utilities", () => {
  it("collapses CRLF, tabs, and full-width spaces", () => {
    const raw = "○委員　ありがとう\r\n\r\n　ございます。\t  次へ。";
    expect(collapseWhitespace(raw)).toBe("○委員 ありがとう ございます。 次へ。");
  });

  it("extracts distinct keywords across ASCII and full-width whitespace", () => {
    expect(extractKeywords("  人工知能　「防衛」  AI  ai ")).toEqual(["人工知能", "防衛", "AI"]);
  });

  it("returns full collapsed text when shorter than maxLength", () => {
    const short = "○大臣　短い答弁です。\r\n以上です。";
    expect(extractExcerpt(short, "答弁", 220)).toBe("○大臣 短い答弁です。 以上です。");
  });

  it("centers excerpt around matching keyword in a long speech", () => {
    const prefix = "あ".repeat(600);
    const middle = "ここで個人情報保護法改正の立法趣旨を詳しく説明いたします。";
    const suffix = "い".repeat(600);
    const speech = `${prefix}${middle}${suffix}`;

    const excerpt = extractExcerpt(speech, "立法趣旨", 220);
    expect(excerpt.startsWith("…")).toBe(true);
    expect(excerpt.endsWith("…")).toBe(true);
    expect(excerpt).toContain("立法趣旨");
    expect(excerpt.length).toBeLessThanOrEqual(222);
  });

  it("matches half-width query against full-width characters via NFKC", () => {
    const prefix = "冒頭の説明が続きます。".repeat(40);
    const middle = "防衛省のＡＩガバナンス指針を策定しました。";
    const suffix = "後続の説明が続きます。".repeat(40);
    const excerpt = extractExcerpt(`${prefix}${middle}${suffix}`, "AI", 220);
    expect(excerpt).toContain("ＡＩガバナンス指針");
  });

  it("falls back to leading excerpt when no query or no match", () => {
    const speech = "国会会議録の冒頭文章です。".repeat(40);
    const noQuery = extractExcerpt(speech, undefined, 100);
    expect(noQuery.startsWith("国会会議録の冒頭文章です。")).toBe(true);
    expect(noQuery.endsWith("…")).toBe(true);
    expect(noQuery.length).toBeLessThanOrEqual(101);

    const noMatch = extractExcerpt(speech, "存在しないキーワード", 100);
    expect(noMatch).toBe(noQuery);
  });

  it("normalizes and truncates long full speeches cleanly", () => {
    const body = "第一段落。\r\n\r\n\r\n\r\n" + "あ".repeat(7000);
    const normalized = normalizeSpeechText(body);
    expect(normalized).not.toContain("\r");
    expect(normalized).not.toContain("\n\n\n");

    const capped = truncateSpeech(body, 500);
    expect(capped.truncated).toBe(true);
    expect(capped.originalLength).toBe(normalized.length);
    expect(capped.text.endsWith("\n…")).toBe(true);
    expect(capped.text.length).toBeLessThanOrEqual(502);

    const uncapped = truncateSpeech("短い発言", 500);
    expect(uncapped.truncated).toBe(false);
    expect(uncapped.text).toBe("短い発言");
  });
});
