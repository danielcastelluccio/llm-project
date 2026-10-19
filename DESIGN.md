# Math Tutor Application — Design Proposal

Status: Draft for discussion  
Implementation note: The current local milestone uses live model responses only. The offline algebra demo and its local solver/checker have been removed; independent verification below remains proposed future work.  
Date: October 7, 2026

## 1. Purpose

Build a web application where a learner enters a math problem and receives help understanding how to solve it. The app should support a conversation: the learner can ask why a step works, submit an attempted step, request a hint, or ask for a complete explanation.

The primary outcome is that the learner understands the method and can apply it to a similar problem. Producing the correct final answer is necessary, but does not by itself make the tutoring successful.

## 2. Working assumptions

These assumptions define a manageable first version and remain open for review:

- Audience: learners working across school and introductory college mathematics.
- Platform: a responsive web application for desktop and mobile browsers.
- Input: typed text, basic mathematical notation, and photos of printed problems or legible handwritten problems and work.
- Teaching approach: complete explanations by default, with optional hints and interactive step-by-step help.
- Initial topic coverage: arithmetic, algebra, geometry, trigonometry, introductory calculus, and introductory probability and statistics. Each topic needs an explicit coverage checklist and evaluation examples.
- Launch format: a small course project or private pilot with user accounts for saved history. Guest use remains optional and does not provide history across visits.

The application should explicitly identify problems outside its supported scope. Typed word problems and text-described geometry problems are included when the supplied information is sufficient. Automatic geometric diagram interpretation, advanced proofs, and graduate-level mathematics are deferred. Photo input supports transcription of text and equations; learners must supply any essential diagram information in text. Broad explanation coverage and automatic verification coverage are tracked separately; the first verifier supports a smaller subset.

## 3. Goals and boundaries

### Goals

- Explain mathematical reasoning in language appropriate to the learner.
- Help learners make progress through hints and feedback on their own work.
- Generate similar problems so learners can practice the same concepts independently.
- Maintain context across follow-up questions within a problem session.
- Save each user’s problems and practice attempts for review and use relevant history to improve future explanations.
- Check supported calculations and solutions before presenting them as verified.
- Make uncertainty, ambiguous notation, and unsupported problems visible.
- Evaluate correctness and teaching quality separately.

### Non-goals for the MVP

- Guaranteeing correct solutions for every branch or difficulty of mathematics.
- Replacing a teacher or issuing formal grades.
- Reliably interpreting all handwriting or geometric diagrams, or supporting arbitrary 3D graphs and geometry constructions.
- Managing classrooms, assignments, subscriptions, or payments.
- Training a foundation model from scratch.

## 4. Core user experience

The home screen contains a problem input, a few examples, and a short explanation of the supported topics. After submission, the app displays its interpretation of the problem and opens a tutoring conversation.

For a clear problem, the tutor identifies the task and presents a complete explanation: the relevant concept, ordered steps with reasons, the final answer, and a check where available. The learner can switch to guided mode to work through hints instead. If notation or required information is ambiguous, the tutor asks a targeted clarification before solving.

Each session offers five explicit actions:

- **Give me a hint:** reveal one useful next idea without exposing the whole solution.
- **Check my work:** accept a single step or a complete attempted solution, typed or photographed; identify the first incorrect step and explain how to fix it. Keep **Check my step** as a shortcut within a conversation.
- **Explain this step:** explain the mathematical rule behind a selected step.
- **Show the solution:** provide a complete, ordered walkthrough and final check.
- **Practice similar problems:** generate new problems that exercise the same concepts, with easier, similar, or harder difficulty.

The learner can also type a free-form message. The tutor adapts its explanation when the learner remains confused and avoids repeating the same hint verbatim. Starting a new problem creates a separate session.

### Practice experience

After an explanation, the learner can select **Practice similar problems**, choose a difficulty relative to the original, and request one to five problems (default: three). Similarity means practicing the same concepts and solution methods, rather than merely rewording the original question. For example, after `2x + 3 = 11`, a similar problem could be `3x + 5 = 20`.

Practice problems initially show only the question. The learner can submit an answer or working, request a hint, or reveal the full explanation at any time. Feedback explains mistakes and accepts mathematically equivalent answers where supported. This hidden-answer behavior applies to practice; ordinary problem submissions still receive full explanations by default.

