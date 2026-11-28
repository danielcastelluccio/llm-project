'use client';
import { useEffect, useState, useRef } from 'react';
import { readApiResponse } from '../lib/http';
import { imageUploadError } from '../lib/uploads/limits';
import WorkReview from '../components/WorkReview';
import PracticeScreen from '../components/PracticeScreen';
import GuideTranscript, { GuideSoFar } from '../components/GuideTranscript';
import {INITIAL_MASTERY,skillKey,updateMastery,type Mastery} from '../lib/practice/mastery';
import {plainText} from '../lib/tutor/contract';
import type {Interpretation,Review,SubmissionMode} from '../lib/work-check/contract';
import {guideMessage,MAX_HINT_LEVEL,type GuideAction,type GuideEntry,type GuideResponse} from '../lib/guide/contract';
import { RichContent } from '../components/MathText';
import { ArrowUp, ArrowUpRight, Check, LoaderCircle, Plus, Sparkles, GraduationCap, Camera, X, Dumbbell, Lightbulb } from 'lucide-react';
import type { Content, TutorResponse, Turn } from '../lib/tutor/contract';
type Mode = SubmissionMode | 'guide';
type Thread = { id: number; title: string; problem: string; activeProblem: string; results: Result[]; turns: Turn[]; photo: File|null; draftPhoto: File|null; guide: GuideEntry[]; guideTurns: Turn[]; hintLevel: number };
type Result = { response: TutorResponse; interpretation?: Interpretation; review?: Review|null };
const modes: { id: Mode; label: string; hint: string; action: string }[] = [
    { id: 'guide', label: 'Guide me through it', hint: 'One step at a time', action: 'Guide me' },
    { id: 'solve', label: 'Solve it', hint: 'Full explanation', action: 'Solve it' },
    { id: 'evaluate', label: 'Evaluate my attempt', hint: 'Check my work', action: 'Evaluate my attempt' },
];
export default function Home() {
    const [photo, setPhoto] = useState<File|null>(null);
    const [preview, setPreview] = useState('');
    const [activePhoto, setActivePhoto] = useState<File|null>(null);
    useEffect(() => {
        if (!photo) { setPreview(''); return; }
        const url = URL.createObjectURL(photo); setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [photo]);
    const requestId = useRef(0), threadId = useRef(0), threadCount = useRef(0);
    const [threads, setThreads] = useState<Thread[]>([]);
    const fileInputRef = useRef<HTMLInputElement>
        (null);
    const [problem, setProblem] = useState(''), [mode, setMode] = useState<Mode>('solve'), [guide, setGuide] = useState<GuideEntry[]>([]), [guideTurns, setGuideTurns] = useState<Turn[]>([]), [hintLevel, setHintLevel] = useState(0), [guideInput, setGuideInput] = useState(''), [activeProblem, setActiveProblem] = useState(''), [question, setQuestion] = useState(''), [pending, setPending] = useState(''), [turns, setTurns] = useState<Turn[]>([]), [results, setResults] = useState<Result[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [configured, setConfigured] = useState<boolean | null>(null), [session, setSession] = useState(0), [practiceProblem, setPracticeProblem] = useState<Content|null>(null), [mastery, setMastery] = useState<Record<string, Mastery>>({});
    useEffect(() => { fetch('/api/status').then(r => r.json()).then(s => { const status = s as { liveConfigured: boolean }; setConfigured(status.liveConfigured); }).catch(() => { setConfigured(false); }); }, []);
    // Every problem worked on stays in the sidebar list; the open one is kept in sync as follow-ups arrive.
    useEffect(() => {
        const opening = results[0]?.response.formatted_problem ?? guide[0]?.response.formatted_problem;
        if (!opening) return;
        const title = plainText(opening) || activeProblem;
        const saved: Thread = { id: threadId.current, title, problem, activeProblem, results, turns, photo: activePhoto, draftPhoto: photo, guide, guideTurns, hintLevel };
        setThreads(prev => prev.some(t => t.id === saved.id) ? prev.map(t => t.id === saved.id ? saved : t) : [...prev, saved]);
    }, [results, turns, activeProblem, activePhoto, guide, guideTurns, hintLevel]);
    function openThread(t: Thread) {
        requestId.current++; setBusy(false); setPending(''); setError(''); setPracticeProblem(null);
        const currentId = threadId.current;
        setThreads(prev => prev.map(item => item.id === currentId ? { ...item, problem, draftPhoto: photo } : item));
        threadId.current = t.id; setProblem(t.problem); setPhoto(t.draftPhoto); setActiveProblem(t.activeProblem); setActivePhoto(t.photo); setResults(t.results); setTurns(t.turns); setGuide(t.guide); setGuideTurns(t.guideTurns); setHintLevel(t.hintLevel); setGuideInput(''); setQuestion(''); setSession(n => n + 1);
    }
    function deleteThread(id: number) {
        const remaining = threads.filter(t => t.id !== id);
        setThreads(remaining);
        if (id !== threadId.current) return;
        requestId.current++; setBusy(false); setPending(''); setError(''); setPracticeProblem(null); setQuestion(''); setGuideInput(''); setSession(n => n + 1);
        if (remaining.length > 0) {
            const next = remaining[0];
            threadId.current = next.id; setProblem(next.problem); setPhoto(next.draftPhoto); setActiveProblem(next.activeProblem); setActivePhoto(next.photo); setResults(next.results); setTurns(next.turns); setGuide(next.guide); setGuideTurns(next.guideTurns); setHintLevel(next.hintLevel);
        } else {
            threadId.current = ++threadCount.current; setProblem(''); setPhoto(null); setActiveProblem(''); setActivePhoto(null); setResults([]); setTurns([]); setGuide([]); setGuideTurns([]); setHintLevel(0);
        }
    }
    async function send(nextProblem: string, message: string, history: Turn[], image: File|null = null, nextMode: SubmissionMode = 'solve') {
        if (!history.length) {
            if (results.length || guide.length) threadId.current = ++threadCount.current;
            setResults([]); setTurns([]); setGuide([]); setGuideTurns([]); setHintLevel(0); setGuideInput(''); setActiveProblem(''); setActivePhoto(null); setQuestion(''); setSession(n => n + 1);
        }
        const id = ++requestId.current;
        setBusy(true); setError('');
        if (history.length) { setPending(message); setQuestion(''); }
        try {
            let options: RequestInit;
            if (image) {
                const form = new FormData();
                form.set('problem', nextProblem); form.set('message', message);
                form.set('history', JSON.stringify(history)); form.set(history.length ? 'image' : 'problem_image', image);
                if (!history.length) { form.set('work', ''); form.set('mode', nextMode); }
                options = {method: 'POST', body: form};
            } else {
                options = {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(history.length ? {problem: nextProblem, work: '', message, history} : {problem: nextProblem, work: '', mode: nextMode, message, history})};
            }
            const res = await fetch(history.length ? '/api/tutor' : '/api/work-check', options); const data = await readApiResponse<Result>(res, 'Could not get an explanation.');
            if (id !== requestId.current) return;
            setActiveProblem(!history.length && data.interpretation ? plainText(data.interpretation.problem) || nextProblem : nextProblem); setActivePhoto(image); setResults(prev => history.length ? [...prev, data] : [data]); setTurns([...history, { role: 'user', content: message }, { role: 'assistant', content: JSON.stringify(data) }]); setQuestion('');
        } catch (e) { if (id !== requestId.current) return; setError(e instanceof Error ? e.message : 'Could not get an explanation.'); if (history.length) setQuestion(message); } finally { if (id === requestId.current) { setBusy(false); setPending(''); } }
    }
    // Guided mode: one request per learner move. The server keeps no state, so the client resends the transcript each time.
    async function guideStep(action: GuideAction, message: string, startProblem = '', startImage: File|null = null) {
        const starting = action === 'start';
        const problemText = starting ? startProblem : activeProblem, image = starting ? startImage : activePhoto, history = starting ? [] : guideTurns;
        const level = action === 'hint' ? hintLevel + 1 : hintLevel;
        if (starting) {
            if (results.length || guide.length) threadId.current = ++threadCount.current;
            setResults([]); setTurns([]); setGuide([]); setGuideTurns([]); setHintLevel(0); setGuideInput(''); setActiveProblem(''); setActivePhoto(null); setQuestion(''); setSession(n => n + 1);
        }
        const id = ++requestId.current;
        setBusy(true); setError('');
        if (action === 'reply') { setPending(message); setGuideInput(''); }
        try {
            let options: RequestInit;
            if (image) {
                const form = new FormData();
                form.set('problem', problemText); form.set('action', action); form.set('message', message); form.set('hint_level', String(level)); form.set('history', JSON.stringify(history)); form.set('image', image);
                options = {method: 'POST', body: form};
            } else {
                options = {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({problem: problemText, action, message, hint_level: level, history})};
            }
            const res = await fetch('/api/guide', options); const { response } = await readApiResponse<{ response: GuideResponse }>(res, 'Could not get guidance.');
            if (id !== requestId.current) return;
            if (starting) { setActiveProblem(problemText); setActivePhoto(image); }
            setGuide(prev => [...prev, { learner: action === 'reply' ? message : '', action, response }]);
            setGuideTurns([...history, { role: 'user', content: guideMessage(action, message, level) }, { role: 'assistant', content: JSON.stringify(response) }]);
            setHintLevel(response.verdict === 'correct' || response.finished ? 0 : level);
        } catch (e) { if (id !== requestId.current) return; setError(e instanceof Error ? e.message : 'Could not get guidance.'); if (action === 'reply') setGuideInput(message); } finally { if (id === requestId.current) { setBusy(false); setPending(''); } }
    }
    // "Finish it": swap the guided questions for the full solution, keeping the guided transcript above it.
    async function finishIt() {
        const id = ++requestId.current;
        setBusy(true); setError('');
        try {
            let options: RequestInit;
            if (activePhoto) {
                const form = new FormData();
                form.set('problem', activeProblem); form.set('work', ''); form.set('mode', 'solve'); form.set('problem_image', activePhoto);
                options = {method: 'POST', body: form};
            } else {
                options = {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({problem: activeProblem, work: '', mode: 'solve'})};
            }
            const res = await fetch('/api/work-check', options); const data = await readApiResponse<Result>(res, 'Could not get the solution.');
            if (id !== requestId.current) return;
            const message = 'Explain this problem with a full solution.';
            setActiveProblem(data.interpretation ? plainText(data.interpretation.problem) || activeProblem : activeProblem); setResults([data]); setTurns([{ role: 'user', content: message }, { role: 'assistant', content: JSON.stringify(data) }]); setQuestion('');
        } catch (e) { if (id !== requestId.current) return; setError(e instanceof Error ? e.message : 'Could not get the solution.'); } finally { if (id === requestId.current) setBusy(false); }
    }
    function recordResult(skill: string, level: number, score: number) { const key = skillKey(skill); setMastery(prev => ({ ...prev, [key]: updateMastery(prev[key] ?? INITIAL_MASTERY, level, score) })); }
    function addProblem() {
        const currentId = threadId.current;
        const nextId = ++threadCount.current;
        setThreads(prev => {
            const hasCurrent = prev.some(t => t.id === currentId);
            const updated = hasCurrent
                ? prev.map(t => t.id === currentId ? { ...t, problem, draftPhoto: photo } : t)
                : (problem.trim() || photo ? [...prev, { id: currentId, title: problem.trim() || 'New problem', problem, activeProblem, results, turns, photo: activePhoto, draftPhoto: photo, guide, guideTurns, hintLevel }] : prev);
            return [...updated, { id: nextId, title: 'New problem', problem: '', activeProblem: '', results: [], turns: [], photo: null, draftPhoto: null, guide: [], guideTurns: [], hintLevel: 0 }];
        });
    }

    function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const validationError = imageUploadError(file);
        if (validationError) { setError(validationError); return; }
        setPhoto(file); setError('');
    }
    const lastGuide = guide[guide.length - 1]?.response, lastResult = results[results.length - 1]?.response;
    const guideFinished = lastGuide?.finished === true;
    const shownProblem = lastResult?.formatted_problem ?? lastGuide?.formatted_problem ?? null;
    const practiceSource = lastResult ? (lastResult.kind !== 'clarification' ? lastResult.formatted_problem : null) : guideFinished ? lastGuide.formatted_problem : null;
    return (
        <div className="app-shell">
            <header className="topbar">
                <a className="brand" href="/" aria-label="Math Tutor home">
                    <span className="brand-icon">
                        m<span>↗</span>
                    </span>
                    math tutor
                    <span className="beta">EARLY ACCESS</span>
                </a>
                <span className="header-note">
                    <GraduationCap size={18} /> A little clarity goes a long way.
                </span>
            </header>

            <div className="workspace">
                <aside className="sidebar">
                    <div>
                        <p className="eyebrow">YOUR WORKSPACE</p>
                        <button type="button" className="new-problem" onClick={addProblem}>
                            <Plus size={17} /> New problem
                        </button>
                        {threads.length > 0 && (
                            <ul className="thread-list" aria-label="Your problems">
                                {threads.map(t => (
                                    <li key={t.id} className={t.id === threadId.current && practiceProblem === null ? 'thread active' : 'thread'}>
                                        <button type="button" className="thread-open" onClick={() => openThread(t)} title={t.title}>
                                            {t.title}
                                        </button>
                                        <button type="button" className="thread-delete" aria-label={`Delete ${t.title}`} onClick={() => deleteThread(t.id)} title="Delete problem">
                                            <X size={14} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <div className="sidebar-note">
                        <div className="tiny-mark">✳</div>
                        <h3>Understand the why.</h3>
                        <p>Work through the steps. Ask a question. Make the method your own.</p>
                    </div>

                    <div className="scope-note">
                        First milestone<br />
                        <span>Explain · Ask · Understand</span>
                    </div>
                </aside>

                <main>
                    {practiceProblem !== null ? (
                        <PracticeScreen key={session + ':' + plainText(practiceProblem)} problem={practiceProblem} mastery={mastery} onResult={recordResult} onExit={() => setPracticeProblem(null)} />
                    ) : (<>
                    <div className="page-heading">
                        <div>
                            <p className="eyebrow">PROBLEM STUDIO</p>
                            <h1>Let’s make it make sense.</h1>
                            <p>A clear explanation, one step at a time.</p>
                        </div>
                        <span className="status-pill">
                            <span /> {configured === null ? 'Connecting…' : configured ? 'Live AI' : 'Setup needed'}
                        </span>
                    </div>

                    <div className="studio-grid">
                        <section className="input-panel">
                            <div className="panel-heading">
                                <span className="number">01</span>
                                <h2>Your problem</h2>
                            </div>
                            <div className="mode-select" role="radiogroup" aria-label="What would you like to do?">
                                {modes.map(m => (
                                    <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={mode === m.id ? 'mode active' : 'mode'} disabled={busy} onClick={() => setMode(m.id)}>
                                        <strong>{m.label}</strong><span>{m.hint}</span>
                                    </button>
                                ))}
                            </div>

                            <form onSubmit={e => { e.preventDefault(); if (mode === 'guide') { void guideStep('start', '', problem, photo); return; } send(problem, mode === 'evaluate' ? 'Check my attempt and explain the problem.' : 'Explain this problem with a full solution.', [], photo, mode); }}>
                                {/* Hidden file input supporting mobile camera capture */}
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    capture="environment"
                                    className="sr-only"
                                    onChange={handleImageUpload}
                                    disabled={busy}
                                />

                                {/* Photo upload button */}
                                <button
                                    type="button"
                                    className="photo-upload-button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={busy || configured !== true}
                                >
                                    <Camera size={15} />
                                    <span>{photo ? 'Replace photo' : mode === 'evaluate' ? 'Attach a photo of your problem and work' : 'Attach a photo'}</span>
                                </button>

                                {photo && <div className="photo-attachment">
                                    {preview && <img src={preview} alt="Attached math problem" />}
                                    <div><strong>{photo.name}</strong><span>Ready to send with your question</span></div>
                                    <button type="button" aria-label="Remove attached photo" disabled={busy} onClick={() => setPhoto(null)}><X size={16}/></button>
                                </div>}
                                <label htmlFor="problem" className="sr-only">{mode === 'evaluate' ? 'Problem and your attempt' : 'Problem'}</label>
                                <textarea autoComplete="off"
                                    id="problem"
                                    placeholder={mode === 'evaluate' ? (photo ? "Optional: e.g. Check question 3." : "Type your problem, then your steps and answer.") : photo ? "Optional: e.g. Explain question 3." : "Type your problem here."}
                                    maxLength={9000}
                                    value={problem}
                                    onChange={e => setProblem(e.target.value)}
                                    disabled={busy}
                                />
                                <div className="input-caption">
                                    <span>Use ^ for powers, / for fractions</span>
                                    <span>{problem.length}/9000</span>
                                </div>

                                <button
                                    className="primary-button"
                                    disabled={busy || configured !== true || (!problem.trim() && !photo)}
                                >
                                    {busy ? <LoaderCircle className="spin" size={17} /> : <Sparkles size={17} />}
                                    {busy ? 'Working through it…' : modes.find(m => m.id === mode)!.action}
                                    {!busy && <ArrowUpRight size={17} />}
                                </button>
                            </form>

                            {configured === false && (
                                <p className="setup-note" role="status">
                                    Configure OPENAI_API_KEY on the local server to enable explanations.
                                </p>
                            )}
                        </section>

                        <section className="explanation-panel" aria-label="Tutor explanation">
                            <div className="panel-heading">
                                <span className="number">02</span>
                                <h2>The explanation</h2>
                                <span className="panel-tag">YOUR TUTOR</span>
                            </div>

                            {!results.length && !guide.length && !busy && (
                                <div className="empty-state">
                                    <div className="illustration" aria-hidden="true">
                                        <span className="line l1" />
                                        <span className="line l2" />
                                        <span className="curve" />
                                        <span className="dot" />
                                        <span className="equation">x = ?</span>
                                    </div>
                                    <h3>Every problem has a starting point.</h3>
                                    <p>Add your problem on the left. We’ll unpack the idea, walk through the steps, and leave room for your questions.</p>
                                    <div className="empty-features">
                                        <span><Check size={14} /> Clear steps</span>
                                        <span><Check size={14} /> Follow-up questions</span>
                                    </div>
                                </div>
                            )}

                            {shownProblem && (
                                <div className={guide.length > 0 ? 'problem-context pinned' : 'problem-context'}>
                                    <p className="eyebrow">WE’RE WORKING ON</p>
                                    {results[0]?.interpretation && <p className="interpretation-note">Our interpretation of your submission.</p>}
                                    <div className="problem-text">
                                        <RichContent content={shownProblem} />
                                    </div>
                                    {lastGuide && <GuideSoFar steps={lastGuide.established} />}
                                </div>
                            )}

                            {guide.length > 0 && <GuideTranscript entries={guide} pending={results.length ? '' : pending} />}
                            <div className="responses" aria-live="polite">
                                {results.map((r, index) => (
                                    <article className="tutor-response" key={index}>
                                        {index > 0 && (
                                            <div className="learner-question">
                                                <span>You asked</span>
                                                <p>{turns[index * 2]?.content}</p>
                                            </div>
                                        )}
                                        {r.review && r.interpretation && <WorkReview interpretation={r.interpretation} review={r.review}/>}
                                        <div className="response-heading">
                                            <Sparkles size={17} />
                                            <h3>{r.response.title}</h3>
                                        </div>
                                        <p>
                                            <RichContent content={r.response.intro} />
                                        </p>
                                        <ol className="steps">
                                            {r.response.steps.map((step, i) => (
                                                <li key={i}>
                                                    <span className="step-number">{i + 1}</span>
                                                    <div>
                                                        {step.title && <strong className="step-title">{step.title}</strong>}
                                                        <RichContent content={step.content} />
                                                    </div>
                                                </li>
                                            ))}
                                        </ol>
                                        {r.response.kind === 'solution' && r.response.answer.length > 0 && (
                                            <div className="answer">
                                                <p className="eyebrow">FINAL ANSWER</p>
                                                <RichContent content={r.response.answer} />
                                            </div>
                                        )}
                                        {r.response.intuition.length > 0 && (
                                            <div className="intuition">
                                                <p className="eyebrow">WHY THIS MAKES SENSE</p>
                                                <RichContent content={r.response.intuition} />
                                            </div>
                                        )}
                                        <p className="closing">
                                            <RichContent content={r.response.closing} />
                                        </p>
                                    </article>
                                ))}
                                {busy && pending && results.length > 0 && (
                                    <article className="tutor-response">
                                        <div className="learner-question">
                                            <span>You asked</span>
                                            <p>{pending}</p>
                                        </div>
                                    </article>
                                )}
                            </div>

                            {busy && (
                                <div className="loading" role="status">
                                    <LoaderCircle size={19} className="spin" />
                                    <div>
                                        Working through the problem…
                                        <small>Preparing the explanation.</small>
                                    </div>
                                </div>
                            )}

                            {error && (
                                <div className="error" role="alert">
                                    {error} Your input is still here; you can try again.
                                </div>
                            )}

                            {guide.length > 0 && results.length === 0 && (
                                <div className="followup guide-controls">
                                    <p className="eyebrow">{guideFinished ? 'YOU GOT IT' : 'YOUR NEXT STEP'}</p>
                                    {!guideFinished && (
                                        <form onSubmit={e => { e.preventDefault(); if (guideInput.trim()) void guideStep('reply', guideInput.trim()); }}>
                                            <label htmlFor="guide-reply" className="sr-only">Your next step</label>
                                            <input autoComplete="off" id="guide-reply" value={guideInput} onChange={e => setGuideInput(e.target.value)} maxLength={3000} disabled={busy} placeholder="Type your step or answer, or ask a question…" />
                                            <button aria-label="Send your step" disabled={busy || !guideInput.trim()}><ArrowUp size={19} /></button>
                                        </form>
                                    )}
                                    <div className="guide-actions">
                                        {!guideFinished && (
                                            <button className="suggestion" disabled={busy || hintLevel >= MAX_HINT_LEVEL || guide[guide.length - 1].response.kind === 'clarification'} onClick={() => void guideStep('hint', '')} title={hintLevel >= MAX_HINT_LEVEL ? 'You’ve seen the whole step. Try it, or use Finish it.' : undefined}>
                                                <Lightbulb size={14} /> Give me a hint{hintLevel > 0 ? ` (${hintLevel}/${MAX_HINT_LEVEL})` : ''}
                                            </button>
                                        )}
                                        <button className="suggestion" disabled={busy} onClick={() => void finishIt()}>
                                            {guideFinished ? 'Show the full solution' : 'Finish it'} <ArrowUpRight size={14} />
                                        </button>
                                    </div>
                                </div>
                            )}

                            {results.length > 0 && (
                                <div className="followup">
                                    <p className="eyebrow">KEEP THE CONVERSATION GOING</p>
                                    <button
                                        className="suggestion"
                                        disabled={busy}
                                        onClick={() => send(activeProblem, 'Why does this method work?', turns, activePhoto)}
                                    >
                                        Why does this method work? <ArrowUpRight size={14} />
                                    </button>
                                    <form onSubmit={e => { e.preventDefault(); send(activeProblem, question, turns, activePhoto); }}>
                                        <label htmlFor="question" className="sr-only">Follow-up question</label>
                                        <input autoComplete="off"
                                            id="question"
                                            value={question}
                                            onChange={e => setQuestion(e.target.value)}
                                            maxLength={3000}
                                            disabled={busy}
                                            placeholder="Ask about a step you’re unsure of…"
                                        />
                                        <button aria-label="Send follow-up" disabled={busy || !question.trim()}>
                                            <ArrowUp size={19} />
                                        </button>
                                    </form>
                                </div>
                            )}

                            {practiceSource && !busy && (
                                <div className="practice-entry">
                                    <p className="eyebrow">PRACTICE</p>
                                    <button className="primary-button" onClick={() => setPracticeProblem(practiceSource)}>
                                        <Dumbbell size={16} /> Practice this concept <ArrowUpRight size={16} />
                                    </button>
                                </div>
                            )}
                        </section>
                    </div>

                    <footer>
                        Your questions are welcome here. <span>Photos, text & conversational explanations</span>
                    </footer>
                    </>)}
                </main>
            </div>
        </div>
    );
}
