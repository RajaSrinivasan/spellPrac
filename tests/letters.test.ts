import { describe, expect, it } from "vitest";
import { judgeSpeech, parseSpelledLetters } from "../src/letters";

describe("spelled letters", () => {
  it("reads letter names such as see ay tee", () => {
    expect(parseSpelledLetters("see ay tee")).toBe("cat");
    expect(parseSpelledLetters("see-ay-tee")).toBe("cat");
    expect(parseSpelledLetters("c a t")).toBe("cat");
    expect(parseSpelledLetters("C. A. T!")).toBe("cat");
    expect(parseSpelledLetters("the letters see ay tee")).toBe("cat");
    expect(parseSpelledLetters("double you")).toBe("w");
    expect(parseSpelledLetters("bee")).toBe("b");
  });

  it("accepts a spelled word, the whole word, and leaves fragments unclear", () => {
    expect(judgeSpeech("see ay tee", "cat")).toEqual({ verdict: "correct", attempt: "cat" });
    expect(judgeSpeech("cat", "cat")).toEqual({ verdict: "correct", attempt: "cat" });
    expect(judgeSpeech("hello cat", "cat")).toEqual({ verdict: "correct", attempt: "cat" });
    expect(judgeSpeech("bee", "bee")).toEqual({ verdict: "correct", attempt: "bee" });
    expect(judgeSpeech("see ay pee", "cat")).toEqual({ verdict: "wrong", attempt: "cap" });
    expect(judgeSpeech("dog", "cat")).toEqual({ verdict: "wrong", attempt: "dog" });
    expect(judgeSpeech("see ay", "cat").verdict).toBe("unclear");
    expect(judgeSpeech("um", "cat").verdict).toBe("unclear");
    expect(judgeSpeech("", "cat").verdict).toBe("unclear");
    expect(judgeSpeech(null, "cat").verdict).toBe("unclear");
  });
});
