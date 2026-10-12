# Math Tutor

First milestone: typed math problems, full explanations, follow-up questions, and model-directed text/math formatting.

The application lives at the repository root. See [DESIGN.md](DESIGN.md) for the broader roadmap.

## Run locally

Requires Node.js 22.13 or later (Node 24+ recommended for the TypeScript test runner).

```sh
npm run install:ci
npm run dev
```

Open http://127.0.0.1:5173. The app uses live AI for every explanation. A server-side API key is required; missing credentials display a setup message.

## Enable live AI

Copy `.env.example` to `.env.local`, supply your own `OPENAI_API_KEY` there, and restart the dev server. `OPENAI_MODEL` defaults to `gpt-6-luna` and is configurable. Keep credentials server-side. The local server loads `.env.local` automatically; no hosted secret configuration is needed.

The adapter uses the OpenAI Responses API with structured output, `store: false`, input limits and a timeout. API usage incurs provider costs. The current application retains conversation in browser memory only; no account history is implemented in this milestone.

## Current scope

The model supplies explanations and final answers. The backend validates the response structure; no local mathematical solver, independent answer checker, or offline fallback is included.

This milestone does not implement photos, full work checking, practice generation, accounts, persistent history, or interactive graphs. Those remain in the design roadmap. Before public deployment with a paid API key, add persistent rate limits and a usage budget; the local server listens on loopback only.

## Checks

```sh
node --import tsx --test tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit
npm run build
```

To serve the production build locally, run `npm run start`.

API documentation: [Structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

## Response formatting

The model returns typed segments in `formatted_problem`, `intro`, each step's `content`, `answer`, and `closing`: `{ "type": "text" | "inline_math" | "display_math" | "line_break" | "paragraph_break", "value": "..." }`. Prose is never automatically parsed as math. The same renderer supports pure prose, pure mathematics, and mixed content throughout an explanation and its final answer. Math values use LaTeX without delimiters; text values preserve spaces and punctuation.

The problem context box uses `formatted_problem` from the initial model response. The original typed problem remains unchanged for solving and follow-ups; formatting is included in the same API call as the explanation.

Layout is also model-directed: `line_break` and `paragraph_break` segments have an empty `value` and insert a new line or paragraph gap. `display_math` puts equations on their own lines and supports aligned multi-line LaTeX. These work within steps, explanations, formatted problems, and final answers.
