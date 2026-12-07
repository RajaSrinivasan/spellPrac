import "./style.css";
import { registerSW } from "virtual:pwa-register";
import {
  GREETING,
  INK_RETRY,
  LEVEL_END_PAUSE_MS,
  PRAISE_PAUSE_MS,
  UNCLEAR_SPEECH,
  UPDATE_BANNER,
  UPDATE_BUTTON,
  finishLead,
  finishTotalPhrase,
  gentleLine,
  levelCompletePhrase,
  praiseLine,
  spellingPrompt,
  versionLabel,
  wordPrompt,
} from "./copy";
import { loadCustomWords, saveCustomWords, toSpellingWords, upsertCustomWord } from "./custom-words";
import { eraseIcon, houseIcon, micIcon, pencilIcon, playIcon, speakerIcon, starIcon, stopIcon, tilesIcon, upIcon } from "./icons";
import { allowInkPointer, INK_IDLE_MS, readLetterStrokes, type StrokePoint } from "./ink";
import { judgeSpeech } from "./letters";
import { cleanupSpokenName, spokenName } from "./names";
import { loadProfile, saveProfile, type InputMethod, type Profile } from "./profile";
import { loadNameRecording, recordingSupported, recordOnce, saveNameRecording } from "./recording";
import {
  WORDS_TO_ADVANCE,
  courseFinished,
  levelComplete,
  mergeWords,
  pickWord,
  rememberWord,
  type Level,
} from "./spell";
import { APP_VERSION } from "./version";
import { WORDS, type SpellingWord } from "./words";
import {
  englishVoiceChoices,
  listenForSpeech,
  listenForSpelling,
  playBlob,
  recognitionSupported,
  saveVoiceUri,
  selectedVoiceUri,
  silence,
  speak,
  speakLines,
  stopPlayback,
  unlockAudio,
  watchVoices,
} from "./voice";

let swRegistration: ServiceWorkerRegistration | undefined;
let updateSW: (reload?: boolean) => Promise<void> = async () => {};
let updateReady = false;
let updateNote = "";

function showUpdateBanner(on: boolean): void {
  updateReady = on;
  const banner = document.querySelector<HTMLElement>("#update-banner");
  if (!banner) return;
  banner.hidden = !on;
  const label = banner.querySelector("p");
  if (label) label.textContent = UPDATE_BANNER;
}

if (import.meta.env.PROD) {
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateNote = UPDATE_BANNER;
      showUpdateBanner(true);
      if (screen === "start") render();
    },
    onRegisteredSW(_url, registration) {
      swRegistration = registration;
      if (!registration) return;
      const refresh = () => {
        registration.update().catch(() => {});
      };
      refresh();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") refresh();
      });
    },
  });
}

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("Missing #app");
const app: HTMLElement = root;

type Screen = "start" | "practice" | "finish";
type Feedback = "none" | "right" | "wrong";

interface InkStroke {
  type: string;
  box: number;
  points: StrokePoint[];
}

interface LetterBox {
  strokes: InkStroke[];
  letter: string | null;
}

let screen: Screen = "start";
let profile: Profile = loadProfile();
let customWords = loadCustomWords();
let nameBlob: Blob | null = null;
let word: SpellingWord | null = null;
let recent: string[] = [];
let sessionStartLevel: Level = profile.level;
let solvedTotal = 0;
const solvedByLevel: Record<Level, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
let correctTotal = 0;
let wrongCount = 0;
let levelUpOffer = false;
let levelUpAnnounced = false;
let feedback: Feedback = "none";
let reveal = false;
let locked = false;
let submitting = false;
let recording = false;
let stopRecording = false;
let listening = false;
let listenGen = 0;
let micError = "";
let wordNote = "";
let greetingStarted = false;
let canResume = false;
let feedbackToken = 0;
let method: InputMethod = profile.inputMethod;
let tileLetters: string[] = [];
let tileTimer = 0;
let answerStop: (() => void) | null = null;
let boxes: LetterBox[] = [];
let boxGen: number[] = [];
let boxTimers: number[] = [];
let inkLive = new Map<number, InkStroke>();
let inkPens = new Set<number>();
let inkObserver: ResizeObserver | null = null;

function catalog(): SpellingWord[] {
  return mergeWords(WORDS, toSpellingWords(customWords));
}

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function announce(text: string): void {
  const live = document.querySelector("#live");
  if (live) live.textContent = text;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function waitFor(maxMs: number, shouldStop: () => boolean): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < maxMs && !shouldStop()) await delay(80);
}

function playGreeting(): void {
  if (greetingStarted || screen !== "start") return;
  greetingStarted = true;
  void speak(GREETING).then((status) => {
    if (status === "blocked") greetingStarted = false;
  });
}

function voiceOptionsHtml(): string {
  const voices = englishVoiceChoices();
  const selected = selectedVoiceUri();
  if (voices.length === 0) return `<option value="">Waiting for voices…</option>`;
  return voices
    .map(
      (voice) =>
        `<option value="${esc(voice.voiceURI)}"${voice.voiceURI === selected ? " selected" : ""}>${esc(voice.name)}</option>`,
    )
    .join("");
}

