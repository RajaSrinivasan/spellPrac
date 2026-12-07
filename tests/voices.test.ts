import { describe, expect, it } from "vitest";
import { pickVoice, rankVoices, splitForSpeech, voiceScore, type VoiceChoice } from "../src/voices";

function voice(name: string, lang = "en-US", voiceURI = name): VoiceChoice {
  return { name, lang, voiceURI };
}

describe("voice ranking", () => {
  it("prefers Premium, then Enhanced, then known friendly voices", () => {
    const voices = [
      voice("Fred"),
      voice("Samantha"),
      voice("Ava (Enhanced)", "en-US", "com.apple.voice.enhanced.en-US.Ava"),
      voice("Zoe (Premium)", "en-US", "com.apple.voice.premium.en-US.Zoe"),
      voice("Daniel", "en-GB", "daniel"),
    ];
    expect(rankVoices(voices).map((entry) => entry.name)).toEqual([
      "Zoe (Premium)",
      "Ava (Enhanced)",
      "Samantha",
      "Daniel",
    ]);
    expect(voiceScore(voice("Fred"))).toBeLessThan(0);
  });

  it("keeps a parent’s saved voice when it is still available", () => {
    const voices = [voice("Fred"), voice("Samantha"), voice("Ava (Premium)", "en-US", "ava-premium")];
    expect(pickVoice(voices, "ava-premium")?.name).toBe("Ava (Premium)");
    expect(pickVoice(voices, "missing")?.name).toBe("Ava (Premium)");
    expect(pickVoice(voices, "Fred")?.name).toBe("Ava (Premium)");
    expect(pickVoice([], null)).toBeNull();
  });

  it("breaks longer lines into short phrases", () => {
    expect(splitForSpeech("Yay! You got it!")).toEqual(["Yay!", "You got it!"]);
    expect(splitForSpeech("What is five plus four?")).toEqual(["What is five plus four?"]);
    expect(splitForSpeech("There are five apples. Two apples go away. How many are left?")).toEqual([
      "There are five apples.",
      "Two apples go away.",
      "How many are left?",
    ]);
  });
});