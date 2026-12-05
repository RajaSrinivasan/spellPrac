import { describe, expect, it } from "vitest";
import { WORDS } from "../src/words";
import {
  WORDS_TO_ADVANCE,
  lengthOk,
  levelComplete,
  mergeWords,
  normalizeWord,
  pickWord,
  rememberWord,
  wordsForLevel,
} from "../src/spell";

describe("word list", () => {
  it("keeps every built-in word easy to spell and unique", () => {
    const seen = new Set<string>();
    for (const entry of WORDS) {
      expect(entry.word).toMatch(/^[a-z]{3,12}$/);
      expect(entry.emoji.trim().length).toBeGreaterThan(0);
      expect(seen.has(entry.word)).toBe(false);
      seen.add(entry.word);
    }
    expect(wordsForLevel(WORDS, 1).length).toBeGreaterThanOrEqual(12);
    expect(wordsForLevel(WORDS, 3).length).toBeGreaterThanOrEqual(12);
    expect(wordsForLevel(WORDS, 5).length).toBeGreaterThanOrEqual(12);
  });

  it("follows the level length bands", () => {
    expect(lengthOk(1, 3)).toBe(true);
    expect(lengthOk(1, 4)).toBe(false);
    expect(lengthOk(2, 3)).toBe(true);
    expect(lengthOk(2, 4)).toBe(true);
    expect(lengthOk(2, 5)).toBe(false);
    expect(lengthOk(3, 4)).toBe(true);
    expect(lengthOk(4, 4)).toBe(true);
    expect(lengthOk(4, 5)).toBe(true);
    expect(lengthOk(5, 5)).toBe(true);
    expect(lengthOk(5, 8)).toBe(true);
    expect(lengthOk(5, 4)).toBe(false);
  });
});

describe("picking words", () => {
  it("skips recent words and advances after six", () => {
    const recent = ["cat", "dog", "cow"];
    for (let index = 0; index < 20; index++) {
      const picked = pickWord(WORDS, 1, recent, () => (index % 7) / 7);
      expect(picked.word.length).toBe(3);
      expect(recent).not.toContain(picked.word);
    }
    expect(rememberWord(["cat", "dog"], "cow")).toEqual(["cat", "dog", "cow"]);
    expect(levelComplete(WORDS_TO_ADVANCE - 1)).toBe(false);
    expect(levelComplete(WORDS_TO_ADVANCE)).toBe(true);
    expect(WORDS_TO_ADVANCE).toBe(6);
  });

  it("lets a parent word replace the built-in emoji", () => {
    const merged = mergeWords(WORDS, [{ word: "cat", theme: "custom", emoji: "⭐" }]);
    expect(merged.find((entry) => entry.word === "cat")?.emoji).toBe("⭐");
    expect(normalizeWord("Apple")).toBe("apple");
    expect(normalizeWord("no")).toBeNull();
    expect(normalizeWord("ice cream")).toBeNull();
  });
});