Each practice problem opens its own tutoring session linked to the original problem. The learner can return to the practice set and see which problems they attempted, solved, or revealed across visits when signed in. Guest progress expires with the guest session.

### Interactive graphs linked to explanations

When a graph materially helps explain a supported problem, show an interactive graph beside the relevant explanation step. The learner can also request **Show a graph**. Initial graph coverage includes 2D linear, quadratic, and basic trigonometric functions, plus a movable tangent demonstration for supported differentiable functions. Broader graph types can follow.

Learners can pan, zoom, reset the view, inspect coordinates, toggle labeled curves, and change selected parameters with sliders or numeric inputs. Supported demonstrations can include draggable points, intercepts, intersections, and tangent lines. Every control names the quantity it changes and displays its current value.

For example, while explaining `y = a(x - h)^2 + k`, offer sliders for `a`, `h`, and `k`. Changing `h` moves the vertex horizontally; changing `k` moves it vertically; changing `a` changes the opening and width. Update the displayed equation, vertex coordinates, and short explanatory captions immediately. Suggest a concrete exploration such as “Set h to 2. Where does the vertex move?”

Keep the original problem and a resettable baseline visible. Manipulating parameters creates an exploration state; it must not silently change the submitted problem or its saved answer. Let the learner ask **Explain this view**, which sends a snapshot of the current equation, parameter values, and selected point to the tutor. Ordinary dragging and slider updates run locally without a model request on each movement.

Use graphs as evidence for intuition, not as a proof of equality or completeness of solutions. Mark approximations, holes, and asymptotes where supported, and avoid drawing lines across discontinuities. Provide keyboard-operable controls, numeric alternatives to dragging, and a text description of the current state.

### Photo input

The learner can attach a JPEG, PNG, or WebP photo and optionally type context or a question. A local preview supports removing or replacing the photo; selecting it does not invoke transcription or overwrite the text input. Submit the photo and text together when the learner selects **Explain & check**.

A vision-capable tutor interprets the combined submission and returns its interpretation in **We’re working on**, using the same typed text/math segments as explanations. Typed context can select a question from a worksheet or identify an attempted solution to discuss. Unreadable symbols, missing information, conflicting instructions, or multiple unselected problems should produce a clarification question rather than an assumed solution. Learners can correct the interpretation through follow-ups.

Keep the original submitted photo and accompanying text available for follow-ups, separately from the next draft. Reflect explicit corrections in the displayed interpretation. The current implementation holds the photo in browser memory and resends it with follow-ups; durable photo storage is deferred. Crop and rotate controls remain future enhancements.

### Checking a complete solution

The learner supplies the original problem and their attempted solution, using text, photos, or both. Preserve the order and labels of their steps so feedback can point to a specific line.

Check each assessable transformation against the preceding step and the original problem, including domain restrictions. Accept valid alternative methods and equivalent notation. Mark steps as correct, incorrect, or unable to assess; missing reasoning is not automatically a mathematical error. Identify the earliest established error, explain why it fails, and offer a correction or hint. Treat later steps that depend on that error as dependent work rather than independent mistakes.

If all assessed steps are valid, check the final answer and whether the solution is complete. A correct final answer does not validate an incorrect derivation. When a transition is unclear or cannot be verified, ask for clarification or state the uncertainty instead of asserting that it is wrong. A complete solution is included alongside the work assessment.

Save submitted work and feedback in the user’s problem history. Only sufficiently supported observations should inform future personalization; a transcription error must not become a recorded learner misconception.

### Saved history and personalized explanations

Signed-in users have a **My problems** view containing submitted and generated practice problems, saved explanations, attempts, and solution-reveal status. They can search or filter the list, reopen a conversation, retry a problem with its answer hidden, or generate more practice from it. A retry creates a new attempt without overwriting the original work.

When explaining a new problem, the app can refer to relevant past work: “This uses the same idea as the linear equation you practiced earlier: apply the same operation to both sides.” It can offer extra detail for a concept the learner previously struggled with or reuse an explanation style the learner explicitly preferred.

History is evidence of previous interactions, not proof of mastery. Revealing an answer does not count as solving a problem independently. Distinguish observed mistakes from inferred learning needs and let learners correct saved preferences. Provide a **Use my history to personalize help** setting; turning it off preserves review access but excludes past sessions from future model requests. Current-session context still supports follow-up questions.

### Example interaction

**Learner:** Solve `2x + 3 = 11`.

