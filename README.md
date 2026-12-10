# Nebula

Your notes as a living 3D galaxy. Every note is a star; notes with similar meaning drift together into glowing constellations. Search by meaning, ask questions, and get answers with clickable citations, all from AI models that run **entirely in your browser** (WebGPU). No API keys, no server, and nothing leaves your machine.

## Run it

```powershell
cd D:\nebula
npm install
npm run dev
```

Open http://localhost:5199 in **Chrome or Edge** (WebGPU). Other browsers fall back to a smaller CPU model.

## What it does

| Feature | How |
| --- | --- |
| Semantic galaxy | Each note is embedded with `bge-small-en-v1.5` (384-d; picked over MiniLM by a clustering-purity eval in `scripts/eval-embeddings.mjs`), projected to 3D with UMAP, and clustered with k-means into constellations. Lines are a minimum spanning tree per cluster. |
| Search by meaning | `Ctrl K`, then type. Hybrid cosine + lexical ranking. Matching stars pulse while the rest of the sky dims. |
| Ask your notes (RAG) | Retrieves the top notes, then streams an answer from **Qwen3** (q4f16, WebGPU) with `[n]` citations. Click a citation to fly to that star. |
| Constellation names | Zero-shot first: ~110 topic names are embedded once and each cluster takes the topic nearest its centroid (with a hubness correction so generic topics don't win everywhere). **Name with AI** then lets Qwen pick from or improve on the top-5 shortlist, and the embedding model fact-checks the pick: an LLM name is kept only if it fits the cluster about as well as the best topic. |
| Nearest stars | Each note shows its closest neighbours, with dashed threads drawn in 3D. |
| Wormhole | Open a note, press **Wormhole**, pick a destination (or **Surprise me** for the furthest idea). Dijkstra over a k-nearest-neighbour graph of the note vectors finds the chain of small, related steps between them, with edges costed (1 − cosine)² so several sensible hops beat one big leap. The path is drawn as a glowing tube with comets, the AI names the shared theme of each hop, and **Take the tour** flies the camera along it. |
| Time-lapse | **Replay how it formed** (under the constellations) rebuilds the sky one star at a time in the order the notes were written. Clouds fill in as their stars are born. |
| Voice notes | **Dictate** in the new-note panel records from the mic, and Whisper (`whisper-base`, multilingual, WebGPU) transcribes it in the browser. The audio never leaves the device. About 80 MB on first use, then roughly 2 s per 10 s of speech. |
| Quiz me | The AI writes a question from one of your notes; answer in your own words. Grading is by meaning first (embedding similarity between your answer and the note, which split right from wrong answers cleanly in testing), with the model asked only in unclear cases, and you make the final call. Leitner spaced repetition: a miss comes back in 10 minutes, then 1, 3, 7, 21 and 60 days. Notes you know glow brighter in the sky. |
| Dark matter | Finds pairs of constellations that are related in meaning but have no note near the midpoint between them, marks those gaps in the sky, and suggests a question that would bridge them. **Write this note** opens a draft. |
| PDF import | Drop a PDF (or use the ⋯ menu). pdf.js extracts the text in the browser; larger-font lines become section headings, long sections split at paragraphs, and each section becomes a star titled with its heading and pages, so chat citations point to pages. Scanned PDFs without a text layer are not supported. |
| Poster | ⋯ menu, **Save this view as a poster**: re-renders the current view at 4K with constellation names and a caption, and saves a PNG. |
| Import / export | Drag `.md`/`.txt`/`.pdf` files anywhere, or use the ⋯ menu. Export everything as JSON. |
| Local-first | Notes and vectors live in IndexedDB (Dexie). Nothing is sent anywhere except the one-time model downloads from Hugging Face. |

## First-run downloads

- Embedding model: ~34 MB (on page load)
- Chat model: ~570 MB (Qwen3-0.6B, WebGPU q4f16 or CPU q4). Downloaded only when you click **Wake the local model** or ask something.
- Optional **Smarter** mode (⋯ menu) loads Qwen3-1.7B (1.4 GB). In testing it hit the browser's memory limit (`std::bad_alloc`). Nebula is built to fall back to the fast model when that happens, but that fallback path has not been exercised yet.
- Caching: the small files and the embedding model are cached by the browser. In the Claude desktop browser pane the LLM weights were *not* cached and re-downloaded on each reload. Check DevTools → Application → Cache Storage → `transformers-cache` in Chrome to see whether yours stick.

## Big brain mode (Claude)

Nebula can send chat and constellation naming to Claude Opus 5.5 instead of the local model. Embeddings, search and the galaxy layout stay local.

1. Create a key in the Claude Console (console.anthropic.com → API keys).
2. Create `.env` in this folder (it is already in `.gitignore`):
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   # optional: NEBULA_CLAUDE_MODEL=claude-sonnet-5-5
   ```
3. Restart `npm run dev`, then pick **⋯ → Big brain**.

How it works: `server/claude-proxy.ts` is a Vite plugin, so the proxy runs inside the dev server (and `npm run preview`). It reads the key on the Node side and streams Claude's answer to the browser as NDJSON. The key never reaches the browser bundle. The proxy only accepts same-origin JSON requests, so other websites can't spend your key through it.

Notes on behavior:
- **Privacy:** in this mode the notes that match your question (up to 8, about 4,000 characters each) and the question itself go to Anthropic. The chat header says so while the mode is on.
- Chat runs at effort `medium` with a 4,000-token cap. Naming runs at `low`, and the embedding model still checks Claude's names.
- Server-side refusal fallback is on (`fallbacks: "default"`): if a safety classifier declines, the API retries on Anthropic's recommended fallback model. If the whole chain declines, the chat shows that Claude declined.
- With no key, the pill reads "Claude needs a key" and chat explains what to add.

## Stack

Vite 8 · React 19 · Anthropic SDK (Claude proxy) · TypeScript · Tailwind v4 · react-three-fiber + drei + postprocessing (bloom) · motion · transformers.js v4 (in a Web Worker) · umap-js · Dexie · zustand

## Layout

```
src/
  workers/ai.worker.ts   embeddings + LLM, off the main thread, streaming tokens
  lib/ai.ts              worker RPC (embed, generate, interrupt)
  lib/layout.ts          UMAP → 3D, k-means, zero-shot topic labels
  lib/topics.ts          topic vocabulary for constellation names
  lib/notes.ts           CRUD, semantic search, related notes, import
  lib/wormhole.ts        shortest semantic path between two notes
  lib/dictation.ts       mic recording -> 16 kHz samples -> Whisper
  lib/quiz.ts            question writing, grading, Leitner scheduling
  lib/darkmatter.ts      gaps between constellations, bridge questions
  lib/pdf.ts             PDF -> sections with headings and page ranges
  lib/poster.ts          high-resolution capture of the current view
  lib/seed.ts            demo notes (remove via ⋯ → Remove demo notes)
  components/Galaxy.tsx  the 3D scene: stars, nebula clouds, constellations, camera flights
  components/*Panel.tsx  note / chat / new-note panels
server/
  claude-proxy.ts        Vite plugin: /api/claude/* proxy, key from .env (big brain mode)
scripts/
  eval-embeddings.mjs    clustering-purity benchmark used to pick the embedding model
```

## Why bge-small

`scripts/eval-embeddings.mjs` embeds the demo notes and measures how well clustering recovers their six hand-labelled themes:

| Model | k-means purity |
| --- | --- |
| all-MiniLM-L6-v2 | 0.54 |
| snowflake-arctic-embed-xs | 0.51 |
| gte-small | 0.64 |
| **bge-small-en-v1.5** | 0.64 (0.69 after UMAP) |
| embeddinggemma-300m | 0.69, but ~10x slower and ~300 MB |

```powershell
node scripts/eval-embeddings.mjs Xenova/bge-small-en-v1.5,q8 Xenova/all-MiniLM-L6-v2,q8
```
