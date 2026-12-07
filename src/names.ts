const LEADING =
  /^(um|uh|er|hmm|hello|hi|hey|please|my name is|i am|im|its|this is|name is)\s+/i;

const SKIP = new Set(["um", "uh", "er", "hmm", "please", "the", "a", "an"]);

function titleWord(word: string): string {
  return word
    .split("-")
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part))
    .join("-");
}

/** Turn a speech transcript into a short display name, or "" if it isn't a name. */
export function cleanupSpokenName(transcript: string | null | undefined): string {
  if (!transcript) return "";
  let text = transcript
    .trim()
    .replace(/[.!?,]+/g, " ")
    .replace(/['’]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  let previous = "";
  while (text && text !== previous) {
    previous = text;
    text = text.replace(LEADING, "").trim();
  }
  text = text.replace(/[^a-zA-Z' -]/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const kept = text
    .split(" ")
    .filter((word) => word && !SKIP.has(word.toLowerCase()))
    .slice(0, 3);
  if (kept.length === 0) return "";
  return kept.map(titleWord).join(" ").slice(0, 40);
}

/** A name that is safe to pass to speechSynthesis. */
export function spokenName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (!/^[A-Za-z][A-Za-z' -]*$/.test(trimmed)) return null;
  return trimmed;
}