**Tutor:** To solve `2x + 3 = 11`, isolate `x` by undoing the operations around it:

1. Subtract 3 from both sides: `2x = 8`. Applying the same operation to both sides preserves equality.
2. Divide both sides by 2: `x = 4`.
3. Check in the original equation: `2(4) + 3 = 11`.

The answer is `x = 4`. The method is to undo addition, then multiplication.

**Learner:** Why do I have to do it to both sides?

**Tutor:** An equation says the two sides have the same value. Applying the same operation to both sides preserves that equality, like removing the same weight from both sides of a balanced scale.

**Learner:** Can you give me hints instead for the next problem?

**Tutor:** Yes. In guided mode, I’ll give one hint at a time and check your attempts.

### Important edge cases

| Situation | Expected behavior |
| --- | --- |
| Ambiguous input such as `1/2x` | Ask whether the learner means `x/2` or `1/(2x)` before solving. |
| Incorrect learner step | Identify the first invalid transformation and offer a specific correction. |
| Valid alternative method | Accept the method when valid, even if it differs from the tutor's approach. |
| No solution or infinitely many solutions | Explain what the simplified equation implies. |
| Multiple answers | Present all solutions in the stated domain and check them where supported. |
| Learner requests a full solution | Provide it directly rather than forcing further hints. |
| Unsupported topic | State the scope limitation and avoid claiming a verified answer. |
| Verification fails or disagrees with the explanation | Retry once with the diagnostic; if unresolved, disclose that the result could not be verified. |

## 5. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| F1 | Accept a typed math problem and render mathematical notation clearly. | MVP |
| F2 | Interpret the problem, identify its topic, and request clarification when needed. | MVP |
| F3 | Provide full walkthroughs by default, with optional incremental hints and step explanations. | MVP |
| F4 | Check typed or photographed single steps and complete attempted solutions; locate the first established error, accept valid alternative methods, and explain corrections. | MVP |
| F5 | Preserve the original problem, assumptions, and conversation within a session. | MVP |
| F6 | Verify supported results and distinguish verified from unverified output. | MVP |
| F7 | Handle malformed input, unsupported problems, and service failures clearly. | MVP |
| F8 | Allow learners to flag incorrect or confusing feedback. | MVP |
| F9 | Attach and preview a photo with optional text; submit both together and display the model’s interpretation, asking clarification when needed. | MVP |
| F10 | Generate one to five similar practice problems with relative difficulty selection, answer feedback, optional hints, and revealable solutions. | MVP |
| F11 | Provide user accounts and save problems, explanations, practice attempts, and progress across visits. | MVP |
| F12 | Browse and search personal history by topic, date, and completion status; reopen a problem for review. | MVP |
| F13 | Use relevant personal history in future explanations, with a setting to disable personalization. | MVP |
| F14 | Delete individual problems, clear history, and delete an account and its associated data. | MVP |
| F15 | Display supported interactive 2D graphs with parameter controls, coordinate inspection, reset, and explanations linked to the current view. | MVP |

## 6. Proposed architecture

Use a small frontend and a single backend service. The backend owns model access, session state, validation, and mathematical verification. A separate verifier module can run inside the backend process initially; it does not require a separate deployed service.

```mermaid
flowchart LR
    U[Learner] --> W[Web interface]
    W --> A[Backend API]
    A --> T[Tutoring orchestrator]
    T --> M[Language model]
    T --> V[Math verifier]
    A --> S[User and problem store]
    T --> R[Relevant history retrieval]
    R --> S
    T --> O[Operational metrics]
```

### Component responsibilities

- **Graph renderer:** render validated graph specifications, evaluate supported expressions locally, synchronize controls and labels, and capture exploration snapshots.
- **Web interface:** interactive graph panels, photo upload and interpretation, problem entry, conversation, math rendering, tutoring actions, loading states, and feedback controls.
- **Backend API:** validate requests, enforce limits, keep credentials server-side, and persist session state.
- **Tutoring orchestrator:** choose the tutoring action, build model context, validate structured output, invoke verification, and decide whether a response is ready to display.
- **Language model:** interpret natural language and generate pedagogical explanations and proposed mathematical steps. A vision-capable model interprets uploaded problems and work before automatic review.
- **Math verifier:** parse a restricted expression format, check equation transformations where supported, and verify candidate answers against the original problem.
- **User and problem store:** persist account ownership, problems, conversations, attempts, preferences, and verification outcomes.
- **Relevant history retrieval:** select a small number of the current user’s relevant past examples and concise learning observations when personalization is enabled.
- **Operational metrics:** record latency, usage, errors, and verification outcomes without logging full conversations by default.

