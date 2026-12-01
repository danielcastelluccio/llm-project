'use client';
import { useEffect, useState, useRef } from 'react';
import { postApi } from '../lib/http';
import { loadSavedThreads, saveStoredThreads } from '../lib/storage/threads';
import { canApplyRemoteProblemText } from '../lib/sync/draft';
import { imageUploadError } from '../lib/uploads/limits';
import WorkReview from '../components/WorkReview';
import PracticeScreen, { type PersistedPracticeState } from '../components/PracticeScreen';
import GuideTranscript, { GuideSoFar } from '../components/GuideTranscript';
import {INITIAL_MASTERY,skillKey,updateMastery,type Mastery} from '../lib/practice/mastery';
import {plainText} from '../lib/tutor/contract';
import type {Interpretation,Review,SubmissionMode} from '../lib/work-check/contract';
import {guideMessage,MAX_HINT_LEVEL,type GuideAction,type GuideEntry,type GuideResponse} from '../lib/guide/contract';
import { RichContent } from '../components/MathText';
import { ArrowUp, ArrowUpRight, Check, Copy, Link2, LoaderCircle, Pencil, Plus, Sparkles, GraduationCap, Camera, X, Dumbbell, Lightbulb } from 'lucide-react';
import type { Content, TutorResponse, Turn } from '../lib/tutor/contract';
type Mode = SubmissionMode | 'guide';
type Thread = { id: number; title: string; problem: string; activeProblem: string; results: Result[]; turns: Turn[]; photo: File|null; draftPhoto: File|null; guide: GuideEntry[]; guideTurns: Turn[]; hintLevel: number; photoKey?: string|null; draftPhotoKey?: string|null; practiceState?: PersistedPracticeState|null };
type RemoteThread = { id: number; title: string; problem: string; activeProblem: string; results: Result[]; turns: Turn[]; photoKey: string|null; draftPhotoKey: string|null; practiceState?: PersistedPracticeState|null };
type Result = { response: TutorResponse; interpretation?: Interpretation; review?: Review|null };
const modes: { id: Mode; label: string; hint: string; action: string }[] = [
    { id: 'guide', label: 'Guide me through it', hint: 'One step at a time', action: 'Guide me' },
    { id: 'solve', label: 'Solve it', hint: 'Full explanation', action: 'Solve it' },
    { id: 'evaluate', label: 'Evaluate my attempt', hint: 'Check my work', action: 'Evaluate my attempt' },
];
const STORAGE_KEY = 'math-tutor.threads.v1';
export default function Home() {
    const [photo, setPhoto] = useState<File|null>(null);
    const [preview, setPreview] = useState('');
    const [activePhoto, setActivePhoto] = useState<File|null>(null);
    useEffect(() => {
        if (!photo) { setPreview(''); return; }
        const url = URL.createObjectURL(photo); setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [photo]);
    const requestId = useRef(0), threadId = useRef(0), localCount = useRef(0), hydrated = useRef(false), remoteRef = useRef(false), syncFetchIdRef = useRef(0);
    const [threads, setThreads] = useState<Thread[]>([]);
    const [editingId, setEditingId] = useState<number|null>(null), [editingTitle, setEditingTitle] = useState('');
    const [workspaceId, setWorkspaceId] = useState(''), [syncOpen, setSyncOpen] = useState(false), [syncInput, setSyncInput] = useState(''), [syncStatus, setSyncStatus] = useState('');
    const draftPhotoKeyRef = useRef<string|null>(null), activePhotoKeyRef = useRef<string|null>(null);
    const fileInputRef = useRef<HTMLInputElement>
        (null);
    const [problem, setProblem] = useState(''), [mode, setMode] = useState<Mode>('solve'), [guide, setGuide] = useState<GuideEntry[]>([]), [guideTurns, setGuideTurns] = useState<Turn[]>([]), [hintLevel, setHintLevel] = useState(0), [guideInput, setGuideInput] = useState(''), [activeProblem, setActiveProblem] = useState(''), [question, setQuestion] = useState(''), [pending, setPending] = useState(''), [turns, setTurns] = useState<Turn[]>([]), [results, setResults] = useState<Result[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [configured, setConfigured] = useState<boolean | null>(null), [session, setSession] = useState(0), [practiceProblem, setPracticeProblem] = useState<Content|null>(null), [mastery, setMastery] = useState<Record<string, Mastery>>({});
    useEffect(() => { fetch('/api/status').then(r => r.json()).then(s => { const status = s as { liveConfigured: boolean }; setConfigured(status.liveConfigured); }).catch(() => { setConfigured(false); }); }, []);
    const clientIdRef = useRef(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Math.random()));
    const busyRef = useRef(false);
    const pendingSyncRef = useRef(false);
    const problemRef = useRef('');
    const photoRef = useRef<File|null>(null);
    const practiceProblemRef = useRef<Content|null>(null);
    const isProblemFocusedRef = useRef(false);
    const lastProblemTypedAtRef = useRef(0);
    const draftSyncTimerRef = useRef<ReturnType<typeof setTimeout>|null>(null);
    const creatingThreadRef = useRef<Promise<number|null>|null>(null);
    const resultsLenRef = useRef(0);
    const guideLenRef = useRef(0);
    useEffect(() => { busyRef.current = busy; }, [busy]);
    useEffect(() => { problemRef.current = problem; }, [problem]);
    useEffect(() => { photoRef.current = photo; }, [photo]);
    useEffect(() => { practiceProblemRef.current = practiceProblem; }, [practiceProblem]);
    useEffect(() => { resultsLenRef.current = results.length; }, [results.length]);
    useEffect(() => { guideLenRef.current = guide.length; }, [guide.length]);
    const [syncReady, setSyncReady] = useState(false);
    const [remoteSyncVersion, setRemoteSyncVersion] = useState(0);
    async function fetchRemoteImage(key: string|null|undefined): Promise<File|null> {
        if (!key) return null;
        try {
            const res = await fetch(`/api/uploads/${key}`);
            if (!res.ok) return null;
            const blob = await res.blob();
            const name = res.headers.get('X-Image-Filename') || 'photo.jpg';
            return new File([blob], name, { type: blob.type || 'image/jpeg' });
        } catch { return null; }
    }
    async function loadRemoteThreads(silentRefresh = false): Promise<boolean> {
        if (silentRefresh && busyRef.current) {
            pendingSyncRef.current = true;
            return false;
        }
        const fetchId = ++syncFetchIdRef.current;
        try {
            const res = await fetch('/api/threads', { cache: 'no-store' });
            const data = await res.json().catch(() => ({})) as { workspaceId?: string; threads?: RemoteThread[]; persistenceAvailable?: boolean; error?: string };
            if (fetchId !== syncFetchIdRef.current) return false;
            if (data.workspaceId) setWorkspaceId(data.workspaceId);
            else {
                const ws = await fetch('/api/workspace', { cache: 'no-store' }).then(r => r.json()).catch(() => ({})) as { workspaceId?: string };
                if (fetchId !== syncFetchIdRef.current) return false;
                if (ws.workspaceId) setWorkspaceId(ws.workspaceId);
            }
            if (!res.ok) {
                if (data.error) setError(`Cloud sync unavailable: ${data.error}`);
                return false;
            }
            if (!data.persistenceAvailable || !Array.isArray(data.threads)) return false;
            remoteRef.current = true;
            setSyncReady(true);
            const restored: Thread[] = await Promise.all(data.threads.map(async t => ({
                id: t.id, title: t.title, problem: t.problem, activeProblem: t.activeProblem, results: t.results, turns: t.turns,
                photoKey: t.photoKey, draftPhotoKey: t.draftPhotoKey,
                photo: await fetchRemoteImage(t.photoKey), draftPhoto: await fetchRemoteImage(t.draftPhotoKey),
                guide: [], guideTurns: [], hintLevel: 0,
                practiceState: t.practiceState ?? null,
            })));
            if (fetchId !== syncFetchIdRef.current) return false;
            if (silentRefresh) {
                setThreads(prev => [...restored, ...prev.filter(t => t.id < 0)]);
                const active = restored.find(t => t.id === threadId.current);
                if (active) {
                    setActiveProblem(active.activeProblem);
                    setResults(active.results);
                    setTurns(active.turns);
                    if (active.photoKey !== activePhotoKeyRef.current) {
                        activePhotoKeyRef.current = active.photoKey ?? null;
                        setActivePhoto(active.photo);
                    }
                    if (!photoRef.current && active.draftPhotoKey !== draftPhotoKeyRef.current) {
                        draftPhotoKeyRef.current = active.draftPhotoKey ?? null;
                        setPhoto(active.draftPhoto);
                    }
                    if (canApplyRemoteProblemText({
                        isFocused: isProblemFocusedRef.current,
                        lastTypedAt: lastProblemTypedAtRef.current,
                        now: Date.now(),
                    })) {
                        setProblem(active.problem);
                    }
                } else if (threadId.current > 0) {
                    if (restored.length > 0) {
                        const next = restored[0];
                        threadId.current = next.id; draftPhotoKeyRef.current = next.draftPhotoKey ?? null; activePhotoKeyRef.current = next.photoKey ?? null;
                        setProblem(next.problem); setPhoto(next.draftPhoto); setActiveProblem(next.activeProblem); setActivePhoto(next.photo); setResults(next.results); setTurns(next.turns);
                        setPracticeProblem(next.practiceState ? next.practiceState.source : null);
                    } else {
                        threadId.current = -(++localCount.current); draftPhotoKeyRef.current = null; activePhotoKeyRef.current = null;
                        setProblem(''); setPhoto(null); setActiveProblem(''); setActivePhoto(null); setResults([]); setTurns([]); setPracticeProblem(null);
                    }
                    setSession(n => n + 1);
                } else if (
                    restored.length > 0 &&
                    !problemRef.current.trim() &&
                    !photoRef.current &&
                    resultsLenRef.current === 0 &&
                    guideLenRef.current === 0 &&
                    practiceProblemRef.current === null
                ) {
                    const next = restored[restored.length - 1];
                    threadId.current = next.id; draftPhotoKeyRef.current = next.draftPhotoKey ?? null; activePhotoKeyRef.current = next.photoKey ?? null;
                    setProblem(next.problem); setPhoto(next.draftPhoto); setActiveProblem(next.activeProblem); setActivePhoto(next.photo); setResults(next.results); setTurns(next.turns);
                    setSession(n => n + 1);
                }
                setRemoteSyncVersion(v => v + 1);
                return true;
            }
            setThreads(restored);
            setRemoteSyncVersion(v => v + 1);
            if (restored.length > 0) {
                const local = await loadSavedThreads<Thread>(STORAGE_KEY).catch(() => null);
                const active = (typeof local?.activeId === 'number' ? restored.find(t => t.id === local.activeId) : undefined) ?? restored[0];
                threadId.current = active.id; draftPhotoKeyRef.current = active.draftPhotoKey ?? null; activePhotoKeyRef.current = active.photoKey ?? null;
                setProblem(active.problem); setPhoto(active.draftPhoto); setActiveProblem(active.activeProblem); setActivePhoto(active.photo); setResults(active.results); setTurns(active.turns);
                setPracticeProblem(active.practiceState ? active.practiceState.source : null);
            } else {
                threadId.current = -(++localCount.current); draftPhotoKeyRef.current = null; activePhotoKeyRef.current = null;
                setProblem(''); setPhoto(null); setActiveProblem(''); setActivePhoto(null); setResults([]); setTurns([]);
            }
            setSession(n => n + 1);
            return true;
        } catch { return false; }
    }
    async function persistThread(targetId: number, payload: { title: string; problem: string; activeProblem: string; results: Result[]; turns: Turn[]; photoKey: string|null; draftPhotoKey: string|null }) {
        if (!remoteRef.current) return;
        try {
            if (targetId <= 0 && creatingThreadRef.current) {
                const existingId = await creatingThreadRef.current;
                if (existingId && existingId > 0) {
                    await fetch(`/api/threads/${existingId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientIdRef.current }, body: JSON.stringify(payload) });
                    return;
                }
            }
            if (targetId > 0) {
                await fetch(`/api/threads/${targetId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientIdRef.current }, body: JSON.stringify(payload) });
                return;
            }
            const createPromise = (async (): Promise<number|null> => {
                const res = await fetch('/api/threads', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientIdRef.current }, body: JSON.stringify(payload) });
                if (!res.ok) return null;
                const data = await res.json() as { thread?: { id: number } };
                return data.thread?.id ?? null;
            })();
            creatingThreadRef.current = createPromise;
            const createdId = await createPromise;
            creatingThreadRef.current = null;
            if (!createdId) return;
            if (threadId.current === targetId) threadId.current = createdId;
            setThreads(prev => {
                const exists = prev.some(t => t.id === targetId);
                if (!exists) return [...prev, { id: createdId, ...payload, photo: activePhoto, draftPhoto: photo, guide, guideTurns, hintLevel }];
                return prev.map(t => t.id === targetId ? { ...t, id: createdId } : t);
            });
        } catch { creatingThreadRef.current = null; /* keep local copy on transient network error */ }
    }
    function syncDraftToServer(nextProblem = problem, nextDraftKey = draftPhotoKeyRef.current) {
        if (draftSyncTimerRef.current) {
            clearTimeout(draftSyncTimerRef.current);
            draftSyncTimerRef.current = null;
        }
        const currentId = threadId.current;
        if (!remoteRef.current) return;
        if (currentId <= 0 && !nextProblem.trim() && !nextDraftKey) return;
        const current = threads.find(t => t.id === currentId);
        const title = current?.title && current.title !== 'New problem' ? current.title : (nextProblem.trim().slice(0, 80) || 'New problem');
        void persistThread(currentId, {
            title, problem: nextProblem, activeProblem: current?.activeProblem ?? activeProblem,
            results: current?.results ?? results, turns: current?.turns ?? turns,
            photoKey: activePhotoKeyRef.current, draftPhotoKey: nextDraftKey,
        });
    }
    function scheduleDraftSync(nextProblem: string) {
        if (draftSyncTimerRef.current) clearTimeout(draftSyncTimerRef.current);
        draftSyncTimerRef.current = setTimeout(() => {
            draftSyncTimerRef.current = null;
            syncDraftToServer(nextProblem, draftPhotoKeyRef.current);
        }, 400);
    }
    useEffect(() => {
        let cancelled = false;
        async function init() {
            const loadedRemote = await loadRemoteThreads();
            if (cancelled) return;
            if (!loadedRemote) {
                const parsed = await loadSavedThreads<Thread>(STORAGE_KEY);
                if (cancelled) return;
                if (parsed && Array.isArray(parsed.threads)) {
                    const asFile = (value: unknown) => (typeof File !== 'undefined' && value instanceof File ? value : null);
                    const restored: Thread[] = parsed.threads
                        .filter((t): t is Thread => !!t && typeof t === 'object' && typeof (t as Thread).id === 'number' && typeof (t as Thread).title === 'string' && Array.isArray((t as Thread).results) && Array.isArray((t as Thread).turns))
                        .map(t => ({ ...t, problem: typeof t.problem === 'string' ? t.problem : '', activeProblem: typeof t.activeProblem === 'string' ? t.activeProblem : '', photo: asFile(t.photo), draftPhoto: asFile(t.draftPhoto) }));
                    localCount.current = restored.reduce((max, t) => Math.max(max, Math.abs(t.id)), 0);
                    if (restored.length > 0) {
                        setThreads(restored);
                        const active = restored.find(t => t.id === parsed.activeId) ?? restored[0];
                        threadId.current = active.id; setProblem(active.problem); setPhoto(active.draftPhoto); setActiveProblem(active.activeProblem); setActivePhoto(active.photo); setResults(active.results); setTurns(active.turns);
                        setPracticeProblem(active.practiceState ? active.practiceState.source : null);
                    }
                }
            }
            hydrated.current = true;
        }
        void init();
        return () => { cancelled = true; };
    }, []);
    // Subscribe to live Durable Object broadcasts and fall back to focus/visibility refresh.
    useEffect(() => {
        if (!syncReady) return;
        let closed = false;
        let ws: WebSocket | null = null;
        let retryMs = 1000;
        let openedOnce = false;
        let failedAttempts = 0;
        let timer: ReturnType<typeof setTimeout> | null = null;

        const connect = () => {
            if (closed) return;
            const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            ws = new WebSocket(`${proto}//${window.location.host}/api/sync?clientId=${encodeURIComponent(clientIdRef.current)}`);
            ws.onopen = () => {
                const reconnected = openedOnce;
                openedOnce = true; failedAttempts = 0; retryMs = 1000;
                if (reconnected) void loadRemoteThreads(true);
            };
            ws.onmessage = (event) => {
                try {
                    const msg = JSON.parse(String(event.data)) as { type?: string; senderId?: string | null };
                    if (msg.type === 'threads_updated' && msg.senderId !== clientIdRef.current) {
                        void loadRemoteThreads(true);
                    }
                } catch { /* ignore malformed broadcast */ }
            };
            ws.onclose = () => {
                if (closed) return;
                if (!openedOnce && ++failedAttempts >= 2) return;
                timer = setTimeout(connect, retryMs);
                retryMs = Math.min(retryMs * 2, 30000);
            };
            ws.onerror = () => { ws?.close(); };
        };

        const refresh = () => { if (document.visibilityState === 'visible') void loadRemoteThreads(true); };

        connect();
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            closed = true;
            if (timer) clearTimeout(timer);
            ws?.close();
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [syncReady, workspaceId]);
    useEffect(() => {
        if (!busy && pendingSyncRef.current && syncReady) {
            pendingSyncRef.current = false;
            void loadRemoteThreads(true);
        }
    }, [busy, syncReady]);
    useEffect(() => {
        if (!hydrated.current) return;
        const snapshot = threads.map(t => (t.id === threadId.current ? { ...t, problem, draftPhoto: photo } : t));
        void saveStoredThreads({ activeId: threadId.current, threads: snapshot }, STORAGE_KEY);
    }, [threads, problem, photo]);
    // Every problem worked on stays in the sidebar list; the open one is kept in sync as follow-ups arrive.
    useEffect(() => {
        const opening = results[0]?.response.formatted_problem ?? guide[0]?.response.formatted_problem;
        if (!opening) return;
        const existing = threads.find(t => t.id === threadId.current);
        const title = existing?.title && existing.title !== 'New problem' ? existing.title : (plainText(opening) || activeProblem);
        const saved: Thread = { id: threadId.current, title, problem, activeProblem, results, turns, photo: activePhoto, draftPhoto: photo, photoKey: activePhotoKeyRef.current, draftPhotoKey: draftPhotoKeyRef.current, guide, guideTurns, hintLevel };
        // The practice session lives on the thread but is saved by its own handler, so keep whatever the list entry has.
        setThreads(prev => prev.some(t => t.id === saved.id) ? prev.map(t => t.id === saved.id ? { ...saved, practiceState: t.practiceState } : t) : [...prev, saved]);
    }, [results, turns, activeProblem, activePhoto, guide, guideTurns, hintLevel]);
    // A new submission starts a new sidebar entry if the open one already has work in it; the input box is left alone.
    function startFresh() {
        if (results.length || guide.length) threadId.current = -(++localCount.current);
        setResults([]); setTurns([]); setGuide([]); setGuideTurns([]); setHintLevel(0); setGuideInput(''); setActiveProblem(''); setActivePhoto(null); setQuestion(''); setSession(n => n + 1);
    }
    function openThread(t: Thread) {
        requestId.current++; setBusy(false); setPending(''); setError(''); setPracticeProblem(t.practiceState ? t.practiceState.source : null);
        const currentId = threadId.current;
        setThreads(prev => prev.map(item => item.id === currentId ? { ...item, problem, draftPhoto: photo, draftPhotoKey: draftPhotoKeyRef.current } : item));
        threadId.current = t.id; draftPhotoKeyRef.current = t.draftPhotoKey ?? null; activePhotoKeyRef.current = t.photoKey ?? null;
        setProblem(t.problem); setPhoto(t.draftPhoto); setActiveProblem(t.activeProblem); setActivePhoto(t.photo); setResults(t.results); setTurns(t.turns); setGuide(t.guide); setGuideTurns(t.guideTurns); setHintLevel(t.hintLevel); setGuideInput(''); setQuestion(''); setSession(n => n + 1);
    }
    function savePracticeState(nextPracticeState: PersistedPracticeState | null) {
        const currentId = threadId.current;
        setThreads(prev => prev.map(t => t.id === currentId ? { ...t, practiceState: nextPracticeState } : t));
        if (!remoteRef.current || currentId <= 0) return;
        void fetch(`/api/threads/${currentId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientIdRef.current },
            body: JSON.stringify({ practiceState: nextPracticeState }),
        }).catch(() => {});
    }
    function renameThread(id: number, rawTitle: string) {
        const nextTitle = rawTitle.trim().slice(0, 200);
        setEditingId(null);
        if (!nextTitle) return;
        const target = threads.find(t => t.id === id);
        setThreads(prev => prev.map(t => t.id === id ? { ...t, title: nextTitle } : t));
        if (!remoteRef.current) return;
        if (id > 0) {
            void fetch(`/api/threads/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientIdRef.current },
                body: JSON.stringify({ title: nextTitle }),
            });
            return;
        }
        const isActive = id === threadId.current;
        void persistThread(id, {
            title: nextTitle,
            problem: target?.problem ?? (isActive ? problem : ''),
            activeProblem: target?.activeProblem ?? (isActive ? activeProblem : ''),
            results: target?.results ?? (isActive ? results : []),
            turns: target?.turns ?? (isActive ? turns : []),
            photoKey: target?.photoKey ?? (isActive ? activePhotoKeyRef.current : null),
            draftPhotoKey: target?.draftPhotoKey ?? (isActive ? draftPhotoKeyRef.current : null),
        });
    }
    function deleteThread(id: number) {
        const remaining = threads.filter(t => t.id !== id);
        setThreads(remaining);
        if (id > 0 && remoteRef.current) void fetch(`/api/threads/${id}`, { method: 'DELETE', headers: { 'X-Client-Id': clientIdRef.current } });
        if (id !== threadId.current) return;
        requestId.current++; setBusy(false); setPending(''); setError(''); setPracticeProblem(null); setQuestion(''); setGuideInput(''); setSession(n => n + 1);
        if (remaining.length > 0) {
            const next = remaining[0];
            threadId.current = next.id; draftPhotoKeyRef.current = next.draftPhotoKey ?? null; activePhotoKeyRef.current = next.photoKey ?? null;
            setProblem(next.problem); setPhoto(next.draftPhoto); setActiveProblem(next.activeProblem); setActivePhoto(next.photo); setResults(next.results); setTurns(next.turns); setGuide(next.guide); setGuideTurns(next.guideTurns); setHintLevel(next.hintLevel);
        } else {
            threadId.current = -(++localCount.current); draftPhotoKeyRef.current = null; activePhotoKeyRef.current = null;
            setProblem(''); setPhoto(null); setActiveProblem(''); setActivePhoto(null); setResults([]); setTurns([]); setGuide([]); setGuideTurns([]); setHintLevel(0);
        }
    }
    async function send(nextProblem: string, message: string, history: Turn[], image: File|null = null, nextMode: SubmissionMode = 'solve') {
        if (!history.length) startFresh();
        const id = ++requestId.current;
        setBusy(true); setError('');
        if (history.length) { setPending(message); setQuestion(''); }
        try {
            const data = history.length
                ? await postApi<Result>('/api/tutor', { problem: nextProblem, work: '', message, history }, image && { field: 'image', file: image }, 'Could not get an explanation.')
                : await postApi<Result>('/api/work-check', { problem: nextProblem, work: '', mode: nextMode, message, history }, image && { field: 'problem_image', file: image }, 'Could not get an explanation.');
            if (id !== requestId.current) return;
            const nextActiveProblem = !history.length && data.interpretation ? plainText(data.interpretation.problem) || nextProblem : nextProblem;
            const nextResults = history.length ? [...results, data] : [data];
            const nextTurns: Turn[] = [...history, { role: 'user', content: message }, { role: 'assistant', content: JSON.stringify(data) }];
            if (!history.length) activePhotoKeyRef.current = image === photo ? draftPhotoKeyRef.current : activePhotoKeyRef.current;
            setActiveProblem(nextActiveProblem); setActivePhoto(image); setResults(nextResults); setTurns(nextTurns); setQuestion('');
            const existing = threads.find(t => t.id === threadId.current);
            const title = history.length && existing?.title && existing.title !== 'New problem'
                ? existing.title
                : (plainText(nextResults[0].response.formatted_problem) || nextActiveProblem || 'New problem');
            void persistThread(threadId.current, { title, problem: nextProblem, activeProblem: nextActiveProblem, results: nextResults, turns: nextTurns, photoKey: activePhotoKeyRef.current, draftPhotoKey: draftPhotoKeyRef.current });
        } catch (e) { if (id !== requestId.current) return; setError(e instanceof Error ? e.message : 'Could not get an explanation.'); if (history.length) setQuestion(message); } finally { if (id === requestId.current) { setBusy(false); setPending(''); } }
    }
    // Guided mode: one request per learner move. The server keeps no state, so the client resends the transcript each time.
    async function guideStep(action: GuideAction, message: string, startProblem = '', startImage: File|null = null) {
        const starting = action === 'start';
        const problemText = starting ? startProblem : activeProblem, image = starting ? startImage : activePhoto, history = starting ? [] : guideTurns;
        const level = action === 'hint' ? hintLevel + 1 : hintLevel;
        if (starting) startFresh();
        const id = ++requestId.current;
        setBusy(true); setError('');
        if (action === 'reply') { setPending(message); setGuideInput(''); }
        try {
            const { response } = await postApi<{ response: GuideResponse }>('/api/guide', { problem: problemText, action, message, hint_level: level, history }, image && { field: 'image', file: image }, 'Could not get guidance.');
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
            const data = await postApi<Result>('/api/work-check', { problem: activeProblem, work: '', mode: 'solve' }, activePhoto && { field: 'problem_image', file: activePhoto }, 'Could not get the solution.');
            if (id !== requestId.current) return;
            const message = 'Explain this problem with a full solution.';
            setActiveProblem(data.interpretation ? plainText(data.interpretation.problem) || activeProblem : activeProblem); setResults([data]); setTurns([{ role: 'user', content: message }, { role: 'assistant', content: JSON.stringify(data) }]); setQuestion('');
        } catch (e) { if (id !== requestId.current) return; setError(e instanceof Error ? e.message : 'Could not get the solution.'); } finally { if (id === requestId.current) setBusy(false); }
    }
    function recordResult(skill: string, level: number, score: number) { const key = skillKey(skill); setMastery(prev => ({ ...prev, [key]: updateMastery(prev[key] ?? INITIAL_MASTERY, level, score) })); }
    function addProblem() {
        const currentId = threadId.current;
        const nextId = -(++localCount.current);
        setThreads(prev => {
            const hasCurrent = prev.some(t => t.id === currentId);
            const updated = hasCurrent
                ? prev.map(t => t.id === currentId ? { ...t, problem, draftPhoto: photo, draftPhotoKey: draftPhotoKeyRef.current } : t)
                : (problem.trim() || photo ? [...prev, { id: currentId, title: problem.trim() || 'New problem', problem, activeProblem, results, turns, photo: activePhoto, draftPhoto: photo, photoKey: activePhotoKeyRef.current, draftPhotoKey: draftPhotoKeyRef.current, guide, guideTurns, hintLevel }] : prev);
            return [...updated, { id: nextId, title: 'New problem', problem: '', activeProblem: '', results: [], turns: [], photo: null, draftPhoto: null, photoKey: null, draftPhotoKey: null, guide: [], guideTurns: [], hintLevel: 0 }];
        });
    }

    async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const validationError = imageUploadError(file);
        if (validationError) { setError(validationError); return; }
        setPhoto(file); setError('');
        if (!remoteRef.current) return;
        try {
            const form = new FormData();
            form.set('file', file);
            const res = await fetch('/api/uploads', { method: 'POST', body: form });
            if (!res.ok) return;
            const uploaded = await res.json() as { key?: string };
            if (uploaded.key) {
                draftPhotoKeyRef.current = uploaded.key;
                syncDraftToServer(problem, uploaded.key);
            }
        } catch { /* keep local File attachment if upload fails */ }
    }
    async function linkWorkspace(e: React.FormEvent) {
        e.preventDefault();
        setSyncStatus('');
        try {
            const res = await fetch('/api/workspace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspaceId: syncInput }) });
            const data = await res.json() as { workspaceId?: string; error?: string };
            if (!res.ok) { setSyncStatus(data.error || 'Could not link workspace.'); return; }
            setSyncInput(''); setSyncStatus('Linked!');
            await loadRemoteThreads();
        } catch { setSyncStatus('Could not link workspace.'); }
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
                <div className="topbar-right">
                    <span className="header-note">
                        <GraduationCap size={18} /> A little clarity goes a long way.
                    </span>
                    {workspaceId && (
                        <div className="workspace-sync">
                            <button type="button" className="sync-toggle" onClick={() => { setSyncOpen(o => !o); setSyncStatus(''); }}>
                                <Link2 size={15} /> Sync devices
                            </button>
                            {syncOpen && (
                                <div className="sync-panel">
                                    <div className="sync-code-row">
                                        <code title={workspaceId}>{workspaceId}</code>
                                        <button type="button" aria-label="Copy sync code" onClick={() => { void navigator.clipboard?.writeText(workspaceId); setSyncStatus('Copied!'); }}>
                                            <Copy size={12} />
                                        </button>
                                    </div>
                                    <form onSubmit={linkWorkspace}>
                                        <input value={syncInput} onChange={e => setSyncInput(e.target.value)} placeholder="Paste sync code…" aria-label="Sync code" />
                                        <button type="submit" disabled={!syncInput.trim()}>Link</button>
                                    </form>
                                    {syncStatus && <span className="sync-status">{syncStatus}</span>}
                                </div>
                            )}
                        </div>
                    )}
                </div>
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
                                        {editingId === t.id ? (
                                            <input
                                                className="thread-rename-input"
                                                value={editingTitle}
                                                onChange={e => setEditingTitle(e.target.value)}
                                                onBlur={() => renameThread(t.id, editingTitle)}
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') { e.preventDefault(); renameThread(t.id, editingTitle); }
                                                    else if (e.key === 'Escape') { setEditingId(null); }
                                                }}
                                                autoFocus
                                                maxLength={200}
                                                aria-label="Rename problem"
                                            />
                                        ) : (
                                            <>
                                                <button type="button" className="thread-open" onClick={() => { openThread(t); setPracticeProblem(null); }} title={t.title}>
                                                    {t.title}
                                                </button>
                                                <button type="button" className="thread-rename" aria-label={`Rename ${t.title}`} onClick={() => { setEditingId(t.id); setEditingTitle(t.title); }} title="Rename problem">
                                                    <Pencil size={13} />
                                                </button>
                                            </>
                                        )}
                                        <button type="button" className="thread-delete" aria-label={`Delete ${t.title}`} onClick={() => deleteThread(t.id)} title="Delete problem">
                                            <X size={14} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {threads.some(t => !!t.practiceState) && (
                            <div className="practice-sessions">
                                <p className="eyebrow">PRACTICE SESSIONS</p>
                                <ul className="thread-list" aria-label="Active practice sessions">
                                    {threads.filter(t => !!t.practiceState).map(t => (
                                        <li key={t.id} className={t.id === threadId.current && practiceProblem !== null ? 'thread active' : 'thread'}>
                                            <button type="button" className="thread-open" onClick={() => openThread(t)} title={`Practice: ${t.practiceState?.skill || t.title}`}>
                                                <span>Practice: {t.practiceState?.skill || t.title}</span>
                                            </button>
                                            <button type="button" className="thread-delete" aria-label={`Delete ${t.title}`} onClick={() => deleteThread(t.id)} title="Delete problem">
                                                <X size={14} />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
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
                        <PracticeScreen
                            key={session + ':' + plainText(practiceProblem)}
                            problem={practiceProblem}
                            mastery={mastery}
                            initialState={threads.find(t => t.id === threadId.current)?.practiceState ?? null}
                            syncVersion={remoteSyncVersion}
                            onStateChange={savePracticeState}
                            onResult={recordResult}
                            onExit={() => setPracticeProblem(null)}
                        />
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
                                    <button type="button" aria-label="Remove attached photo" disabled={busy} onClick={() => { setPhoto(null); draftPhotoKeyRef.current = null; if (threadId.current > 0) syncDraftToServer(problem, null); }}><X size={16}/></button>
                                </div>}
                                <label htmlFor="problem" className="sr-only">{mode === 'evaluate' ? 'Problem and your attempt' : 'Problem'}</label>
                                <textarea autoComplete="off"
                                    id="problem"
                                    placeholder={mode === 'evaluate' ? (photo ? "Optional: e.g. Check question 3." : "Type your problem, then your steps and answer.") : photo ? "Optional: e.g. Explain question 3." : "Type your problem here."}
                                    maxLength={9000}
                                    value={problem}
                                    onFocus={() => { isProblemFocusedRef.current = true; }}
                                    onChange={e => {
                                        const next = e.target.value;
                                        lastProblemTypedAtRef.current = Date.now();
                                        setProblem(next);
                                        scheduleDraftSync(next);
                                    }}
                                    onBlur={() => {
                                        isProblemFocusedRef.current = false;
                                        syncDraftToServer();
                                    }}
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
