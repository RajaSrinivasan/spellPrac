export const GREETING = "Hello there. What is your name?";

export const GENTLE = ["Good try! Let's look again.", "Almost! Here is how it is spelled.", "That's okay. Let's see the word."] as const;

/** Said when a pencil mark is too unclear to judge. It is not a wrong answer. */
export const INK_RETRY = "Let's write it again.";

/** Said when speech was noise or only part of the spelling. It is not a wrong answer. */
export const UNCLEAR_SPEECH = "I didn't catch that. Let's try again.";

export const PRAISE = ["Yay! You got it!", "Wow, super job!", "That's right!", "Nice spelling!"] as const;

/** Quiet moment after ordinary praise, before the next word is read. */
export const PRAISE_PAUSE_MS = 1200;

/** Quiet moment after the praise, before the child's name, and again after it. */
export const LEVEL_END_PAUSE_MS = 1200;

export const UPDATE_BUTTON = "Update app";
export const UPDATE_BANNER = "Update available";

export function versionLabel(version: string): string {
  return `Version ${version}`;
}

export function levelCompletePhrase(): string {
  return "Good job!";
}

export function gentleLine(attempt: number): string {
  const index = ((attempt % GENTLE.length) + GENTLE.length) % GENTLE.length;
  return GENTLE[index] ?? GENTLE[0];
}

export function finishLead(): string {
  return "Great job!";
}

export function finishTotalPhrase(total: number): string {
  const label = total === 1 ? "word" : "words";
  return `You spelled ${total} ${label}!`;
}

export function praiseLine(correctCount: number): string {
  const index = ((correctCount % PRAISE.length) + PRAISE.length) % PRAISE.length;
  return PRAISE[index] ?? PRAISE[0];
}

export interface SpeechLine {
  text: string;
  tone: "question" | "praise" | "gentle" | "word";
}

/** The word itself is a separate, slower line so it does not blur into "Spell". */
export function wordPrompt(word: string): SpeechLine[] {
  return [
    { text: "Spell.", tone: "question" },
    { text: word, tone: "word" },
  ];
}

/** Letter by letter, so the voice says the letter names. */
export function spellingPrompt(word: string): SpeechLine[] {
  const title = word.charAt(0).toUpperCase() + word.slice(1);
  return [
    { text: `${title} is spelled.`, tone: "gentle" },
    ...[...word.toUpperCase()].map((letter) => ({ text: letter, tone: "word" as const })),
  ];
}