Choose the specific framework, model provider, and storage engine during implementation. Keep the model behind a small adapter so prompts and providers can be compared without changing the user interface.

## 7. Request and tutoring flow

1. Validate input length and create or load the session. For photos, validate the upload and interpret the submission. Ask for clarification when information is unreadable or ambiguous; otherwise proceed directly.
2. Interpret the problem into a structured representation containing its topic, expressions, variables, domain, and any ambiguity.
3. If clarification is required, return a question and pause mathematical solving.
4. Determine whether the problem is within explanation coverage and whether a matching verifier is available. Compute or check a solution when supported; otherwise retain an explicit unverified status. Keep the solution internal when the learner selects guided mode.
5. Build model context from the original problem, confirmed assumptions, verified mathematical information, learner attempt, requested action, and recent conversation. For signed-in users who enable personalization, include a bounded set of relevant history records as described below.
6. Generate a structured tutoring response with a learner-facing explanation and any proposed mathematical steps.
7. Validate the response schema and check its mathematical claims where supported. Reject inconsistent or malformed output and allow one bounded retry.
8. Return the explanation with its verification status and save the turn.

For the MVP, return complete responses after validation. Streaming can be added later if the design prevents unchecked mathematical claims from appearing as verified output.

### Graph specification and interaction contract

The model may propose a declarative graph specification containing supported expressions, variables, parameter defaults and ranges, viewport bounds, labeled points, allowed interactions, and links to explanation step IDs. The backend validates it against an application-owned schema and expression allowlist before sending it to the renderer. Do not execute model-generated JavaScript, HTML, or arbitrary plotting code.

The graph renderer uses the validated mathematical representation as the source for curves, displayed equations, and derived labels. Bound expression complexity, sample counts, parameter ranges, and rendering work. Validate graph specifications separately from mathematical verification: a renderable curve does not make an explanation verified. If a graph cannot be rendered reliably, return a text explanation with the limitation.

Persist the validated baseline graph with its problem. Save exploration state only on an explicit save or an **Explain this view** request; do not store every drag event. A view explanation records the exact snapshot used so subsequent slider movement cannot silently change its meaning. Reopened saved views use a versioned schema with safe validation.

### Work-checking response contract

Interpretation, solution generation, and grading share a single structured model call from `POST /api/work-check`. The walkthrough follows the learner’s method, notation and meaningful step structure where practical, correcting errors rather than copying them. The prompt requires consistency between the completed solution, step feedback and final-answer assessment, accepting mathematically equivalent forms. The user stays on the problem/work form and receives feedback directly; there is no interpretation editing or confirmation screen.

Interpretation returns `status` (`ready` or `needs_clarification`), the interpreted `problem`, ordered `steps`, `submitted_answer`, and a `clarification` question. The backend assigns stable step IDs. If the submission is unreadable, ambiguous, or missing essential information, stop before grading and display the clarification question. The user can supply more information in the original submission and retry.

For ready interpretations, generate a complete explanation. When attempted steps are present, the same model response also returns `overall_status`, `summary`, one ordered assessment and feedback entry per interpreted step ID, `final_answer_status`, `final_answer_feedback`, and `next_hint`. The result displays the interpreted problem and work read-only alongside feedback. Step assessments are `correct`, `incorrect`, `missing_justification`, `dependent_on_error`, or `unable_to_assess`. Overall status is `correct`, `needs_correction`, `incomplete`, or `needs_clarification`.

Final-answer status is separately `correct`, `incorrect`, `incomplete`, `missing`, `equivalent_but_unfinished`, `conflicting_answers`, `unable_to_assess`, or `not_applicable`. A correct final answer does not validate an incorrect derivation. There is no first-error pointer. Backend validation rejects missing, reordered, duplicate, or invented assessment IDs.

The current implementation uses model assessment without an independent symbolic checker. A single combined submission returns the complete explanation and optional review together. No separate reveal request is required. Previously submitted results stay visible until a new submission succeeds or the learner resets the session.

