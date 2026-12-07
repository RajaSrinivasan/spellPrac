import { CUSTOM_WORDS_KEY } from "./profile";
import { normalizeWord } from "./spell";
import type { SpellingWord } from "./words";

export interface CustomWord {
  word: string;
  emoji: string;
}

const MAX_CUSTOM = 40;

export function cleanEmoji(raw: unknown): string {
  if (typeof raw !== "string") return "⭐";
  const trimmed = [...raw.trim()].slice(0, 8).join("").trim();
  if (!trimmed) return "⭐";
  return trimmed;
}

export function parseCustomWords(raw: string | null | undefined): CustomWord[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    const seen = new Set<string>();
    const words: CustomWord[] = [];
    for (const entry of data) {
      if (!entry || typeof entry !== "object") continue;
      const record = entry as { word?: unknown; emoji?: unknown };
      const word = typeof record.word === "string" ? normalizeWord(record.word) : null;
      if (!word || seen.has(word)) continue;
      seen.add(word);
      words.push({ word, emoji: cleanEmoji(record.emoji) });
      if (words.length >= MAX_CUSTOM) break;
    }
    return words;
  } catch {
    return [];
  }
}

export function toSpellingWords(custom: readonly CustomWord[]): SpellingWord[] {
  return custom.map((entry) => ({ word: entry.word, emoji: entry.emoji, theme: "custom" as const }));
}

export function loadCustomWords(): CustomWord[] {
  try {
    return parseCustomWords(localStorage.getItem(CUSTOM_WORDS_KEY));
  } catch {
    return [];
  }
}

export function saveCustomWords(words: readonly CustomWord[]): void {
  try {
    localStorage.setItem(CUSTOM_WORDS_KEY, JSON.stringify(words.slice(0, MAX_CUSTOM)));
  } catch {
    /* The session still runs without the extra words. */
  }
}

export function upsertCustomWord(words: readonly CustomWord[], word: string, emoji: string): CustomWord[] | null {
  const clean = normalizeWord(word);
  if (!clean) return null;
  const next = words.filter((entry) => entry.word !== clean);
  next.unshift({ word: clean, emoji: cleanEmoji(emoji) });
  return next.slice(0, MAX_CUSTOM);
}