function refreshVoiceSelect(): void {
  const select = document.querySelector<HTMLSelectElement>("#voice-pick");
  if (!select || screen !== "start") return;
  const voices = englishVoiceChoices();
  const selected = selectedVoiceUri();
  const previous = select.value;
  select.replaceChildren();
  if (voices.length === 0) {
    const waiting = document.createElement("option");
    waiting.value = "";
    waiting.textContent = "Waiting for voices…";
    select.add(waiting);
    select.disabled = true;
    return;
  }
  select.disabled = false;
  for (const voice of voices) {
    const option = document.createElement("option");
    option.value = voice.voiceURI;
    option.textContent = voice.name;
    select.add(option);
  }
  const keep = voices.some((voice) => voice.voiceURI === previous) ? previous : (selected ?? "");
  if (keep) select.value = keep;
}

function render(): void {
  app.dataset.screen = screen;
  app.className = `app screen-${screen}${locked ? " locked" : ""}`;
  if (screen === "start") app.innerHTML = renderStart();
  else if (screen === "finish") app.innerHTML = renderFinish();
  else app.innerHTML = renderPractice();
  bindInk();
}

function renderFinish(): string {
  return `
    <section class="finish">
      <div class="finish-stars" aria-hidden="true">${starIcon}${starIcon}${starIcon}</div>
      <p class="finish-kicker">You spelled</p>
      <p class="finish-count">${solvedTotal}</p>
      <p class="finish-kicker">words</p>
      <button type="button" class="play" data-act="again" aria-label="Play again">${playIcon}<span>Play again</span></button>
    </section>`;
}

function methodButtons(which: InputMethod, act: string): string {
  const items: { id: InputMethod; label: string; icon: string }[] = [
    { id: "say", label: "Say", icon: micIcon },
    { id: "tiles", label: "Tap", icon: tilesIcon },
    { id: "write", label: "Write", icon: pencilIcon },
  ];
  return items
    .map((item) => {
      const on = which === item.id;
      return `<button type="button" class="mode${on ? " on" : ""}" data-act="${act}" data-mode="${item.id}" aria-pressed="${on}" aria-label="${item.label}">${item.icon}<span>${item.label}</span></button>`;
    })
    .join("");
}

function renderStart(): string {
  const canCapture = recordingSupported() || recognitionSupported();
  const levels = ([1, 2, 3, 4, 5] as const)
    .map((level) => {
      const on = profile.level === level;
      return `<button type="button" class="level-btn${on ? " on" : ""}" data-act="level" data-level="${level}" aria-pressed="${on}" aria-label="Level ${level}">${level}</button>`;
    })
    .join("");
  const mic = canCapture
    ? `<button type="button" class="mic${recording ? " on" : ""}" data-act="record" aria-pressed="${recording}" aria-label="${recording ? "Stop" : "Say your name"}">${recording ? stopIcon : micIcon}</button>`
    : "";
  const hearName = nameBlob
    ? `<button type="button" class="icon" data-act="play-name" aria-label="Hear your name">${playIcon}</button>`
    : "";
  const heard = profile.name.trim() ? `<p class="heard-name">${esc(profile.name.trim())}</p>` : "";
  const note = [micError, wordNote, updateNote].filter(Boolean).map((line) => `<p class="parent-note">${esc(line)}</p>`).join("");
  const chips =
    customWords.length === 0
      ? `<p class="parent-note">No extra words yet.</p>`
      : `<ul class="custom-list">${customWords
          .map(
            (entry) =>
              `<li><span>${esc(entry.emoji)} ${esc(entry.word.toUpperCase())}</span><button type="button" data-act="remove-word" data-word="${esc(entry.word)}" aria-label="Remove ${esc(entry.word)}">×</button></li>`,
          )
          .join("")}</ul>`;
  return `
    <div class="start-layout">
      <section class="hello">
        <p class="brand" aria-hidden="true"><span>S</span><span>p</span><span>e</span><span>l</span><span>l</span></p>
        <div class="emoji-row" aria-hidden="true"><span>🐱</span><span>🍎</span><span>🧸</span><span>🥕</span></div>
        <h1>${esc(GREETING)}</h1>
        ${heard}
        <div class="hello-actions">
          ${mic}
          ${hearName}
          <button type="button" class="icon" data-act="replay-hello" aria-label="Hear the question">${speakerIcon}</button>
        </div>
        ${
          canResume
            ? `<button type="button" class="play" data-act="resume" aria-label="Back to the game">${playIcon}<span>Back</span></button>`
            : `<button type="submit" form="grownup" class="play" aria-label="Play">${playIcon}<span>Play</span></button>`
        }
      </section>
      <form class="grownup" id="grownup">
        <p class="grownup-label">Grown-ups</p>
        <label class="field">
          <span>Name</span>
          <input id="child-name" name="name" maxlength="40" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="Type a name" value="${esc(profile.name)}" />
        </label>
        <div class="field">
          <span id="age-label">Age</span>
          <div class="age-row">
            <button type="button" class="step" data-act="age" data-delta="-1" aria-label="Younger">−</button>
            <input id="child-age" name="age" type="number" inputmode="numeric" min="3" max="5" step="1" aria-labelledby="age-label" value="${profile.age}" />
            <button type="button" class="step" data-act="age" data-delta="1" aria-label="Older">+</button>
          </div>
        </div>
        <div class="field">
          <span id="level-label">Level</span>
          <div class="level-row" role="group" aria-labelledby="level-label">${levels}</div>
        </div>
        <div class="field">
          <span id="voice-label">Voice</span>
          <div class="voice-row">
            <select id="voice-pick" aria-labelledby="voice-label">${voiceOptionsHtml()}</select>
            <button type="button" class="step" data-act="test-voice">Test</button>
          </div>
          <p class="parent-note">For the most natural voice on iPad: Settings &gt; Accessibility &gt; Spoken Content &gt; Voices &gt; English, download an Enhanced or Premium voice (e.g. Ava or Zoe), then pick it here.</p>
        </div>
        <div class="field">
          <span id="method-label">How to spell</span>
          <div class="modes parent-modes" role="group" aria-labelledby="method-label">${methodButtons(profile.inputMethod, "parent-method")}</div>
        </div>
        <div class="field">
          <span>Extra words</span>
          <div class="custom-add">
            <input id="custom-word" name="custom-word" maxlength="12" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Word" aria-label="New word" />
            <input id="custom-emoji" name="custom-emoji" maxlength="16" autocomplete="off" placeholder="⭐" aria-label="Emoji" />
            <button type="button" class="step add-word" data-act="add-word">Add</button>
          </div>
          ${chips}
        </div>
        ${canResume ? `<button type="submit" class="new-game">New game</button>` : ""}
        <div class="update-row">
          <button type="button" class="update-app${updateReady ? " ready" : ""}" data-act="update-app">${UPDATE_BUTTON}</button>
          <span class="version-label">${esc(versionLabel(APP_VERSION))}</span>
        </div>
        ${note}
      </form>
    </div>`;
}

