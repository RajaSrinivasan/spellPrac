import { describe, expect, it } from "vitest";
import { cleanupSpokenName, spokenName } from "../src/names";

describe("spoken names", () => {
  it("cleans a transcript into a short name", () => {
    expect(cleanupSpokenName("Ava")).toBe("Ava");
    expect(cleanupSpokenName("my name is ava")).toBe("Ava");
    expect(cleanupSpokenName("i am leo")).toBe("Leo");
    expect(cleanupSpokenName("it's mia")).toBe("Mia");
    expect(cleanupSpokenName("hello sam")).toBe("Sam");
    expect(cleanupSpokenName("  anna   rose  ")).toBe("Anna Rose");
    expect(cleanupSpokenName("Anne-Marie")).toBe("Anne-Marie");
    expect(cleanupSpokenName("Mia!")).toBe("Mia");
    expect(cleanupSpokenName("um")).toBe("");
    expect(cleanupSpokenName("123")).toBe("");
    expect(cleanupSpokenName(null)).toBe("");
    expect(cleanupSpokenName("a b c d extra")).toBe("B C D");
  });

  it("only speaks names made of letters", () => {
    expect(spokenName("Mia")).toBe("Mia");
    expect(spokenName("Anne-Marie")).toBe("Anne-Marie");
    expect(spokenName("")).toBeNull();
    expect(spokenName("   ")).toBeNull();
    expect(spokenName("Mia2")).toBeNull();
    expect(spokenName("<b>")).toBeNull();
  });
});
