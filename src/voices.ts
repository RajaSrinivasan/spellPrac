/** Stored separately from the profile so a parent’s voice choice survives a new session. */
export const VOICE_STORAGE_KEY = "spellprac.voice";

export interface VoiceChoice {
  name: string;
  lang: string;
  voiceURI: string;
}

/** Novelty and robotic system voices. Matched as whole words. */
export const AVOIDED_VOICES = [
  "Fred",
  "Albert",
  "Zarvox",
  "Trinoids",
  "Bad News",
  "Bells",
  "Boing",
  "Bubbles",
  "Cellos",
  "Whisper",
  "Wobble",
  "Junior",
  "Ralph",
  "Kathy",
  "Bahh",
  "Jester",
  "Organ",
  "Superstar",
  "Grandma",
  "Grandpa",
  "Eddy",
  "Flo",
  "Reed",
  "Rocko",
  "Sandy",
  "Shelley",
] as const;

/**
 * Natural or kid-friendly voices, best first.
 * Premium and Enhanced still outrank this list.
 */
export const FRIENDLY_VOICES = [
  "Samantha",
  "Ava",
  "Zoe",
  "Nicky",
  "Allison",
  "Susan",
  "Karen",
  "Moira",
  "Tessa",
  "Google US English",
  "Microsoft Aria",
  "Aria",
  "Jenny Online",
  "Jenny",
] as const;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentions(blob: string, name: string): boolean {
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(name.toLowerCase())}(?:[^a-z0-9]|$)`);
  return pattern.test(blob);
}

function englishBias(lang: string): number {
  const normalized = lang.toLowerCase().replaceAll("_", "-");
  if (normalized === "en-us" || normalized.startsWith("en-us")) return 300;
  if (normalized.startsWith("en")) return 80;
  return -1;
}

/** Higher is better. Negative means the voice should not be used. */
export function voiceScore(voice: VoiceChoice): number {
  const language = englishBias(voice.lang);
  if (language < 0) return -1;
  const blob = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  if (AVOIDED_VOICES.some((name) => mentions(blob, name))) return -1;
  let score = language;
  if (blob.includes("premium")) score += 5000;
  else if (blob.includes("enhanced")) score += 3000;
  const friendly = FRIENDLY_VOICES.findIndex((name) => mentions(blob, name));
  if (friendly >= 0) score += 1000 - friendly * 10;
  return score;
}

export function rankVoices(voices: readonly VoiceChoice[]): VoiceChoice[] {
  return voices
    .map((voice) => ({ voice, score: voiceScore(voice) }))
    .filter((entry) => entry.score >= 0)
    .sort((left, right) => right.score - left.score || left.voice.name.localeCompare(right.voice.name))
    .map((entry) => entry.voice);
}

/** Parent’s saved voice wins when it is still installed and not on the avoid list. */
export function pickVoice(voices: readonly VoiceChoice[], savedUri?: string | null): VoiceChoice | null {
  if (savedUri) {
    const saved = voices.find((voice) => voice.voiceURI === savedUri);
    if (saved && voiceScore(saved) >= 0) return saved;
  }
  return rankVoices(voices)[0] ?? null;
}

/** Split a line on sentence breaks so speech is not one long monotone. */
export function splitForSpeech(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return parts.length > 0 ? parts : [text.trim()].filter((part) => part.length > 0);
}