function slotChars(): string[] {
  if (!word) return [];
  const length = word.word.length;
  if (reveal) return [...word.word.toUpperCase()];
  if (method === "tiles") return Array.from({ length }, (_, index) => tileLetters[index]?.toUpperCase() ?? "");
  if (method === "write") return Array.from({ length }, (_, index) => boxes[index]?.letter?.toUpperCase() ?? "");
  return Array.from({ length }, () => "");
}

function renderPractice(): string {
  if (!word) return "";
  const progress = Math.min(solvedByLevel[profile.level], WORDS_TO_ADVANCE);
  const stars = Array.from({ length: WORDS_TO_ADVANCE }, (_, index) => {
    return `<span class="star${index < progress ? " on" : ""}">${starIcon}</span>`;
  }).join("");
  const dots = [1, 2, 3, 4, 5]
    .map((level) => `<span class="dot${level <= profile.level ? " on" : ""}"></span>`)
    .join("");
  const slots = slotChars()
    .map((letter) => `<span class="slot${letter ? " filled" : ""}${reveal ? " reveal" : ""}">${letter ? esc(letter) : ""}</span>`)
    .join("");
  const up = levelUpOffer
    ? `<button type="button" class="level-up" data-act="level-up" aria-label="Next level">${starIcon}${upIcon}</button>`
    : "";
  const sayHint = recognitionSupported()
    ? listening
      ? "Listening…"
      : "Say each letter."
    : "This device can't hear letters. Tap or write them.";
  const say = `
    <div class="say-panel">
      ${
        recognitionSupported()
          ? `<button type="button" class="mic answer-mic${listening ? " on" : ""}" data-act="hear" aria-pressed="${listening}" aria-label="${listening ? "Stop listening" : "Say the letters"}">${listening ? stopIcon : micIcon}</button>`
          : ""
      }
      <p class="say-hint">${esc(sayHint)}</p>
      ${micError ? `<p class="parent-note">${esc(micError)}</p>` : ""}
    </div>`;
  const tiles = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"]
    .map(
      (letter, index) =>
        `<button type="button" class="tile tone-${index % 8}" data-act="letter" data-letter="${letter}" aria-label="${letter}">${letter}</button>`,
    )
    .join("");
  const tilePad = `<div class="letters" role="group" aria-label="Letters">${tiles}<button type="button" class="tile erase" data-act="erase" aria-label="Erase">${eraseIcon}<span>Erase</span></button></div>`;
  const writeBoxes = Array.from({ length: word.word.length }, (_, index) => {
    const letter = boxes[index]?.letter?.toUpperCase() ?? "";
    const active = boxes.findIndex((box) => !box.letter) === index;
    return `<div class="write-box${active ? " active" : ""}">
      <span class="write-letter">${esc(letter)}</span>
      <canvas data-box="${index}" aria-label="Write letter ${index + 1}"></canvas>
    </div>`;
  }).join("");
  const write = `<div class="write-pad"><div class="write-row">${writeBoxes}</div><button type="button" class="eraser" data-act="ink-clear">Clear</button></div>`;
  const entry = method === "say" ? say : method === "write" ? write : tilePad;
  return `
    <header class="top">
      <div class="streak" aria-label="${progress} of ${WORDS_TO_ADVANCE} stars">${stars}</div>
      <div class="tally" aria-label="${solvedTotal} words spelled">
        <span class="tally-all" id="star-count">${starIcon}<b>${solvedTotal}</b></span>
      </div>
      <div class="dots" aria-label="Level ${profile.level}">${dots}</div>
      <div class="top-actions">
        <button type="button" class="icon" data-act="replay" aria-label="Hear it again">${speakerIcon}</button>
        <button type="button" class="icon quiet" data-act="home" aria-label="Grown-up settings">${houseIcon}</button>
      </div>
    </header>
    <div class="practice">
      <div class="stage ${feedback}" data-word="${esc(word.word)}" data-method="${method}" role="group" aria-label="Spell this word">
        <div class="hero" aria-hidden="true">${esc(word.emoji)}</div>
        <div class="slots" aria-hidden="true">${slots}</div>
        ${feedback === "right" ? `<div class="burst" aria-hidden="true">${starIcon}${starIcon}${starIcon}</div>` : ""}
      </div>
      <div class="dock">
        ${up}
        <div class="modes">${methodButtons(method, "mode")}</div>
        ${entry}
      </div>
    </div>`;
}

