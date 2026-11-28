# Math Tutor

First milestone: typed and photographed math problems, full explanations, follow-up questions, and model-directed text/math formatting.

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

The adapter uses the OpenAI Responses API with structured output, `store: false`, input limits and a timeout. Transient 5xx errors, such as "servers are currently overloaded", are retried up to twice with a short delay (`lib/openai.ts`); if they persist, the app says the service is overloaded rather than a generic failure. API usage incurs provider costs. The current application retains conversation in browser memory only; no account history is implemented in this milestone.

## Current scope

The model supplies explanations and final answers. The backend validates the response structure; no local mathematical solver, independent answer checker, or offline fallback is included.

This milestone does not implement practice generation, accounts, or persistent history. Those remain in the design roadmap. Before public deployment with a paid API key, add persistent rate limits and a usage budget; the local server listens on loopback only.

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

The problem context box uses `formatted_problem` from the latest model response, incorporating explicit learner corrections. The original submission remains unchanged for solving and follow-ups; the initial interpretation separates the original question from any attempted solution.

Layout is also model-directed: `line_break` and `paragraph_break` segments have an empty `value` and insert a new line or paragraph gap. `display_math` puts equations on their own lines and supports aligned multi-line LaTeX. These work within steps, explanations, formatted problems, and final answers.

## Photo and text submissions

Attach one JPEG, PNG, or WebP photo (up to 5 MB), optionally add text such as “Explain question 3,” then select **Explain & check**. Selecting a file only creates a local preview; it does not transcribe the photo into the textarea or call the model. The tutoring request sends the original image and accompanying text together. The response presents its interpretation in **We’re working on**, followed by an explanation or a clarification question if the image is ambiguous.

Photos stay in browser memory for the current conversation and are resent with follow-ups so the tutor can re-examine the original. Removing or replacing the draft attachment does not change an existing conversation. New problem clears the photo and conversation. Images are not persisted to disk. Image input and resending photos incur provider usage costs.

## Combined explanations and work checking

Enter the question and any attempted solution in the same text box, optionally with a JPEG, PNG, or WebP photo (up to 5 MB). Select **Explain & check**. Work is optional: every readable problem receives a full walkthrough and final answer. When an attempt is present, the response also reviews the submitted steps and assesses the learner’s final answer separately.

One structured model call interprets the question and attempt, generates the complete solution, and assesses the attempt together. The interpretation preserves the submitted work without correcting it. The walkthrough follows the attempted method and notation where practical, showing corrected continuations when necessary. The prompt requires the solution and assessments to agree, allowing mathematically equivalent answer forms. Givens, suggested formulas, and directions in the question are not learner work. Unreadable or ambiguous input produces a clarification question instead of a speculative grade. No interpretation editor or confirmation screen is shown; a dedicated interpretation correction system remains future work.

Feedback is tied to stable step IDs and supports correct, incorrect, missing justification, dependent on an earlier error, and unable to assess. Final-answer statuses include correct, incorrect, incomplete, missing, equivalent but unfinished, conflicting answers, unable to assess, and not applicable. There is no first-error pointer. Reviews are model assessments, not independent mathematical verification.

`POST /api/work-check` accepts combined text in `problem`, optional separately supplied `work`, and optional `problem_image`/`work_image` multipart fields. It returns `interpretation`, `response` (the complete explanation or clarification), and `review` (null when no attempt exists). All three fields come from one model response, with no separate interpretation, solution, or review calls. Structural validation checks step IDs and rejects an overall correct assessment that conflicts with its component assessments; mathematical correctness remains model-generated. Follow-up questions use `/api/tutor` with the interpreted problem and prior explanation/review as context. Submissions and feedback remain in browser memory until reset or reload.

## Practice problems

After an explanation (not a clarification), **Practice this concept** opens a full-screen practice view. Problems are given one at a time, and their difficulty follows a mastery score. Mastery and the session live in browser memory only, so refreshing the page clears them.

**Generation.** `POST /api/practice` takes `{problem, levels, skill?, avoid?}`, where `problem` is the latest interpreted problem and `levels` lists up to eight difficulty levels (1 Warm-up, 2 Easier, 3 Similar, 4 Challenging, 5 Stretch). One model call returns one question per level plus a short skill name; no answers are generated. The prompt asks for varied structure, not just new numbers (for a two-variable critical-points problem: different function families, different numbers and kinds of critical points, different framings), and each problem carries a `variation` note that must differ within the batch. The client sends the skill name back so later batches keep it, and sends earlier questions in `avoid`. Validation checks the exact count and rejects empty problems, duplicates, and copies of the original or earlier problems.

**One problem at a time, one ahead.** Each request generates a single problem (`batchLevels` in `lib/practice/mastery.ts`), so it reflects the latest information. The screen keeps one problem ready while the learner works. A ready problem records the level and weak spots it was generated for, and is discarded and regenerated when either changes (for example after a wrong check or a level change), so the learner may occasionally wait for a fresh one. The request also lists earlier questions and their `variation` notes so structures are not repeated, since single-problem batches can no longer compare against siblings.

