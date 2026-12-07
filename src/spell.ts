import type { SpellingWord } from "./words";

export type Level = 1 | 2 | 3 | 4 | 5;

/** Correct words at the current level before the big star (or the finish screen). */
export const WORDS_TO_ADVANCE = 6;

/** Recently shown words are skipped so the same one does not come right back. */
export const RECENT_LIMIT = 8;

export function isLevel(value: unknown): value is Level {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5;
}

/** L1 3-letter, L2 3–4, L3 4-letter, L4 4–5, L5 5 or more. */
export function lengthOk(level: Level, length: number): boolean {
  switch (level) {
    case 1:
      return length === 3;
    case 2:
      return length === 3 || length === 4;
    case 3:
      return length === 4;
    case 4:
      return length === 4 || length === 5;
    case 5:
      return length >= 5;
  }
}

export function wordsForLevel(words: readonly SpellingWord[], level: Level): SpellingWord[] {
  return words.filter((entry) => lengthOk(level, entry.word.length));
}

/** Lowercase letters only, 3 to 12 long. Punctuation and spaces are rejected. */
export function normalizeWord(raw: string): string | null {
  const word = raw.trim().toLowerCase();
  if (!/^[a-z]{3,12}$/.test(word)) return null;
  return word;
}

export function rememberWord(recent: readonly string[], word: string): string[] {
  return [...recent, word.toLowerCase()].slice(-RECENT_LIMIT);
}

function preferLength(choices: SpellingWord[], length: number): SpellingWord[] {
  const subset = choices.filter((entry) => entry.word.length === length);
  return subset.length > 0 ? subset : choices;
}

/**
 * Pick a word for this level. Recent spellings are left out when anything else
 * is left. Level 2 and 4 mix the two lengths. Level 5 prefers 5 letters and
 * still offers longer words.
 */
export function pickWord(
  words: readonly SpellingWord[],
  level: Level,
  recent: readonly string[],
  rng: () => number = Math.random,
): SpellingWord {
  const pool = wordsForLevel(words, level);
  const fallback: SpellingWord = pool[0] ?? { word: "cat", theme: "animals", emoji: "🐱" };
  if (pool.length === 0) return fallback;
  const recentSet = new Set(recent.map((word) => word.toLowerCase()));
  let choices = pool.filter((entry) => !recentSet.has(entry.word));
  if (choices.length === 0) {
    const last = recent[recent.length - 1]?.toLowerCase();
    choices = pool.filter((entry) => entry.word !== last);
  }
  if (choices.length === 0) choices = pool.slice();

  if (level === 2) choices = preferLength(choices, rng() < 0.5 ? 3 : 4);
  else if (level === 4) choices = preferLength(choices, rng() < 0.5 ? 4 : 5);
  else if (level === 5) {
    const want = rng() < 0.7 ? 5 : 6;
    const subset =
      want === 5
        ? choices.filter((entry) => entry.word.length === 5)
        : choices.filter((entry) => entry.word.length >= 6);
    if (subset.length > 0) choices = subset;
  }

  const index = Math.min(choices.length - 1, Math.floor(rng() * choices.length));
  return choices[index] ?? fallback;
}

/** Custom entries replace a built-in word that has the same spelling. */
export function mergeWords(builtin: readonly SpellingWord[], custom: readonly SpellingWord[]): SpellingWord[] {
  const map = new Map<string, SpellingWord>();
  for (const entry of builtin) map.set(entry.word, entry);
  for (const entry of custom) map.set(entry.word, entry);
  return [...map.values()];
}

export function levelComplete(correctAtLevel: number): boolean {
  return correctAtLevel >= WORDS_TO_ADVANCE;
}

export function courseFinished(level: Level, correctAtLevel: number): boolean {
  return level === 5 && levelComplete(correctAtLevel);
}