function launchConfetti(): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.className = "confetti";
  layer.setAttribute("aria-hidden", "true");
  const colors = ["#ff5d4a", "#ffb703", "#4dabf7", "#51cf66", "#cc5de8", "#ff922b"];
  for (let index = 0; index < 46; index++) {
    const bit = document.createElement("i");
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.background = colors[index % colors.length] ?? "#ffb703";
    bit.style.animationDelay = `${Math.random() * 0.2}s`;
    bit.style.animationDuration = `${0.9 + Math.random() * 0.7}s`;
    bit.style.setProperty("--spin", `${180 + Math.random() * 180}deg`);
    layer.appendChild(bit);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1800);
}

function resetCounts(): void {
  solvedTotal = 0;
  correctTotal = 0;
  wrongCount = 0;
  solvedByLevel[1] = 0;
  solvedByLevel[2] = 0;
  solvedByLevel[3] = 0;
  solvedByLevel[4] = 0;
  solvedByLevel[5] = 0;
}

function resetBoxes(count: number): void {
  for (const timer of boxTimers) window.clearTimeout(timer);
  boxes = Array.from({ length: count }, () => ({ strokes: [], letter: null }));
  boxGen = Array.from({ length: count }, () => 0);
  boxTimers = Array.from({ length: count }, () => 0);
  inkLive.clear();
  inkPens.clear();
}

function beginWord(next: SpellingWord): void {
  word = next;
  recent = rememberWord(recent, next.word);
  reveal = false;
  feedback = "none";
  tileLetters = [];
  window.clearTimeout(tileTimer);
  resetBoxes(next.word.length);
}

function startPractice(): void {
  unlockAudio();
  profile = { ...profile, name: profile.name.trim().slice(0, 40) };
  saveProfile(profile);
  sessionStartLevel = profile.level;
  resetCounts();
  levelUpOffer = false;
  levelUpAnnounced = false;
  locked = false;
  submitting = false;
  canResume = false;
  method = profile.inputMethod;
  recent = [];
  micError = "";
  screen = "practice";
  beginWord(pickWord(catalog(), profile.level, recent));
  render();
  announce(`Level ${profile.level}`);
  if (word) void speakLines(wordPrompt(word.word));
}

function goHome(): void {
  answerStop?.();
  answerStop = null;
  listening = false;
  listenGen += 1;
  stopRecording = true;
  locked = false;
  submitting = false;
  feedbackToken += 1;
  canResume = screen === "practice" && word !== null;
  window.clearTimeout(tileTimer);
  for (const timer of boxTimers) window.clearTimeout(timer);
  screen = "start";
  silence();
  stopPlayback();
  render();
}

function resumePractice(): void {
  if (!word) return;
  method = profile.inputMethod;
  canResume = false;
  reveal = false;
  feedback = "none";
  tileLetters = [];
  resetBoxes(word.word.length);
  screen = "practice";
  render();
  void speakLines(wordPrompt(word.word));
}

async function goUp(): Promise<void> {
  if (locked || submitting || !word || profile.level >= 5) return;
  unlockAudio();
  const next = (profile.level + 1) as Level;
  profile = { ...profile, level: next };
  saveProfile(profile);
  levelUpOffer = false;
  levelUpAnnounced = false;
  feedback = "none";
  beginWord(pickWord(catalog(), profile.level, recent));
  render();
  announce("Next level");
  await speak("Bigger words!");
  if (screen === "practice" && word) await speakLines(wordPrompt(word.word));
}