**Weak spots.** The work checker's review includes `weak_spots`: short labels such as "sign errors when distributing a negative", only for established errors. The screen records them from wrong checks, and also records a struggle when a solution is revealed without solving. Labels recur by normalized text, the top three by frequency are sent to the generator with each request, and the sidebar lists them under "Focusing on". A clean solve (no wrong check, at most one hint) of a problem built to target a weak spot lowers its count, and a spot at zero is dropped. Labels are model-written, so near-duplicates can be tracked separately, and an incorrect grade can create a spurious weak spot.

**Mastery.** Each skill has a 0 to 100 estimate, starting at 40 (level 3). The next problem is the pooled one closest to level `1 + floor(mastery / 20)`. A finished problem scores 1.0 if solved unaided, 0.75 with one hint (minus 0.1 per extra hint, floor 0.4), at most 0.5 if solved after a wrong check, and 0 if the solution was revealed. Mastery updates Elo-style: solving a problem above the current estimate raises it more, and failing an easy one lowers it more, so reaching the top bands requires solving level 4 and 5 problems. Skipping a problem changes nothing. Labels: Getting started, Developing, Proficient (50+), Mastered (75+).

**Actions per problem.** **Check my answer** sends the question and attempt to `/api/work-check` (typed, a photo of the work, or both; the photo goes up as `work_image` and is also resent with a dispute) and shows the step review; only an overall correct review counts as solved. **Give me a hint** calls `/api/tutor` with earlier hints as history (up to five). **Show the solution** reveals the walkthrough and ends the problem. After a check that is not correct, **I disagree with this assessment** asks the learner to explain why, then `POST /api/work-check/dispute` makes one model call that re-derives the solution independently and weighs the earlier assessment and the objection on their merits, without deferring to either. It returns a full evaluation plus a ruling (`revised` or `original_stands`) with an explanation. If the work is now judged correct, the problem is solved, the disputed wrong check no longer counts against the score, and the weak spots it recorded are removed. Otherwise the new assessment replaces the old one. A problem allows two disputes, and the learner cannot force a score change: only the model's own revised judgment can. The model can still be wrong on the second look, so this reduces rather than removes grading errors. Once a problem is solved or revealed, a question box under the solution lets the learner ask follow-ups about it. These go to `/api/tutor` with the displayed solution and earlier questions as history, never change the score, and are limited by the tutor's conversation length cap. After a wrong check the button becomes **Check again** (disabled until the answer changes) and **Skip** becomes **Next problem**, which moves on and counts as a miss (score 0); skipping before any check changes nothing. A session summary shows solved count, average score, and the mastery change.

Rendering adds a space between prose and inline math when the model omitted one (`spaceInlineMath`). Answers are hidden in the interface, not from the network: a check response also contains the model's full solution. Correctness is model-generated and not independently verified, so a generated problem could be ill-posed.

## Interactive graphs

Graphs are an optional content segment, like text or math. The model may include `{ "type": "graph", "value": "<JSON>" }` in any content field, including steps and the intuition section, when a picture builds intuition. A graph explains itself: the JSON carries a required `caption` (what it shows and what to notice) and optional `experiments` (up to four suggested things to try, shown as "Things to try"), so it makes sense wherever the model places it. The JSON also holds 1–4 expressions, optional single-letter parameters with ranges and captions, `x`/`y` windows, optional `shade` regions and an optional draggable `point`.

Expressions are plain ASCII, tokenized and parsed against a fixed grammar and function allowlist (`lib/graph/expression.ts`); nothing is evaluated as JavaScript. Supported: `+ - * / ^`, implicit multiplication, `sin cos tan asin acos atan ln log exp sqrt abs floor ceil sign max(a,b) min(a,b)`, `|x|`, trig without parentheses (`sin 2x`, `sin^2 x`, `sin^-1 x` as the inverse), `pi` and `e`, and piecewise definitions with `if(condition, value, otherwise)` using `< > <= >= ==`. An expression is a function of `x` (optionally `y = ...`), or any other single equation in `x` and `y`, such as a circle `x^2+y^2=r^2`, drawn as an implicit curve by marching squares. Shading and the draggable point need a function, not an implicit curve. Implicit curves get their x-intercepts and their intersections with functions marked; two implicit curves are drawn but their intersections are not.

Each graph is validated independently (`lib/graph/spec.ts`): an invalid or surplus graph is dropped and the rest of the explanation still displays. The browser draws the curves (`components/GraphPanel.tsx`), so sliders and numeric inputs update instantly with no model request. Roots, extrema, intercepts and intersections are found numerically; lines are broken at asymptotes, domain gaps and jumps (so piecewise steps are not joined); shaded regions have exact boundaries and a written solution such as "x < -2 or x > 2" for the visible window; and the equation is shown with the current parameter values. Learners can hover to read values, drag the point (with an optional tangent line, snapping to roots and extrema), drag or use arrow keys to pan, zoom, and reset; the SVG carries a text description of the current state. A graph is evidence for intuition, not verification. **Explain this view** is not implemented yet.

