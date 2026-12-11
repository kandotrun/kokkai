/**
 * Cleanly normalize full speech text while preserving paragraph breaks.
 */
export function normalizeSpeechText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\u3000]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Collapse noisy line breaks, tabs, and repeated ASCII/full-width spaces into single spaces.
 */
export function collapseWhitespace(text: string): string {
  return text.replace(/[\r\n\t\u3000 ]+/g, " ").trim();
}

/**
 * Split a search query into distinct non-empty keyword tokens.
 */
export function extractKeywords(query?: string): string[] {
  if (!query) return [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const raw of query.trim().split(/[\s\u3000]+/)) {
    const cleaned = raw.replace(/^["'「」『』]+|["'「」『』]+$/g, "").trim();
    if (!cleaned) continue;
    const key = cleaned.normalize("NFKC").toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tokens.push(cleaned);
    }
  }
  return tokens;
}

/**
 * Find the earliest match in `text` for the first matching keyword using NFKC + case-insensitive matching.
 * Returns the original index and matched length in `text`, or null if no keyword matches.
 */
function findKeywordMatch(
  text: string,
  keywords: string[],
): { start: number; length: number } | null {
  if (keywords.length === 0 || text.length === 0) return null;

  let folded = "";
  const indexMap: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const norm = text[i]!.normalize("NFKC").toLowerCase();
    for (let j = 0; j < norm.length; j++) {
      folded += norm[j]!;
      indexMap.push(i);
    }
  }

  for (const kw of keywords) {
    const foldedKw = kw.normalize("NFKC").toLowerCase();
    if (!foldedKw) continue;
    const pos = folded.indexOf(foldedKw);
    if (pos !== -1) {
      const origStart = indexMap[pos] ?? 0;
      const lastFoldedIdx = Math.min(pos + foldedKw.length - 1, indexMap.length - 1);
      const origEnd = (indexMap[lastFoldedIdx] ?? origStart) + 1;
      return { start: origStart, length: Math.max(1, origEnd - origStart) };
    }
  }

  return null;
}

/**
 * Extract a compact ~220-char excerpt centered around the first matching keyword
 * (or the start of the speech if no keyword is given or matched).
 */
export function extractExcerpt(speech: string, query?: string, maxLength = 220): string {
  const collapsed = collapseWhitespace(speech);
  const cap = Math.max(40, Math.floor(maxLength));
  if (collapsed.length <= cap) {
    return collapsed;
  }

  const keywords = extractKeywords(query);
  const match = findKeywordMatch(collapsed, keywords);

  if (!match) {
    return `${collapsed.slice(0, cap).trimEnd()}…`;
  }

  const lead = Math.max(0, Math.floor((cap - match.length) * 0.35));
  let start = Math.max(0, match.start - lead);
  let end = Math.min(collapsed.length, start + cap);
  if (end === collapsed.length) {
    start = Math.max(0, end - cap);
  }

  const slice = collapsed.slice(start, end).trim();
  const prefix = start > 0 ? "…" : "";
  const suffix = end < collapsed.length ? "…" : "";
  return `${prefix}${slice}${suffix}`;
}

/**
 * Normalize and safely cap a full speech body with a truncation indicator.
 */
export function truncateSpeech(
  speech: string,
  maxChars = 6000,
): { text: string; truncated: boolean; originalLength: number } {
  const normalized = normalizeSpeechText(speech);
  const originalLength = normalized.length;
  const cap = Math.max(200, Math.floor(maxChars));
  if (originalLength <= cap) {
    return { text: normalized, truncated: false, originalLength };
  }
  const sliced = normalized.slice(0, cap).trimEnd();
  return {
    text: `${sliced}\n…`,
    truncated: true,
    originalLength,
  };
}