async function praiseWord(token: number): Promise<void> {
  await speak(praiseLine(correctTotal), "praise");
  if (token !== feedbackToken) return;
  await delay(PRAISE_PAUSE_MS);
}

async function levelKudos(token: number): Promise<void> {
  await speak(levelCompletePhrase(), "praise");
  if (token !== feedbackToken) return;
  await delay(LEVEL_END_PAUSE_MS);
  if (token !== feedbackToken) return;
  const name = spokenName(profile.name);
  if (nameBlob) await playBlob(nameBlob);
  else if (name) await speak(name, "praise");
  if (token !== feedbackToken) return;
  await delay(LEVEL_END_PAUSE_MS);
}

async function celebrateFinish(token: number): Promise<void> {
  const total = solvedTotal;
  const name = spokenName(profile.name);
  const still = () => token === feedbackToken && screen === "finish";
  await speak(finishLead(), "praise");
  if (!still()) return;
  await delay(LEVEL_END_PAUSE_MS);
  if (!still()) return;
  if (nameBlob) await playBlob(nameBlob);
  else if (name) await speak(name, "praise");
  if (!still()) return;
  await delay(LEVEL_END_PAUSE_MS);
  if (!still()) return;
  launchConfetti();
  await speak(finishTotalPhrase(total), "praise");
}

async function submitSpelling(attempt: string): Promise<void> {
  if (submitting || locked || !word || screen !== "practice") return;
  const current = word;
  const guess = attempt.toLowerCase().replace(/[^a-z]/g, "");
  if (!guess) return;
  submitting = true;
  const token = ++feedbackToken;
  window.clearTimeout(tileTimer);
  answerStop?.();
  answerStop = null;
  listening = false;
  try {
    if (guess !== current.word) {
      wrongCount += 1;
      reveal = true;
      feedback = "wrong";
      locked = true;
      render();
      announce(`${current.word} is spelled ${[...current.word.toUpperCase()].join(" ")}`);
      await speak(gentleLine(wrongCount), "gentle");
      if (token !== feedbackToken || screen !== "practice" || word !== current) return;
      await speakLines(spellingPrompt(current.word));
      if (token !== feedbackToken || screen !== "practice" || word !== current) return;
      reveal = false;
      feedback = "none";
      tileLetters = [];
      resetBoxes(current.word.length);
      locked = false;
      render();
      await speakLines(wordPrompt(current.word));
      return;
    }

    locked = true;
    correctTotal += 1;
    solvedTotal += 1;
    solvedByLevel[profile.level] += 1;
    feedback = "right";
    const finished = courseFinished(profile.level, solvedByLevel[profile.level]);
    const offer = !finished && levelComplete(solvedByLevel[profile.level]) && profile.level < 5 && !levelUpOffer;
    if (!finished && levelComplete(solvedByLevel[profile.level]) && profile.level < 5) levelUpOffer = true;
    if (finished) {
      screen = "finish";
      render();
      announce(`Great job. You spelled ${solvedTotal} words.`);
      await celebrateFinish(token);
      locked = false;
      if (screen === "finish") render();
      return;
    }
    render();
    announce(offer ? "Good job" : "Yes");
    if (offer || correctTotal % 2 === 0) launchConfetti();
    if (offer) await levelKudos(token);
    else await praiseWord(token);
    if (token !== feedbackToken) return;
    if (offer && !levelUpAnnounced) {
      levelUpAnnounced = true;
      await speak("Tap the big star to go up.");
      if (token !== feedbackToken) return;
    }
    feedback = "none";
    beginWord(pickWord(catalog(), profile.level, recent));
    locked = false;
    render();
    if (word) await speakLines(wordPrompt(word.word));
  } finally {
    submitting = false;
    if (token !== feedbackToken) locked = false;
  }
}

function pushLetter(letter: string): void {
  if (locked || submitting || !word || screen !== "practice" || method !== "tiles") return;
  if (reveal) {
    reveal = false;
    tileLetters = [];
    feedback = "none";
  }
  if (tileLetters.length >= word.word.length) return;
  tileLetters.push(letter.toLowerCase());
  render();
  window.clearTimeout(tileTimer);
  if (tileLetters.length === word.word.length) {
    const attempt = tileLetters.join("");
    tileTimer = window.setTimeout(() => {
      void submitSpelling(attempt);
    }, 350);
  }
}

function eraseLetter(): void {
  if (method !== "tiles" || locked || submitting) return;
  window.clearTimeout(tileTimer);
  if (reveal) {
    reveal = false;
    feedback = "none";
    tileLetters = [];
    render();
    return;
  }
  tileLetters.pop();
  render();
}

