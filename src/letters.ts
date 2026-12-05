/**
 * Turn a speech transcript into spelled letters.
 *
 * The Web Speech API does not return a letter stream. It returns words, so
 * "C A T" often arrives as "see ay tee", "c a t", or sometimes just "cat".
 * Letter names are matched token by token. Saying the whole word is accepted
 * only as a fallback (see judgeSpeech): iOS often collapses spelled letters
 * into the word, and a 3–5 year old may say the word instead of the names.
 */

const FILLERS = new Set([
  "um",
  "uh",
  "er",
  "hmm",
  "please",
  "the",
  "letter",
  "letters",
  "spell",
  "spelled",
  "spelling",
  "is",
  "its",
  "word",
  "and",
  "hello",
  "hi",
  "hey",
  "okay",
  "ok",
]);

/** Two-word letter names, checked before single tokens. */
const PHRASES: Record<string, string> = {
  "double you": "w",
  "double u": "w",
};

const NAMES: Record<string, string> = {
  ay: "a",
  bee: "b",
  be: "b",
  see: "c",
  sea: "c",
  cee: "c",
  dee: "d",
  ee: "e",
  ef: "f",
  eff: "f",
  gee: "g",
  jee: "g",
  aitch: "h",
  haitch: "h",
  eye: "i",
  aye: "i",
  jay: "j",
  kay: "k",
  el: "l",
  ell: "l",
  em: "m",
  emm: "m",
  en: "n",
  enn: "n",
  oh: "o",
  owe: "o",
  pee: "p",
  pea: "p",
  cue: "q",
  queue: "q",
  kew: "q",
  are: "r",
  ar: "r",
  ess: "s",
  es: "s",
  tee: "t",
  tea: "t",
  you: "u",
  yoo: "u",
  yu: "u",
  vee: "v",
  ex: "x",
  ecks: "x",
  why: "y",
  wye: "y",
  zee: "z",
  zed: "z",
  doubleyou: "w",
};

for (const letter of "abcdefghijklmnopqrstuvwxyz") NAMES[letter] = letter;

export type SpeechVerdict = "correct" | "wrong" | "unclear";

export interface SpeechJudgement {
  verdict: SpeechVerdict;
  /** Letters or word we could read. Empty when the transcript was noise. */
  attempt: string;
}

export function speechTokens(transcript: string): string[] {
  return transcript
    .toLowerCase()
    .replace(/[^a-z\s-]/g, " ")
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0 && !FILLERS.has(token));
}

/** Every token mapped to a letter, or null if any token is not a letter name. */
export function parseSpelledLetters(transcript: string): string | null {
  const tokens = speechTokens(transcript);
  if (tokens.length === 0) return null;
  let spelled = "";
  let index = 0;
  while (index < tokens.length) {
    const pair = index + 1 < tokens.length ? `${tokens[index]} ${tokens[index + 1]}` : "";
    if (pair && PHRASES[pair]) {
      spelled += PHRASES[pair];
      index += 2;
      continue;
    }
    const letter = NAMES[tokens[index] ?? ""];
    if (!letter) return null;
    spelled += letter;
    index += 1;
  }
  return spelled;
}

/**
 * Decide what a transcript means for this word.
 * A shorter partial spelling is "unclear" (try again), not wrong.
 * A different complete spelling, or a different single word, is wrong.
 * The whole target word, said as a word, counts as correct.
 */
export function judgeSpeech(transcript: string | null | undefined, target: string): SpeechJudgement {
  const goal = target.toLowerCase();
  if (!transcript || !transcript.trim()) return { verdict: "unclear", attempt: "" };
  const spelled = parseSpelledLetters(transcript);
  const tokens = speechTokens(transcript);
  const flat = tokens.join("");
  if (spelled === goal) return { verdict: "correct", attempt: spelled };
  if (flat === goal) return { verdict: "correct", attempt: flat };
  if (spelled && spelled.length >= goal.length) return { verdict: "wrong", attempt: spelled };
  if (tokens.length === 1 && flat.length >= 2 && spelled === null) return { verdict: "wrong", attempt: flat };
  return { verdict: "unclear", attempt: spelled ?? "" };
}
