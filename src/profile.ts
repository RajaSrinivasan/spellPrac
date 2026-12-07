import { isLevel, type Level } from "./spell";
import { VOICE_STORAGE_KEY } from "./voices";

export const PROFILE_KEY = "spellprac.profile.v1";
export const CUSTOM_WORDS_KEY = "spellprac.customWords";

export type InputMethod = "say" | "tiles" | "write";

export interface Profile {
  name: string;
  age: number;
  level: Level;
  /** Parent's default. The child can switch during a game without changing this. */
  inputMethod: InputMethod;
}

export function isInputMethod(value: unknown): value is InputMethod {
  return value === "say" || value === "tiles" || value === "write";
}

export function defaultProfile(): Profile {
  return { name: "", age: 4, level: 1, inputMethod: "tiles" };
}

/** Keys from older builds that must not be read back into a new session. */
export function staleStorageKeys(keys: readonly string[]): string[] {
  return keys.filter(
    (key) => key.startsWith("spellprac.") && key !== PROFILE_KEY && key !== VOICE_STORAGE_KEY && key !== CUSTOM_WORDS_KEY,
  );
}

export function parseProfile(raw: string | null | undefined): Profile {
  const fallback = defaultProfile();
  if (!raw) return fallback;
  try {
    const data = JSON.parse(raw) as Partial<Profile>;
    const name = typeof data.name === "string" ? data.name.trim().slice(0, 40) : "";
    const age =
      typeof data.age === "number" && Number.isFinite(data.age) && data.age >= 3 && data.age <= 5
        ? Math.round(data.age)
        : fallback.age;
    const level = isLevel(data.level) ? data.level : fallback.level;
    const inputMethod = isInputMethod(data.inputMethod) ? data.inputMethod : fallback.inputMethod;
    return { name, age, level, inputMethod };
  } catch {
    return fallback;
  }
}

function storageKeys(): string[] {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key) keys.push(key);
  }
  return keys;
}

export function loadProfile(): Profile {
  try {
    const profile = parseProfile(localStorage.getItem(PROFILE_KEY));
    if (!localStorage.getItem(PROFILE_KEY)) saveProfile(profile);
    for (const key of staleStorageKeys(storageKeys())) localStorage.removeItem(key);
    return profile;
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    /* Private mode and some embedded webviews refuse storage. The session still runs. */
  }
}