async function hearSpelling(): Promise<void> {
  if (!recognitionSupported() || locked || submitting || !word || screen !== "practice") return;
  if (listening) {
    listening = false;
    listenGen += 1;
    answerStop?.();
    answerStop = null;
    render();
    return;
  }
  const gen = ++listenGen;
  silence();
  unlockAudio();
  listening = true;
  micError = "";
  render();
  const session = listenForSpelling(8000);
  answerStop = session.stop;
  const heard = await session.result;
  if (gen !== listenGen) return;
  listening = false;
  answerStop = null;
  if (!word || screen !== "practice") return;
  if (!heard.text) {
    if (heard.denied) micError = "The microphone is blocked. Tap the letters instead.";
    render();
    if (!heard.denied) await speak(UNCLEAR_SPEECH, "gentle");
    return;
  }
  const judgement = judgeSpeech(heard.text, word.word);
  if (judgement.verdict === "unclear") {
    render();
    await speak(UNCLEAR_SPEECH, "gentle");
    return;
  }
  await submitSpelling(judgement.attempt);
}

async function captureName(): Promise<void> {
  if (recording) {
    stopRecording = true;
    return;
  }
  if (!recordingSupported() && !recognitionSupported()) {
    micError = "Type the name on this device.";
    render();
    return;
  }
  silence();
  unlockAudio();
  micError = "";
  stopRecording = false;
  recording = true;
  render();
  const heardTask = recognitionSupported() ? listenForSpeech(4500) : null;
  let blob: Blob | null = null;
  if (recordingSupported()) {
    try {
      blob = await recordOnce(4000, () => stopRecording);
    } catch {
      micError = "The microphone is blocked. Type the name.";
    }
  } else {
    await waitFor(4000, () => stopRecording);
  }
  heardTask?.stop();
  const heard = heardTask ? await heardTask.result : null;
  if (blob && blob.size > 0) {
    try {
      await saveNameRecording(blob);
      nameBlob = blob;
    } catch {
      micError = "Couldn't save the recording. Type the name.";
    }
  }
  const cleaned = cleanupSpokenName(heard);
  if (cleaned) profile = { ...profile, name: cleaned };
  saveProfile(profile);
  recording = false;
  stopRecording = false;
  if (screen === "start") render();
}

function addCustomWord(): void {
  const input = document.querySelector<HTMLInputElement>("#custom-word");
  const emojiInput = document.querySelector<HTMLInputElement>("#custom-emoji");
  const next = upsertCustomWord(customWords, input?.value ?? "", emojiInput?.value ?? "");
  if (!next) {
    wordNote = "Use 3 to 12 letters.";
    render();
    return;
  }
  customWords = next;
  saveCustomWords(customWords);
  wordNote = "";
  render();
}

async function checkForUpdate(): Promise<void> {
  if (updateReady) {
    await updateSW(true);
    return;
  }
  if (!swRegistration) {
    updateNote = "This app is up to date.";
    if (screen === "start") render();
    return;
  }
  updateNote = "Looking for an update…";
  if (screen === "start") render();
  try {
    await swRegistration.update();
  } catch {
    /* offline or the check was blocked */
  }
  window.setTimeout(() => {
    if (!updateReady) {
      updateNote = "This app is up to date.";
      if (screen === "start") render();
    }
  }, 1200);
}

function clearInk(): void {
  if (!word) return;
  resetBoxes(word.word.length);
  document.querySelectorAll<HTMLCanvasElement>("canvas[data-box]").forEach(paintBox);
  document.querySelectorAll(".write-letter").forEach((node) => {
    node.textContent = "";
  });
  document.querySelectorAll(".slot").forEach((node) => {
    node.textContent = "";
    node.classList.remove("filled");
  });
}

