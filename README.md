# Clarity

**Every word in class, captioned and noted.**

Clarity shows what people are saying as text on your screen, while they say it. Afterwards, it can turn the class or meeting into notes and flashcards.

**[Open Clarity](https://hearing-assist-rho.vercel.app)**: it runs in your browser, with nothing to install and no account.

![The Clarity home page: live captions from a biology lecture with one line highlighted in yellow, and a small card of notes made from it](docs/clarity-home.webp)

## Who it is for

- **Deaf people:** read what is said as it is said.
- **Hard of hearing people:** big, clear captions for when the sound isn't enough.
- **People with ADHD:** if you drift off, scroll back, catch up, and let the notes keep track.

It works for lectures, presentations, meetings and seminars. Captions are in English.

## What you can do

- **Read live captions.** Choose the text size, font and colors that suit you.
- **Mark important moments.** Tap Mark, and that line is highlighted. Clarity also spots phrases like "this will be on the test".
- **Get notes.** AI writes them from the transcript, in low, medium or high detail. You can edit them like any document.
- **Ask questions.** Ask about the session and get an answer from what was said.
- **Study with flashcards.** Pick your sessions and review their key terms and questions.
- **Group your notes.** Put a whole course together and read it as one document.
- **Export.** Copy notes to Google Docs, download a Word file, or print.

## How to use it

1. Open Clarity and choose what you're listening to.
2. Check that everyone in the room agrees to be transcribed, then start live captions.
3. When it's over, stop the microphone and tap **Save**. Your transcript and notes are in the Notes tab.

To open it like an app on iPhone, go to the site in Safari and tap **Share → Add to Home Screen**. In Chrome, choose **Install**.

## Your privacy

- **Audio** is sent to Google Gemini to become text. Clarity doesn't keep it.
- **Transcripts and notes** are saved only in your browser, on your device. They don't sync to other devices, and clearing your browser's data deletes them. You can download a backup in Settings.
- **AI is optional.** If you leave it on, the transcript is sent to Google Gemini to write notes, cards and answers. Turn it off before you start to get only the transcript.

AI can mishear words or get things wrong, so check anything important.

---

## For developers

Clarity is a website built with React, TypeScript and Vite. Five small serverless functions on Vercel call Google Gemini, so the API key stays on the server.

### How it works

- **Live captions:** the browser streams the microphone straight to Gemini Live using a one-session token from `/api/live-token`. If that can't connect, it sends short clips to `/api/transcribe` instead.
- **Notes, questions and cards:** `/api/notes`, `/api/ask` and `/api/cards` send the transcript to Gemini. An answer's quote is shown only if it appears in the transcript.
- **Storage:** sessions, notes and settings are in the browser's IndexedDB. A recording is kept as a draft while it runs, so closing the tab doesn't lose it.

### Run it on your laptop

You need Node.js 22 or newer and a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

```sh
npm install
cp .env.example .env.local   # then paste your key after GEMINI_API_KEY=
npm run dev
```

Open http://localhost:5173. The microphone works on `localhost` in Chrome and Safari. A phone on your Wi-Fi can open the Network address Vite prints, but browsers only allow the microphone over https, so test the microphone on a phone using a Vercel deployment.

### Deploy on Vercel

1. In Vercel, choose **Add New → Project** and import this GitHub repository. Vercel detects Vite.
2. Under **Environment Variables**, add `GEMINI_API_KEY`. Optional settings are listed in [.env.example](.env.example).
3. Deploy. Every push to `main` deploys again, and every other branch gets a preview URL.
4. In Google AI Studio, set a spending limit for the key. The site has no login, so anyone with the URL can use it.

### Develop

```sh
npm test            # unit tests (Vitest)
npm run typecheck
npm run build
npm run e2e         # phone-sized browser tests with a fake microphone; uses installed Google Chrome
```

Code map: the landing page in `src/landing`, app screens in `src/app`, shared controls in `src/components/ui.tsx`, microphone and clip upload in `src/capture`, browser storage in `src/storage`, the AI client in `src/ai`, and the serverless functions in `api/` (shared code in `api/_lib`). For real-device testing, follow [docs/device-check.md](docs/device-check.md).

Colors, components and motion rules are in [DESIGN.md](DESIGN.md).