## Diagrams

A `diagram` segment is a second kind of visual for anything that is not a function or curve on axes. Like a graph it is optional, validated on its own (an invalid or surplus one is dropped), and explains itself with a required `caption`, optional `stages` and `experiments`. Whether to include one is the model's judgment. Set `LOG_DROPPED_VISUALS=1` to log any graph or diagram the validator rejects.

The model never writes SVG, HTML or code. It supplies a JSON scene (`lib/diagram/spec.ts`): sliders, `let` values, and up to 40 elements drawn in order, each with exactly one type key. Every number is an expression over sliders and `let` values, and labels can embed `{expression}`, `{len A B}`, `{ang A B C}`, `{x A}` and `{y A}`, so the figure is computed from the same numbers as the text. Elements: point, segment, arrow, polygon, rect, circle, arc, angle and right-angle marks, dimension lines, text, curve, axes and infinite `line`s; `region` (the area between two curves written in x); `vector`, `vectorsum` (tip-to-tail or parallelogram, with the resultant) and `transform` (reflect, rotate, dilate or translate a shape, drawn beside its image); constructions that define a point from other points (`midpoint`, `foot`, `along`, `intersect`, `rotated`, `reflected`, `center` for centroid, circumcenter, incenter or orthocenter), each needing an id and following its base points when they are dragged (`lib/diagram/geometry.ts`); a `tree` that lays itself out; and components (`numberline`, `areamodel`, `balance`, `unitcircle`, `venn`, `bars` for bar charts and histograms, `fractionbar`, and `riemann` sums with a slider for n). Points can be dragged: a coordinate that is exactly a slider's name moves that slider, so everything derived from it updates. `stage`/`until` on an element build the picture up as the learner steps through stages.

`lib/diagram/scene.ts` turns a scene, slider and drag state and a stage into drawing primitives (a pure function, unit-tested), and `components/DiagramPanel.tsx` draws them in SVG. The view is fitted once to every stage and every slider position so it never jumps. Drag handles are keyboard-operable and the SVG carries a text description. Limits: two implicit curves' intersections and any 3D drawing are not supported, diagrams are not yet available in practice questions, and a diagram is evidence for intuition, not verification.

## Tables

A grid of values is content, not a picture, so it has its own segment, `{ "type": "table", "value": "<JSON>" }`, instead of being a diagram element (`lib/table/spec.ts`, `components/TableView.tsx`). Its keys are `rows` (required), `header`, `caption`, `align` per column, and `highlight` (a list of `[row, column]` cells to emphasize). A cell is a plain string or `{"math": "LaTeX"}`; text is never read as math. It renders as real, selectable, screen-reader-friendly content with `role` attributes (built from spans so it is valid inside paragraphs), scrolls sideways on narrow screens, and flattens to `a | b` lines wherever content is turned into plain text, so conversation history keeps it. Invalid tables are dropped like other visuals, and a table counts as content, so it can be the whole final answer (a truth table, for example). The model writes the cells of an ordinary table itself. When the cells follow from a formula, such as the outcomes of two dice or a multiplication table, it gives a `grid` instead (`rows`, `cols`, a `cell` formula in `R` and `C`, an optional `highlight` condition and `corner` label). The cells are computed when the table is parsed, so they cannot be wrong, highlighted cells are counted in the caption, and the result renders exactly like any other table.

**Guided practice.** **Guide me** next to the hint button starts the same guided session described below, scoped to the practice problem; **Resume the guide** reopens it after **Work on my own**. Reaching the answer with the guide solves the problem for 0.75 minus 0.1 per guide hint (floor 0.4), and any later solve of a guided problem is capped at that score. A guided solve never counts as a clean solve for weak spots. **Finish it** is the same as **Show the solution**: the problem is revealed and scores 0.

## Submitting a problem

The submit form asks for one of three explicit modes. **Solve it** returns a full explanation. **Evaluate my attempt** takes the problem and the learner's attempt together in one box (or photo), separates them, and reviews the attempt step by step; if no attempt can be found it asks for one. `POST /api/work-check` takes `mode` (`solve` or `evaluate`, default `evaluate`); solve rejects a result that assesses work, and evaluate rejects one with no attempted steps. **Guide me through it** teaches one step at a time:

`POST /api/guide` takes `{problem, action, message, hint_level, history}` (or multipart with an `image`), where `action` is `start`, `reply` or `hint`. It is stateless: the browser resends the transcript each turn and the model re-solves the problem privately. Each turn returns `feedback` on the learner's last move, a `verdict` (`correct`, `partly_correct`, `incorrect`, `question`, or `none`), the next `prompt`, progress (`steps_done` of an estimated `steps_total`), and `answer` and `closing` only once `finished`. A turn that fills `answer` before finishing is rejected. Hints escalate over three levels (the idea, the rule, the step worked) and then stop. **Finish it** switches to the full solution (`/api/work-check` with `mode: solve`), kept below the guided transcript so follow-up questions and practice work as usual. Guided turns are text and math only, with no graphs or diagrams, and a guided session is capped at about 30 exchanges.