function inkPoint(canvas: HTMLCanvasElement, event: PointerEvent): StrokePoint {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function inkRadius(canvas: HTMLCanvasElement): number {
  const height = canvas.getBoundingClientRect().height || 140;
  return Math.max(6, height * 0.045);
}

function paintBox(canvas: HTMLCanvasElement): void {
  const index = Number(canvas.dataset.box);
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#241c16";
  ctx.fillStyle = "#241c16";
  const radius = inkRadius(canvas);
  ctx.lineWidth = radius * 2;
  const stored = boxes[index]?.strokes ?? [];
  const live = [...inkLive.values()].filter((stroke) => stroke.box === index);
  for (const stroke of [...stored, ...live]) {
    const points = stroke.points;
    if (points.length === 0) continue;
    if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(points[0].x, points[0].y, radius, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let step = 1; step < points.length; step++) ctx.lineTo(points[step].x, points[step].y);
    ctx.stroke();
  }
}

function dropPalmStrokes(): void {
  for (const [id, stroke] of inkLive) {
    if (stroke.type === "touch") inkLive.delete(id);
  }
  for (const box of boxes) box.strokes = box.strokes.filter((stroke) => stroke.type !== "touch");
}

function scheduleBox(index: number): void {
  window.clearTimeout(boxTimers[index]);
  const generation = boxGen[index] ?? 0;
  boxTimers[index] = window.setTimeout(() => {
    void checkBox(index, generation);
  }, INK_IDLE_MS);
}

function onInkDown(event: PointerEvent): void {
  const canvas = event.currentTarget;
  if (!(canvas instanceof HTMLCanvasElement)) return;
  const index = Number(canvas.dataset.box);
  if (!Number.isInteger(index) || !boxes[index]) return;
  if (!allowInkPointer(event.pointerType, inkPens.size > 0)) return;
  if (event.pointerType === "pen") {
    inkPens.add(event.pointerId);
    dropPalmStrokes();
  }
  event.preventDefault();
  boxGen[index] = (boxGen[index] ?? 0) + 1;
  window.clearTimeout(boxTimers[index]);
  const box = boxes[index];
  if (box.letter) {
    box.letter = null;
    box.strokes = [];
  }
  canvas.setPointerCapture(event.pointerId);
  inkLive.set(event.pointerId, { type: event.pointerType, box: index, points: [inkPoint(canvas, event)] });
  paintBox(canvas);
  const chip = canvas.parentElement?.querySelector(".write-letter");
  if (chip) chip.textContent = "";
}

function onInkMove(event: PointerEvent): void {
  const stroke = inkLive.get(event.pointerId);
  const canvas = event.currentTarget;
  if (!stroke || !(canvas instanceof HTMLCanvasElement)) return;
  event.preventDefault();
  const point = inkPoint(canvas, event);
  const last = stroke.points[stroke.points.length - 1];
  if (!last || Math.hypot(point.x - last.x, point.y - last.y) < 0.8) return;
  stroke.points.push(point);
  paintBox(canvas);
}

function onInkUp(event: PointerEvent): void {
  const canvas = event.currentTarget;
  const stroke = inkLive.get(event.pointerId);
  inkPens.delete(event.pointerId);
  inkLive.delete(event.pointerId);
  if (stroke && stroke.points.length > 0) boxes[stroke.box]?.strokes.push(stroke);
  if (canvas instanceof HTMLCanvasElement) paintBox(canvas);
  if (stroke && ![...inkLive.values()].some((live) => live.box === stroke.box)) scheduleBox(stroke.box);
}

function bindInk(): void {
  inkObserver?.disconnect();
  inkObserver = null;
  const canvases = [...document.querySelectorAll<HTMLCanvasElement>("canvas[data-box]")];
  if (canvases.length === 0) return;
  const paintAll = () => canvases.forEach(paintBox);
  paintAll();
  if (typeof ResizeObserver !== "undefined") {
    inkObserver = new ResizeObserver(paintAll);
    for (const canvas of canvases) inkObserver.observe(canvas);
  }
  for (const canvas of canvases) {
    canvas.addEventListener("pointerdown", onInkDown);
    canvas.addEventListener("pointermove", onInkMove);
    canvas.addEventListener("pointerup", onInkUp);
    canvas.addEventListener("pointercancel", onInkUp);
  }
}

async function checkBox(index: number, generation: number): Promise<void> {
  if (locked || submitting || screen !== "practice" || !word) return;
  if ((boxGen[index] ?? 0) !== generation) return;
  const box = boxes[index];
  const canvas = document.querySelector<HTMLCanvasElement>(`canvas[data-box="${index}"]`);
  if (!box || !canvas || box.strokes.length === 0) return;
  if ([...inkLive.values()].some((stroke) => stroke.box === index)) return;
  const rect = canvas.getBoundingClientRect();
  const reading = readLetterStrokes(
    box.strokes.map((stroke) => stroke.points),
    Math.max(1, Math.round(rect.width)),
    Math.max(1, Math.round(rect.height)),
    inkRadius(canvas),
  );
  if ((boxGen[index] ?? 0) !== generation || screen !== "practice") return;
  if (!reading.ok) {
    box.strokes = [];
    box.letter = null;
    boxGen[index] = generation + 1;
    paintBox(canvas);
    const chip = canvas.parentElement?.querySelector(".write-letter");
    if (chip) chip.textContent = "";
    await speak(INK_RETRY, "gentle");
    return;
  }
  box.letter = reading.letter;
  const chip = canvas.parentElement?.querySelector(".write-letter");
  if (chip) chip.textContent = reading.letter.toUpperCase();
  const slot = document.querySelectorAll(".slot")[index];
  if (slot) {
    slot.textContent = reading.letter.toUpperCase();
    slot.classList.add("filled");
  }
  if (word && boxes.length === word.word.length && boxes.every((entry) => entry.letter)) {
    await submitSpelling(boxes.map((entry) => entry.letter ?? "").join(""));
  }
}

app.addEventListener("pointerdown", () => {
  unlockAudio();
  if (screen === "start") playGreeting();
});

app.addEventListener("submit", (event) => {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement && (active.id === "custom-word" || active.id === "custom-emoji")) {
    event.preventDefault();
    addCustomWord();
    return;
  }
  event.preventDefault();
  if (screen !== "start") return;
  const submitter = event.submitter;
  if (canResume && !(submitter instanceof HTMLButtonElement && submitter.classList.contains("new-game"))) return;
  startPractice();
});

app.addEventListener("change", (event) => {
  const target = event.target;
  if (target instanceof HTMLSelectElement && target.id === "voice-pick" && target.value) saveVoiceUri(target.value);
});