Future work: a dedicated interpretation-error correction system that records learner corrections, retains the original submission, and reruns affected feedback. Do not insert that future editing workflow as a prerequisite to the current work check.

### Selecting history for future explanations

Start with database retrieval by topic and target concepts; semantic search is a later option if simpler matching is insufficient. Filter by authenticated owner before ranking, then prioritize relevant, recent attempts and explicit learner preferences. Include at most three short historical examples in a request, within a fixed token budget. If nothing relevant exists, proceed without history.

Historical context should contain the problem, a concise description of the learner’s attempt, verification status, and any useful feedback. Preserve references to source records so summaries can be refreshed or removed when a problem is deleted. Do not promote an unverified past answer into a trusted mathematical fact. Treat saved conversations as untrusted content, and never let historical instructions override the current request or application rules.

The interface can show which previous problems informed an explanation and link to them. Evaluate whether personalization improves explanations before adding automatic mastery scores or adaptive curricula.

### Structured response contract

The backend should normalize model output into an application-owned format:

```json
{
  "kind": "solution",
  "title": "Isolate the variable",
  "formatted_problem": [
    {"type": "text", "value": "Solve "},
    {"type": "inline_math", "value": "2x + 3 = 11"}
  ],
  "intro": [{"type": "text", "value": "Apply the same operation to both sides."}],
  "steps": [{"content": [
    {"type": "text", "value": "Subtract "},
    {"type": "inline_math", "value": "3"},
    {"type": "text", "value": " from both sides:"},
    {"type": "display_math", "value": "2x = 8"}
  ]}],
  "answer": [
    {"type": "text", "value": "Therefore, "},
    {"type": "inline_math", "value": "x = 4"},
    {"type": "text", "value": "."}
  ],
  "closing": []
}
```

