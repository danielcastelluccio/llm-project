'use client';
import { useEffect, useState, useRef } from 'react';
import { readApiResponse } from '../lib/http';
import { imageUploadError } from '../lib/uploads/limits';
import WorkReview from '../components/WorkReview';
import {plainText} from '../lib/tutor/contract';
import type {Interpretation,Review} from '../lib/work-check/contract';
import { RichContent } from '../components/MathText';
import { ArrowUp, ArrowUpRight, BookOpen, Check, ChevronRight, LoaderCircle, Plus, Sparkles, GraduationCap, Camera, X } from 'lucide-react';
import type { TutorResponse, Turn } from '../lib/tutor/contract';
type Result = { response: TutorResponse; interpretation?: Interpretation; review?: Review|null };
export default function Home() {
    const [photo, setPhoto] = useState<File|null>(null);
    const [preview, setPreview] = useState('');
    const [activePhoto, setActivePhoto] = useState<File|null>(null);
    useEffect(() => {
        if (!photo) { setPreview(''); return; }
        const url = URL.createObjectURL(photo); setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [photo]);
    const fileInputRef = useRef<HTMLInputElement>
        (null);
    const [problem, setProblem] = useState(''), [activeProblem, setActiveProblem] = useState(''), [question, setQuestion] = useState(''), [turns, setTurns] = useState<Turn[]>([]), [results, setResults] = useState<Result[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [configured, setConfigured] = useState<boolean | null>(null);
    useEffect(() => { fetch('/api/status').then(r => r.json()).then(s => { const status = s as { liveConfigured: boolean }; setConfigured(status.liveConfigured); }).catch(() => { setConfigured(false); }); }, []);
    async function send(nextProblem: string, message: string, history: Turn[], image: File|null = null) {
        if (!history.length) {
            setResults([]); setTurns([]); setActiveProblem(''); setActivePhoto(null); setQuestion('');
        }
        setBusy(true); setError(''); try {
            let options: RequestInit;
            if (image) {
                const form = new FormData();
                form.set('problem', nextProblem); form.set('message', message);
                form.set('history', JSON.stringify(history)); form.set(history.length ? 'image' : 'problem_image', image);
                if (!history.length) form.set('work', '');
                options = {method: 'POST', body: form};
            } else {
                options = {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({problem: nextProblem, work: '', message, history})};
            }
            const res = await fetch(history.length ? '/api/tutor' : '/api/work-check', options); const data = await readApiResponse<Result>(res, 'Could not get an explanation.');
            setActiveProblem(!history.length && data.interpretation ? plainText(data.interpretation.problem) || nextProblem : nextProblem); setActivePhoto(image); setResults(prev => history.length ? [...prev, data] : [data]); setTurns([...history, { role: 'user', content: message }, { role: 'assistant', content: JSON.stringify(data) }]); setQuestion('');
        } catch (e) { setError(e instanceof Error ? e.message : 'Could not get an explanation.'); } finally { setBusy(false); }
    }
    function reset() { setActiveProblem(''); setResults([]); setTurns([]); setQuestion(''); setError(''); setProblem(''); setPhoto(null); setActivePhoto(null); }

    function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const validationError = imageUploadError(file);
        if (validationError) { setError(validationError); return; }
        setPhoto(file); setError('');
    }
    const examples = ['2x + 3 = 11', 'x^2 - 5x + 6 = 0', '3(x - 2) = 12'];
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
                        <button className="nav-item active" onClick={reset} disabled={busy}>
                            <BookOpen size={18} /> Problem studio <ChevronRight size={15} />
                        </button>
                        <button className="new-problem" onClick={reset} disabled={busy}>
                            <Plus size={17} /> New problem
                        </button>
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
                            <p className="help-text">Add a problem and, optionally, your attempted solution in the same box or photo. We’ll explain the solution and check any work you include.</p>

                            <form onSubmit={e => { e.preventDefault(); send(problem, 'Explain this problem with a full solution.', [], photo); }}>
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
                                    <span>{photo ? 'Replace photo' : 'Attach a photo'}</span>
                                </button>

                                {photo && <div className="photo-attachment">
                                    {preview && <img src={preview} alt="Attached math problem" />}
                                    <div><strong>{photo.name}</strong><span>Ready to send with your question</span></div>
                                    <button type="button" aria-label="Remove attached photo" disabled={busy} onClick={() => setPhoto(null)}><X size={16}/></button>
                                </div>}
                                <label htmlFor="problem" className="sr-only">Problem and optional attempted solution</label>
                                <textarea
                                    id="problem"
                                    placeholder={photo ? "Optional: e.g. Explain question 3, or check my working." : "Type your problem here. If you’ve tried solving it, include your steps and answer too."}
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
                                    {busy ? 'Working through it…' : 'Explain & check'}
                                    {!busy && <ArrowUpRight size={17} />}
                                </button>
                            </form>

                            <div className="examples">
                                <p className="eyebrow">OR TRY AN EXAMPLE</p>
                                {examples.map((example, i) => (
                                    <button
                                        key={example}
                                        disabled={busy || configured !== true}
                                        onClick={() => {
                                            setProblem(example); setPhoto(null);
                                            send(example, 'Explain this problem with a full solution.', []);
                                        }}
                                    >
                                        <span>
                                            <small>{i === 1 ? 'QUADRATIC' : 'LINEAR EQUATION'}</small>
                                            <span className="example-equation">{example}</span>
                                        </span>
                                        <ArrowUpRight size={17} />
                                    </button>
                                ))}
                            </div>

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

                            {!results.length && !busy && (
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

                            {results.length > 0 && (
                                <div className="problem-context">
                                    <p className="eyebrow">WE’RE WORKING ON</p>
                                    {results[0]?.interpretation && <p className="interpretation-note">Our interpretation of your submission.</p>}
                                    <div className="problem-text">
                                        <RichContent content={results[results.length - 1].response.formatted_problem} />
                                    </div>
                                </div>
                            )}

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
                                                        <RichContent content={step.content} />
                                                    </div>
                                                </li>
                                            ))}
                                        </ol>
                                        {r.response.answer.length > 0 && (
                                            <div className="answer">
                                                <p className="eyebrow">{r.response.kind === 'solution' ? 'FINAL ANSWER' : 'ANSWER'}</p>
                                                <RichContent content={r.response.answer} />
                                            </div>
                                        )}
                                        <p className="closing">
                                            <RichContent content={r.response.closing} />
                                        </p>
                                    </article>
                                ))}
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
                                        <input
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
                        </section>
                    </div>

                    <footer>
                        Your questions are welcome here. <span>Photos, text & conversational explanations</span>
                    </footer>
                </main>
            </div>
        </div>
    );
}