app.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.id === "child-name") {
    profile = { ...profile, name: target.value.slice(0, 40) };
    saveProfile(profile);
    const heard = document.querySelector(".heard-name");
    if (heard) heard.textContent = profile.name.trim();
  } else if (target.id === "child-age") {
    const age = Number(target.value);
    if (Number.isInteger(age) && age >= 3 && age <= 5) {
      profile = { ...profile, age };
      saveProfile(profile);
    }
  }
});

app.addEventListener("click", (event) => {
  const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-act]");
  if (!hit || !hit.dataset.act) return;
  const act = hit.dataset.act;
  if (act === "letter") {
    pushLetter(hit.dataset.letter ?? "");
  } else if (act === "erase") {
    eraseLetter();
  } else if (act === "record") {
    void captureName();
  } else if (act === "replay-hello") {
    greetingStarted = true;
    void speak(GREETING);
  } else if (act === "replay") {
    if (word && !locked) void speakLines(wordPrompt(word.word));
  } else if (act === "play-name") {
    unlockAudio();
    if (nameBlob) void playBlob(nameBlob);
  } else if (act === "hear") {
    void hearSpelling();
  } else if (act === "level") {
    const level = Number(hit.dataset.level);
    if (level === 1 || level === 2 || level === 3 || level === 4 || level === 5) {
      profile = { ...profile, level };
      saveProfile(profile);
      render();
    }
  } else if (act === "age") {
    const delta = Number(hit.dataset.delta);
    profile = { ...profile, age: Math.min(5, Math.max(3, profile.age + delta)) };
    saveProfile(profile);
    render();
  } else if (act === "level-up") {
    void goUp();
  } else if (act === "test-voice") {
    void speak("Hi! Let's spell together.", "praise");
  } else if (act === "home") {
    goHome();
  } else if (act === "resume") {
    resumePractice();
  } else if (act === "mode" || act === "parent-method") {
    const next = hit.dataset.mode;
    if (next === "say" || next === "tiles" || next === "write") {
      if (act === "parent-method") {
        profile = { ...profile, inputMethod: next };
        saveProfile(profile);
        render();
      } else if (next !== method && !locked && !submitting) {
        method = next;
        reveal = false;
        feedback = "none";
        tileLetters = [];
        window.clearTimeout(tileTimer);
        if (word) resetBoxes(word.word.length);
        render();
      }
    }
  } else if (act === "add-word") {
    addCustomWord();
  } else if (act === "remove-word") {
    const spelling = hit.dataset.word ?? "";
    customWords = customWords.filter((entry) => entry.word !== spelling);
    saveCustomWords(customWords);
    render();
  } else if (act === "ink-clear") {
    clearInk();
  } else if (act === "update-app") {
    void checkForUpdate();
  } else if (act === "again") {
    playAgain();
  }
});

function playAgain(): void {
  silence();
  stopPlayback();
  answerStop?.();
  answerStop = null;
  profile = { ...profile, level: sessionStartLevel };
  saveProfile(profile);
  feedbackToken += 1;
  startPractice();
}

window.addEventListener("keydown", (event) => {
  if (screen !== "practice" || locked || submitting) return;
  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
  if (event.key === "Backspace") {
    eraseLetter();
    event.preventDefault();
  } else if (/^[a-zA-Z]$/.test(event.key)) {
    pushLetter(event.key);
    event.preventDefault();
  }
});

document.querySelector("#apply-update")?.addEventListener("click", () => {
  void checkForUpdate();
});

function boot(): void {
  const params = new URLSearchParams(location.search);
  if (params.get("update") === "1") {
    updateNote = UPDATE_BANNER;
    showUpdateBanner(true);
  }
  const sample = params.get("sample");
  if (sample === "tiles" || sample === "say" || sample === "write" || sample === "star") {
    const chosen: InputMethod = sample === "say" ? "say" : sample === "write" ? "write" : "tiles";
    profile = { ...profile, name: profile.name || "Mia", level: 1, inputMethod: chosen };
    method = chosen;
    screen = "practice";
    solvedTotal = sample === "star" ? 6 : 2;
    solvedByLevel[1] = solvedTotal;
    levelUpOffer = sample === "star";
    word = { word: sample === "star" ? "dog" : "cat", theme: "animals", emoji: sample === "star" ? "🐶" : "🐱" };
    recent = [word.word];
    resetBoxes(3);
    render();
    return;
  }
  if (sample === "finish") {
    screen = "finish";
    solvedTotal = 6;
    render();
    return;
  }
  render();
  if (screen === "start") playGreeting();
  void loadNameRecording()
    .then((blob) => {
      nameBlob = blob;
      if (blob && screen === "start" && !recording) render();
    })
    .catch(() => {});
}

function watchViewport(): void {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const apply = () => {
    const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    document.documentElement.style.setProperty("--vvh", `${Math.round(viewport.height)}px`);
    document.documentElement.classList.toggle("keyboard-open", inset > 80);
  };
  viewport.addEventListener("resize", apply);
  viewport.addEventListener("scroll", apply);
  apply();
}

watchViewport();
watchVoices(() => refreshVoiceSelect());
boot();