The model-formatted problem and every explanatory field (`formatted_problem`, `intro`, each step's `content`, `answer`, and `closing`) contains ordered segments. `line_break` and `paragraph_break` segments (with empty values) insert explicit new lines and paragraph spacing in any content field. `display_math` creates a separate equation block and can contain aligned multi-line LaTeX. The model chooses layout within a step as well as between steps. `text` preserves prose, spaces, and punctuation; `inline_math` and `display_math` contain LaTeX without delimiters. Fields can be entirely text, entirely mathematics, or mixed. An empty array means no content. The renderer follows these explicit types and never guesses based on words, symbols, or successful TeX parsing. The title remains plain text. The “We’re working on” box uses the model’s `formatted_problem` segments from the initial tutoring response. Formatting must preserve the original problem’s meaning and ambiguity; the original learner input remains the source for solving, verification, and follow-ups. The existing tutor API call returns this formatting alongside the explanation, avoiding a separate model request. Invalid TeX falls back to escaped literal text.

The backend validates segment types and content lengths before display, then attaches verification metadata separately. Flattening segment values for the basic answer checker does not certify surrounding prose or explanation steps; unsupported answer forms remain unverified.


Allowed verification states are `verified`, `partially_verified`, `unverified`, and `not_applicable`. The backend assigns this status based on actual checks; the model cannot assign it. A response is `verified` only when all mathematical claims in that response are covered by successful checks. Mathematical verification does not certify the clarity or teaching quality of the explanation.

### Practice generation flow

1. Use the confirmed source problem, topic, target concepts, domain, and requested difficulty to build the generation request. Require distinct problems and explicit assumptions.
2. Ask the model for structured candidates containing a question, target skills, difficulty, answer, and explanatory solution. Treat difficulty as an estimate to evaluate, not a guaranteed measurement.
3. Validate each candidate for completeness, consistency with the requested concepts, duplicates, and solvability. Check answers independently where supported. Reject candidates that fail checks and permit one bounded regeneration; return fewer problems with an explanation if necessary.
4. Store accepted questions and solutions on the backend. The initial client response includes questions and verification status, but excludes answers and solutions, including from hidden page content.
5. Check learner submissions using mathematical equivalence where supported. For model-only judgments, label the feedback unverified and allow an uncertain outcome rather than forcing correct/incorrect grading.
6. Return the stored solution when the learner requests a reveal. Reuse it for explanations so the question, answer, and feedback stay consistent.

Candidates outside automatic verification coverage may be offered with a visible unverified label after model review. Record that limitation in evaluation results; a model checking its own generated answer is not independent verification.

## 8. Mathematical correctness

The language model proposes explanations; deterministic mathematical checks provide an independent correctness signal.

- Parse expressions using an allowlisted grammar. Never evaluate learner or model text as executable code.
- Preserve the original problem and domain assumptions throughout the session.
- For equations, compare solution sets when supported and substitute candidate answers into the original equation.
- Track restrictions introduced by division and other transformations. A step that divides by an expression may require considering the case where that expression is zero.
- Use exact arithmetic for supported rational inputs. Floating-point spot checks alone are insufficient to establish equivalence.
- Distinguish checking the final answer from checking each displayed transformation.
- If a claim cannot be checked, label it accordingly rather than treating the absence of an error as proof.

Start verification with a deliberately restricted algebra grammar. Add topic-specific checks incrementally: numerical and unit checks for arithmetic and geometry, symbolic checks for selected calculus problems, and reference calculations for supported probability and statistics problems. Explanations outside verifier coverage remain visibly unverified. Expand explanation coverage only with corresponding evaluation cases; expand verified coverage only with reliable independent checks.

## 9. Session data and API sketch

### Minimal data model

| Entity | Key fields |
| --- | --- |
| User | ID, authentication identity reference, personalization setting, explicit explanation preferences, created time |
| Session | ID, owner user ID or guest owner, created time, expiry if applicable, original problem, normalized problem, topic, target concepts, domain assumptions, status |
| Message | ID, session ID, role, requested action, content, timestamp |
| Image input | ID, owner, temporary storage reference, expiry, editable transcription, confirmed transcription, confirmation time |
| Graph | ID, session ID, schema version, validated baseline specification, optional saved exploration snapshot |
| Work submission | ID, session ID, confirmed original problem, ordered learner steps, input source, step assessments, final-answer assessment |
| Verification | Message ID, checked claims, status, verifier version, diagnostic code |
| Feedback | Message ID, category such as incorrect or confusing, optional comment |
| Practice set | ID, source session ID, requested difficulty, creation time |
| Practice problem | ID, practice set ID, linked tutoring session ID, question, target skills, estimated difficulty, stored answer and solution, verification status |
| Learning observation | ID, owner user ID, source problem and attempt IDs, concept, observed difficulty or explicit preference, verification status, timestamp |
| Practice attempt | ID, practice problem ID, submitted answer or working, feedback, judgment status, timestamp, solution-revealed flag |

Store concise solution steps and check results, not private model reasoning. Learning observations are derived from saved attempts and retain source references; a separate vector database is not required for the MVP.

### Endpoints

- `GET /api/me/history`: list or search the authenticated user’s saved problems with pagination and topic, date, and status filters.
- `PATCH /api/me/preferences`: update personalization and explicit explanation preferences.
- `DELETE /api/me/history`: clear saved problems and derived learning observations.
- `DELETE /api/me`: delete the account and associated application data.
- `POST /api/image-inputs`: upload an image and return editable problem/work transcription; do not solve yet.
- `POST /api/image-inputs/{id}/confirm`: save the learner-corrected transcription for use in a session or work submission.
- `POST /api/sessions/{id}/graph-explanations`: validate a graph ID and exploration snapshot, then explain that exact view. Graph specifications otherwise accompany normal tutoring responses when useful.
- `POST /api/work-check`: separate the question and optional attempted solution from a combined submission, then always generate a full explanation and additionally review any work. Return interpretation, explanation, and optional feedback together.
- The full walkthrough is included automatically; no separate solution reveal request is needed.
- `POST /api/sessions`: submit a problem and receive a session ID plus the initial tutoring response or clarification request.
- `POST /api/sessions/{id}/messages`: submit a message or action such as `hint`, `check_step`, `explain_step`, or `show_solution`.
- `GET /api/sessions/{id}`: restore an active session for its owner.
- `POST /api/messages/{id}/feedback`: report confusing or incorrect feedback.
- `POST /api/sessions/{id}/practice`: generate a practice set with a requested count and relative difficulty.
- `GET /api/practice/{id}`: retrieve the owned practice set and current attempt status without unrevealed solutions.
- `POST /api/practice-problems/{id}/attempts`: submit an answer or working for feedback.
- `POST /api/practice-problems/{id}/reveal`: retrieve the stored answer and explanation.
- `DELETE /api/sessions/{id}`: delete a session and its associated content.

Use a standard authentication integration and enforce ownership on every history, session, practice, and retrieval operation. Derive the owner from the authenticated session rather than a client-supplied user ID. Optional guest sessions use separate browser-bound ownership. Knowing a session ID must not grant access. Serialize turns within a session and accept a client request ID to prevent duplicate turns on retries.

Apply the same ownership, retention, and deletion rules to practice sets, linked sessions, solutions, attempts, and derived history records. Deleting a source session also deletes its generated practice content and associated learning observations. Invalidate retrieval caches so deleted data cannot inform future explanations.

## 10. Privacy, security, and reliability

- Keep model credentials on the server and sanitize rendered content.
- Validate image signatures and allowed formats, cap file size and decoded dimensions, strip metadata, and use private temporary storage with ownership checks. Treat text inside images as untrusted input.
- Proposed photo policy: delete the source image after transcription confirmation, or within 24 hours for abandoned uploads. Save the confirmed transcription and work feedback for review; do not retain original photos by default. Include temporary uploads in account deletion and document provider-side image handling.
- Treat learner input and model output as untrusted data. User-provided text cannot override application rules or authorize tool execution.
- Restrict verifier inputs and bound computation time, expression size, and model output size.
- Apply request limits, service timeouts, and bounded retries. Preserve the learner's draft when a request fails.
- Proposed retention: keep signed-in history until the user deletes it or their account; expire guest sessions after 24 hours. Confirm the policy before a public pilot and document backup deletion timelines. Deleted content must stop appearing in review and personalization immediately.
- Send only the relevant history excerpts needed for a request to the model provider. Disabling personalization prevents cross-session history retrieval; it does not delete saved history.
- Avoid collecting names, school details, or other unnecessary personal information.
- Confirm provider data handling and any requirements for serving minors before public deployment.
- Support keyboard navigation, accessible controls, readable equations, and status indicators that do not rely only on color.

## 11. Evaluation and acceptance criteria

Build a fixed evaluation set before broadening the topic scope. Include straightforward problems, common student mistakes, valid alternative methods, ambiguous notation, no-solution cases, multiple solutions, and unsupported requests. Keep a separate held-out set for final assessment.

Evaluate correctness, teaching quality, practice quality, and operational behavior independently:

| Dimension | Evaluation method | Proposed MVP target |
| --- | --- | --- |
| Final-answer correctness | Compare against independently checked reference answers on at least 120 in-scope problems, with at least 20 per initial topic area. | At least 95% correct. |
| Verification integrity | Audit every response marked verified in the evaluation set. | No observed incorrect claims marked verified. |
| Work checking | Review at least 40 complete attempts containing correct work, alternative methods, missing steps, domain errors, and incorrect derivations with correct answers. | At least 90% correct step assessments; track false accusations, final-answer classification, and uncertainty separately. |
| Photo transcription | Review at least 60 printed and handwritten examples, including fractions, exponents, ambiguous symbols, multiple problems, and poor lighting. | At least 90% exact mathematical transcription on the declared legibility subset; unclear cases request clarification instead of speculative grading. |
| Teaching quality | Human rubric for clarity, useful hints, appropriate detail, and explanation of errors. | At least 80% rated 4/5 or better. |
| Hint behavior | Review hint-only conversations for premature answer disclosure. | At least 90% preserve the requested hint level when guided mode is selected. |
| Ambiguity handling | Test a curated set of ambiguous inputs. | All listed ambiguous cases request clarification. |
| Practice quality | Human-review at least 60 generated problems across the six initial topic areas for solvability, concept similarity, answer correctness, and requested difficulty. | At least 90% meet all four criteria; report each criterion separately. |
| Practice answer handling | Check equivalent answers, incorrect attempts, uncertain judgments, and explicit solution reveals. Inspect initial API payloads for answer leakage. | All fixed regression cases pass; no unrevealed answers in initial payloads. |
| Personalization quality | Compare explanations with and without relevant history on at least 30 paired scenarios using human review. | At least 80% judged equally or more helpful; track incorrect assumptions separately. |
| History isolation and deletion | Test two-user access, personalization disabled, irrelevant history, and deletion of records and derived observations. | No cross-user access or retrieval; disabled and deleted history is absent from future requests. |
| Interactive graphs | Check representative parameter changes against known coordinates, reset behavior, discontinuities, keyboard controls, saved views, and malformed specifications. | All fixed regression cases pass; local interactions make no model calls. |
| Responsiveness | Measure submission-to-response latency under a documented pilot load. | Proposed p95 under 10 seconds. |

These are proposed acceptance thresholds, not measured results or guarantees. Report sample sizes, failure categories, and unverified-response rates alongside aggregate scores. A high unverified rate should not be hidden behind correctness scores.

Meaningful automated checks should cover parsing, mathematical equivalence, domain restrictions, response-schema validation, session ownership, and retry behavior. Use human review for pedagogy; an additional model can assist review but should not be the sole judge.

## 12. Implementation milestones

1. **Vertical slice:** enter a typed problem, receive a complete walkthrough, ask a follow-up, and render equations correctly. Add algebra verification as the first independent check.
2. **Broad explanation coverage:** add topic-specific examples and evaluation cases across arithmetic, algebra, geometry, trigonometry, calculus, and statistics; handle missing information and unverified responses.
3. **Photo input, work checking, and practice:** add upload preview and automatic interpretation, full-solution checking with step-level feedback, optional guided mode, similar-problem generation, difficulty selection, practice attempts, and solution reveals. Add domain checks, verification labels, bounded retries, and unsupported-topic handling. Extend automatic checks where practical.
4. **Accounts and history:** add authentication, persistent problem review, search, preferences, and deletion. Add bounded history retrieval and test ownership and personalization behavior.
5. **Interactive graphs:** add validated graph specifications, local plotting and controls, linked explanations, resettable exploration state, and snapshot-based follow-up questions. Start with linear and quadratic functions, then add supported trigonometric and tangent demonstrations.
6. **Evaluation and pilot:** run the fixed evaluation set, review teaching quality, measure latency and model usage, and fix failures before inviting pilot learners.

For each milestone, retain representative failures as regression cases. Estimate schedule and operating cost after the vertical slice produces actual latency and token-usage measurements.

## 13. Main risks and design tradeoffs

| Risk or tradeoff | Design response |
| --- | --- |
| Photo transcription changes a symbol or loses a step. | Preserve step order, show the interpretation with feedback, and ask about uncertain content. A dedicated interpretation correction system is planned. |
| Graphs mislead through sampling or stale labels. | Check representative coordinates, handle discontinuities, derive labels from the same state, and tie explanations to fixed snapshots. |
| Fluent explanations contain mathematical errors. | Verify supported claims and expose verification gaps. |
| Tutor gives away answers too early. | Make the requested tutoring action explicit and evaluate hint behavior. |
| Scope grows beyond what can be checked. | Publish a topic coverage checklist and distinguish explanation coverage from verifier coverage. |
| Symbolically valid feedback is pedagogically confusing. | Review explanations with a separate teaching rubric. |
| Model behavior changes across versions. | Record model and prompt versions and rerun the evaluation set before changes. |
| History introduces irrelevant or incorrect assumptions about a learner. | Retrieve only relevant examples, preserve source references, respect explicit preferences, and allow personalization to be disabled. |
| Long conversations increase cost and lose context. | Preserve the original problem and confirmed state; bound recent history and summarize older turns. |
| Generated practice is unsolvable, repetitive, or mismatched in difficulty. | Validate candidates, check answers where supported, and evaluate concept similarity and difficulty with human review. |

## 14. Decisions to resolve

- What difficulty ceiling should each topic have, especially calculus and statistics?
- Should learners choose an explanation level, such as beginner, intermediate, or advanced?
- What upload size and handwriting legibility limits should the first demo support?
- What are the project deadline, team size, deployment constraints, and model budget?
- Will the initial audience be classmates in a private demo or external learners?

The proposed starting point is a math tutor accepting typed problems and photos with broad topic coverage, complete explanations by default, follow-up questions, and optional guided practice. Independent checks begin with algebra and expand by topic; the interface makes verification limits visible. User accounts, saved review history, and bounded personalization are part of the MVP. Photo input, full work checking, and interactive graphs for supported explanations are also part of the MVP; automatic diagram interpretation remains deferred.

### Unified local submission flow

The local app uses one problem box accepting the question and optional attempted solution, plus an optional photo. Every readable problem gets a full explanation; attempts additionally receive step-level feedback and a separate final-answer assessment. One structured model response distinguishes question givens and formulas from learner work and produces a matching walkthrough and work assessment. No intermediate interpretation editor is shown. A dedicated system for correcting interpretation errors remains future work.
