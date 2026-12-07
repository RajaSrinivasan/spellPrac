import { describe, expect, it } from "vitest";
import { UPDATE_BANNER, UPDATE_BUTTON, finishTotalPhrase, spellingPrompt, versionLabel, wordPrompt } from "../src/copy";
import { parseCustomWords, upsertCustomWord } from "../src/custom-words";
import { CUSTOM_WORDS_KEY, PROFILE_KEY, defaultProfile, parseProfile, staleStorageKeys } from "../src/profile";
import { VOICE_STORAGE_KEY } from "../src/voices";
import { APP_VERSION } from "../src/version";

describe("profile", () => {
  it("starts at level 1 with letter tiles", () => {
    expect(defaultProfile()).toEqual({ name: "", age: 4, level: 1, inputMethod: "tiles" });
    expect(parseProfile(null)).toEqual(defaultProfile());
    expect(parseProfile("nope")).toEqual(defaultProfile());
  });

  it("keeps a saved profile inside the ages and levels", () => {
    expect(parseProfile(JSON.stringify({ name: "  Mia ", age: 3, level: 2, inputMethod: "write" }))).toEqual({
      name: "Mia",
      age: 3,
      level: 2,
      inputMethod: "write",
    });
    expect(parseProfile(JSON.stringify({ name: "Leo", age: 9, level: 8, inputMethod: "shout" }))).toEqual({
      name: "Leo",
      age: 4,
      level: 1,
      inputMethod: "tiles",
    });
  });

  it("drops leftover storage except the profile, voice, and custom words", () => {
    expect(staleStorageKeys([PROFILE_KEY, VOICE_STORAGE_KEY, CUSTOM_WORDS_KEY, "spellprac.old", "other"])).toEqual([
      "spellprac.old",
    ]);
  });
});

describe("custom words and copy", () => {
  it("stores a parent word and rejects junk", () => {
    expect(upsertCustomWord([], "Dog!", "🐶")).toBeNull();
    expect(upsertCustomWord([], "dog", "🐶")).toEqual([{ word: "dog", emoji: "🐶" }]);
    expect(parseCustomWords(JSON.stringify([{ word: "kite", emoji: "" }, { word: "no" }]))).toEqual([
      { word: "kite", emoji: "⭐" },
    ]);
  });

  it("speaks the word slowly and spells a miss letter by letter", () => {
    expect(wordPrompt("cat")).toEqual([
      { text: "Spell.", tone: "question" },
      { text: "cat", tone: "word" },
    ]);
    expect(spellingPrompt("cat").map((line) => line.text)).toEqual(["Cat is spelled.", "C", "A", "T"]);
    expect(finishTotalPhrase(6)).toBe("You spelled 6 words!");
    expect(finishTotalPhrase(1)).toBe("You spelled 1 word!");
    expect(UPDATE_BUTTON).toBe("Update app");
    expect(UPDATE_BANNER).toBe("Update available");
    expect(versionLabel(APP_VERSION)).toBe(`Version ${APP_VERSION}`);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
