# SpellPrac

Spelling practice for children aged 3 to 5. The layout is for an iPad, in portrait and landscape: a big picture, big letter tiles, and big buttons. A laptop is for trying the app and for a parent to set the name, the level, and the voice. A phone still runs it.

Play it at [rajasrinivasan.github.io/spellPrac](https://rajasrinivasan.github.io/spellPrac/) after the Pages workflow has run. In the repository settings, **Pages → Build and deployment → Source must be GitHub Actions**, not “Deploy from a branch”.

It is the spelling sibling of [MathPrac](https://github.com/RajaSrinivasan/mathPrac): Vite, TypeScript, an installable service worker, and the same GitHub Actions deploy.

## Start

A big microphone records the child with `MediaRecorder` and stores that clip in IndexedDB. If the browser can turn speech into text, the name is filled in as well. The grown-up card is always there: type a name, enter an age (3–5), choose a level from 1 to 5, pick an English voice, and choose how the child spells (Say, Tap, or Write). Premium or Enhanced voices such as Ava or Zoe are preferred when the iPad has them. The profile, the voice, and any extra words are kept in `localStorage`.

Saying the name needs a microphone. Typing it does not. Speech-to-text is hidden when the browser does not offer it, which includes some iOS Home Screen installs.

The grown-up card also has **Update app** and a version label. When a new service worker is waiting, a banner says **Update available**. Tapping Update app reloads into that version. If nothing new is waiting, the button checks and says the app is up to date.

## Practice

Every word is read slowly with `speechSynthesis` (“Spell.” then the word). The speaker button says it again. The picture is an emoji, so the child can see the word without seeing the spelling.

Six correct words at the current level light the progress stars. The app says “Good job”, waits, then plays the child’s own name recording (or says the name if there is no recording). After another short pause, a large star button moves up one level. It does not happen by itself. Level 5 ends on the finish screen: “Great job”, the name, then how many words were spelled. A gold star on the play screen counts correct words for the whole session. A wrong answer does not reset the count.

A wrong spelling stays on the same word. The app says something gentle, shows the letters, and speaks them one by one. There is no buzzer. An unclear mark or an unclear recording is not counted wrong.

Recent words are skipped so the same spelling does not come straight back.

### How the child answers

A parent sets the default. During a game the child can switch with Say, Tap, and Write. The iPad system keyboard is never opened on the play screen. Letter tiles are buttons inside the app. A hardware keyboard on a laptop still types into Tap mode, which is only for testing.

**Say.** The microphone listens for letter names (`see ay tee`, `c a t`, `see-ay-tee`, including “double you” for W). Listening restarts across the pauses between letters, for about eight seconds. If the transcript is the whole word (`cat`), that counts too. iOS often returns the word instead of the separate letter names, and a three-year-old may say the word. A partial spelling (“see ay”) is treated as unclear and is not marked wrong. A different complete spelling, or a different single word, is a gentle miss. Speech recognition is missing in some Home Screen installs; Tap and Write still work. The recognizer’s accuracy on single letters varies a lot by device.

**Tap.** Twenty-six large letter buttons, A to Z, plus Erase. The empty boxes show how many letters the word has. When the boxes are full, the word is checked. Nothing on this screen is a text field, so iPad does not slide up its keyboard.

**Write.** One box per letter, which is steadier for small children than splitting a whole word into letters after the fact. The pad takes Apple Pencil or a finger, ignores a palm while the pencil is down, and reads each box on the device after the pencil has been still for a moment. A tiny network (two convolutions, trained on EMNIST letters plus block and stick letters) classifies the mark. A clear letter is shown. An unclear mark asks the child to write it again and is not counted wrong. A confident wrong letter is a miss only once every box has a letter. Uppercase block letters work best. Very small marks, cursive, and unusual handwriting are the weak cases: the app would rather ask again than mark those wrong.

## Levels

| Level | Words |
| --- | --- |
| 1 | 3 letters |
| 2 | 3 or 4 letters |
| 3 | 4 letters |
| 4 | 4 or 5 letters |
| 5 | 5 letters, with some longer ones |

Themes are Mommy, Daddy, fruits, veggies, animals, and toys. The lists live in `src/words.ts`. A parent can add more words (and an emoji) on the grown-up screen. Those are stored in `localStorage` and join the list when their length matches the level.

## Layout

The installed app uses `viewport-fit=cover`, safe-area insets, and `100dvh` / `100svh`, so the status bar and the home indicator do not cover the buttons. Portrait keeps the picture above the letters. Landscape puts the picture on the left and the letters on the right. On a wide laptop the start screen is the greeting beside the grown-up card.

## Develop

```bash
npm install
npm test
npm run dev
```

The dev server uses base path `/spellPrac/`, so open `http://localhost:5173/spellPrac/`. `npm run build` typechecks and writes `dist/`. `npm test` checks the levels, the letter-name parser, the voice ranking, and the bundled handwriting samples.

`?sample=tiles`, `?sample=say`, `?sample=write`, `?sample=star`, and `?sample=finish` open a fixed screen, which is handy for screenshots. `?update=1` shows the update banner.

`scripts/train-letters.py` retrains the on-device letter model (it needs PyTorch and the EMNIST files). The weights it writes are already in the repo, so a normal install does not need Python.

GitHub Actions runs the tests and the build on pull requests. Pushes to `main` also deploy with `actions/upload-pages-artifact` and `actions/deploy-pages`. The service worker waits for the parent’s Update app tap (`spellprac-v1` cache) and checks for an update when the app comes back to the foreground.
