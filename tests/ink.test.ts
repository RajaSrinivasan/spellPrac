import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { INK_IDLE_MS, MIN_LETTER_CONFIDENCE, allowInkPointer, classifyLetter, readLetterImage, type InkImage } from "../src/ink";
import { letterSamples } from "./letter-samples";

function image(width: number, height: number, fill: (x: number, y: number) => boolean): InkImage {
  const ink = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) ink[y * width + x] = fill(x, y) ? 1 : 0;
  }
  return { width, height, ink };
}

describe("letter pad", () => {
  it("ignores a palm touch while a pencil is down", () => {
    expect(allowInkPointer("touch", true)).toBe(false);
    expect(allowInkPointer("pen", true)).toBe(true);
    expect(allowInkPointer("touch", false)).toBe(true);
    expect(allowInkPointer("mouse", false)).toBe(true);
    expect(INK_IDLE_MS).toBeGreaterThanOrEqual(1200);
  });

  it("does not guess on an empty box", () => {
    expect(readLetterImage(image(40, 40, () => false)).ok).toBe(false);
  });

  it("reads the bundled letter bitmaps", () => {
    const seen = new Set<string>();
    expect(letterSamples.length).toBeGreaterThanOrEqual(26);
    for (const sample of letterSamples) {
      const pixels = Uint8Array.from(Buffer.from(sample.pixels, "base64"));
      expect(pixels).toHaveLength(28 * 28);
      const guess = classifyLetter(pixels);
      expect(guess.letter).toBe(sample.letter);
      expect(guess.confidence).toBeGreaterThanOrEqual(MIN_LETTER_CONFIDENCE);
      seen.add(sample.letter);
    }
    expect(seen.size).toBe(26);
  });
});
