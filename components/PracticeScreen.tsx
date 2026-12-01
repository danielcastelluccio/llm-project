'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,ArrowUp,Camera,Compass,Scale,X,Eye,Lightbulb,LoaderCircle,Send,SkipForward} from 'lucide-react';
import {RichContent} from './MathText';
import WorkReview from './WorkReview';
import GuideTranscript,{GuideSoFar} from './GuideTranscript';
import {readApiResponse} from '../lib/http';
import {imageUploadError} from '../lib/uploads/limits';
import {plainText,type Content,type TutorResponse,type Turn} from '../lib/tutor/contract';
import {assessmentText,type Interpretation,type Review,type Ruling} from '../lib/work-check/contract';
import type {PracticeBatch} from '../lib/practice/contract';
import {guideMessage,MAX_HINT_LEVEL,type GuideAction,type GuideEntry,type GuideResponse} from '../lib/guide/contract';
import {INITIAL_MASTERY,LEVELS,MAX_HINTS,batchLevels,levelForMastery,masteryLabel,pickNext,guidedScore,problemScore,skillKey,updateMastery,type Mastery} from '../lib/practice/mastery';
import {recordWeak,resolveWeak,topWeak,type Weak} from '../lib/practice/weak';
import {nextPracticeItemId,resolveDeferredPracticeSync,restorePracticeState} from '../lib/practice/sync';
type Evaluation={response:TutorResponse;interpretation:Interpretation;review:Review|null};
// basis is the weak-spot signature the problem was generated for; targeted are the weak spots it was built to practice.
type Item={id:number;level:number;variation:string;basis:string;targeted:string[];question:Content};
type Qa={question:string;response:TutorResponse};
const MAX_DISPUTES=2;
type Run={item:Item;attempt:string;checked:string;photo:File|null;checkedPhoto:File|null;lastWeak:string[];disputes:number;disputing:boolean;reason:string;ruling:Ruling|null;ask:string;asking:string;guide:GuideEntry[];guideTurns:Turn[];guiding:boolean;guideLevel:number;guideHints:number;guideInput:string;guidePending:string;qa:Qa[];hints:TutorResponse[];wrong:number;feedback:Evaluation|null;solution:Evaluation|null;status:'active'|'solved'|'revealed';score:number|null;busy:boolean;error:string};
type Done={level:number;variation:string;question:Content;status:'solved'|'revealed'|'skipped'|'missed';score:number|null};
type State={skill:string;startScore:number|null;pool:Item[];current:Run|null;done:Done[];weak:Weak[]};
export type PersistedPracticeState=State&{source:Content};
const WEAK_TARGETS=3;
const signature=(weak:Weak[])=>topWeak(weak,WEAK_TARGETS).join('|');
// A pooled problem is only usable if it still matches the learner's level and weak spots.
const isFresh=(item:Item,weak:Weak[],target:number)=>item.level===target&&item.basis===signature(weak);
const post=<T,>(url:string,body:unknown,fallback:string)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(res=>readApiResponse<T>(res,fallback));
// A photo of the learner's work goes up as multipart form data next to the text fields.
const postWithPhoto=<T,>(url:string,fields:Record<string,string>,photo:File|null,fallback:string)=>{
    if(!photo)return post<T>(url,fields,fallback);
    const form=new FormData();for(const [name,value] of Object.entries(fields))form.set(name,value);form.set('work_image',photo);
    return fetch(url,{method:'POST',body:form}).then(res=>readApiResponse<T>(res,fallback));
};
function PhotoPreview({file,disabled,onRemove}:{file:File;disabled:boolean;onRemove:()=>void}) {
    const [url,setUrl]=useState('');
    useEffect(()=>{
        let live=true;const reader=new FileReader();
        reader.onload=()=>{if(live)setUrl(String(reader.result));};
        reader.readAsDataURL(file);
        return()=>{live=false;};
    },[file]);
    return (
        <div className="photo-attachment">
            {url&&<img src={url} alt="Photo of your work"/>}
            <div><strong>{file.name}</strong><span>Will be sent with your answer</span></div>
            <button type="button" aria-label="Remove attached photo" disabled={disabled} onClick={onRemove}><X size={16}/></button>
        </div>
    );
}
const newRun=(item:Item):Run=>({item,attempt:'',checked:'',photo:null,checkedPhoto:null,lastWeak:[],disputes:0,disputing:false,reason:'',ruling:null,ask:'',asking:'',guide:[],guideTurns:[],guiding:false,guideLevel:0,guideHints:0,guideInput:'',guidePending:'',qa:[],hints:[],wrong:0,feedback:null,solution:null,status:'active',score:null,busy:false,error:''});
function startNext(state:State,target:number):State{
 const usable=state.pool.filter(item=>isFresh(item,state.weak,target));
 const index=pickNext(usable,target);
 if(index<0)return {...state,pool:[],current:null};
 return {...state,pool:usable.filter((_,i)=>i!==index),current:newRun(usable[index])};
}
function TutorBody({response}:{response:TutorResponse}) {
    return (
        <>
            <RichContent content={response.intro}/>
            {response.steps.length>0&&<ol className="steps">{response.steps.map((step,n)=><li key={n}><span className="step-number">{n+1}</span><div>{step.title&&<strong className="step-title">{step.title}</strong>}<RichContent content={step.content}/></div></li>)}</ol>}
            {response.kind==='solution'&&response.answer.length>0&&<div className="answer"><p className="eyebrow">FINAL ANSWER</p><RichContent content={response.answer}/></div>}
            {response.intuition.length>0&&<div className="intuition"><p className="eyebrow">WHY THIS MAKES SENSE</p><RichContent content={response.intuition}/></div>}
            {response.closing.length>0&&<p className="closing"><RichContent content={response.closing}/></p>}
        </>
    );
}
export default function PracticeScreen({problem:source,mastery,initialState,syncVersion,onStateChange,onResult,onExit}:{problem:Content;mastery:Record<string,Mastery>;initialState?:PersistedPracticeState|null;syncVersion?:number;onStateChange?:(state:PersistedPracticeState)=>void;onResult:(skill:string,level:number,score:number)=>void;onExit:()=>void}) {
    const problem=plainText(source);
    const [s,setS]=useState<State>(()=>initialState?restorePracticeState<State>(initialState):{skill:'',startScore:null,pool:[],current:null,done:[],weak:[]});
    const [fetching,setFetching]=useState(false),[fetchError,setFetchError]=useState(''),[summary,setSummary]=useState(false);
    const latest=useRef(s),nextId=useRef(nextPracticeItemId(initialState)),onStateChangeRef=useRef(onStateChange),skipNextEmitRef=useRef(false),lastSyncVersionRef=useRef(syncVersion??0),latestSyncVersionRef=useRef(syncVersion??0);
    useEffect(()=>{latest.current=s;},[s]);
    useEffect(()=>{onStateChangeRef.current=onStateChange;},[onStateChange]);
    useEffect(()=>{if(syncVersion!==undefined)latestSyncVersionRef.current=syncVersion;},[syncVersion]);
    const runBusy=Boolean(s.current?.busy);
    useEffect(()=>{
        const decision=resolveDeferredPracticeSync({
            syncVersion,
            lastAppliedVersion:lastSyncVersionRef.current,
            fetching,
            local:latest.current,
            remote:initialState,
        });
        if(!decision.apply||!decision.state)return;
        lastSyncVersionRef.current=decision.nextAppliedVersion;
        nextId.current=Math.max(nextId.current,nextPracticeItemId(initialState));
        skipNextEmitRef.current=true;
        if(decision.state.current)setSummary(false);
        setS(decision.state);
    },[syncVersion,initialState,fetching,runBusy]);
    useEffect(()=>{
        if(skipNextEmitRef.current){skipNextEmitRef.current=false;return;}
        if(!onStateChangeRef.current||(!s.current&&s.pool.length===0&&s.done.length===0))return;
        onStateChangeRef.current({source,skill:s.skill,startScore:s.startScore,pool:s.pool,current:s.current?{...s.current,photo:null,checkedPhoto:null,busy:false}:null,done:s.done,weak:s.weak});
    },[s,source]);
    const m=mastery[skillKey(s.skill)]??INITIAL_MASTERY,target=levelForMastery(m.score);
    const patchRun=(change:Partial<Run>)=>setS(prev=>prev.current?{...prev,current:{...prev.current,...change}}:prev);

    // Keep one problem ready for the current level and weak spots. When either changes the ready one is replaced.
    useEffect(()=>{
        const ready=s.pool.filter(item=>isFresh(item,s.weak,target)).length;
        if(fetching||fetchError||summary||ready>=1)return;
        const load=async()=>{
            setFetching(true);
            try {
                const {skill,current,pool,done,weak}=latest.current;
                const earlier=[...done,...(current?[{question:current.item.question,variation:current.item.variation}]:[]),...pool];
                const avoid=earlier.map(q=>plainText(q.question).slice(0,400)).slice(-20);
                const avoidVariations=earlier.map(q=>q.variation.slice(0,300)).slice(-20);
                const weakSpots=topWeak(weak,WEAK_TARGETS),basis=signature(weak);
                const data=await post<PracticeBatch>('/api/practice',{problem,levels:batchLevels(target),skill:skill||undefined,avoid,avoidVariations,weakSpots},'Could not create practice problems.');
                const items=data.problems.map(p=>({id:nextId.current++,level:p.level,variation:p.variation,basis,targeted:weakSpots,question:p.question}));
                if(latestSyncVersionRef.current!==lastSyncVersionRef.current)return;
                setS(prev=>{
                    const next={...prev,skill:prev.skill||data.skill,startScore:prev.startScore??(mastery[skillKey(data.skill)]??INITIAL_MASTERY).score,pool:[...prev.pool.filter(item=>isFresh(item,prev.weak,target)),...items]};
                    return prev.current?next:startNext(next,target);
                });
            } catch(e) {setFetchError(e instanceof Error?e.message:'Could not create practice problems.');}
            finally {setFetching(false);}
        };
        void load();
    },[s.pool,s.weak,target,fetching,fetchError,summary,problem,mastery]);

    function finish(status:'solved'|'revealed',score:number,extra:Partial<Run>,wrong?:number,assisted=false) {
        const {skill,current}=latest.current;if(!current)return;
        onResult(skill,current.item.level,score);
        // Giving up records a struggle; a clean solve of a targeted problem counts against its weak spots.
        const clean=status==='solved'&&!assisted&&current.guide.length===0&&(wrong??current.wrong)===0&&current.hints.length<=1;
        const struggle=status==='revealed'?[`Could not solve: ${plainText(current.item.question).slice(0,140)}`]:[];
        setS(prev=>{
            if(!prev.current)return prev;
            const weak=clean?resolveWeak(prev.weak,current.item.targeted):recordWeak(prev.weak,struggle);
            return {...prev,weak,current:{...prev.current,...extra,status,score,busy:false},done:[...prev.done,{level:current.item.level,variation:current.item.variation,question:current.item.question,status,score}]};
        });
    }
    async function run(action:(current:Run)=>Promise<void>) {
        const current=latest.current.current;if(!current)return;
        patchRun({busy:true,error:''});
        try {await action(current);} catch(e) {patchRun({busy:false,asking:'',ask:current.ask,guidePending:'',guideInput:current.guideInput,error:e instanceof Error?e.message:'Something went wrong. Please try again.'});}
    }
    // Having been guided caps the score; a solve that needed no guide hints scores like one with a single ordinary hint.
    const capGuided=(current:Run,score:number)=>current.guide.length?Math.min(score,guidedScore(current.guideHints)):score;
    const check=()=>run(async current=>{
        const data=await postWithPhoto<Evaluation>('/api/work-check',{problem:plainText(current.item.question),work:current.attempt,mode:'evaluate'},current.photo,'Could not check your work.');
        if(!data.review) {patchRun({busy:false,feedback:data});return;}
        if(data.review.overall_status==='correct') finish('solved',capGuided(current,problemScore({hints:current.hints.length,wrong:current.wrong})),{feedback:data,solution:current.solution??data},undefined,current.guide.length>0);
        else {
            patchRun({busy:false,feedback:data,checked:current.attempt,checkedPhoto:current.photo,lastWeak:data.review.weak_spots??[],ruling:null,disputing:false,reason:'',wrong:current.wrong+1,solution:current.solution??data});
            setS(prev=>({...prev,weak:recordWeak(prev.weak,data.review?.weak_spots??[])}));
        }
    });
    // A dispute asks the model to reconsider the latest assessment. Overturning it removes that wrong check and its weak spots.
    const dispute=()=>run(async current=>{
        const reason=current.reason.trim(),review=current.feedback?.review;
        if(!reason||!review) {patchRun({busy:false});return;}
        const data=await postWithPhoto<Evaluation&{ruling:Ruling}>('/api/work-check/dispute',{problem:plainText(current.item.question),work:current.checked,previous:assessmentText(review),reason},current.checkedPhoto,'Could not review your objection.');
        if(data.review?.overall_status==='correct') {
            setS(prev=>({...prev,weak:resolveWeak(prev.weak,current.lastWeak)}));
            finish('solved',capGuided(current,problemScore({hints:current.hints.length,wrong:Math.max(0,current.wrong-1)})),{feedback:data,solution:data,ruling:data.ruling,disputes:current.disputes+1,disputing:false,reason:'',lastWeak:[]},Math.max(0,current.wrong-1),current.guide.length>0);
            return;
        }
        setS(prev=>({...prev,weak:recordWeak(resolveWeak(prev.weak,current.lastWeak),data.review?.weak_spots??[])}));
        patchRun({busy:false,feedback:data,solution:data,ruling:data.ruling,disputes:current.disputes+1,disputing:false,reason:'',lastWeak:data.review?.weak_spots??[]});
    });
    const hint=()=>run(async current=>{
        const history:Turn[]=current.hints.flatMap(h=>[{role:'user' as const,content:'Give me a hint.'},{role:'assistant' as const,content:JSON.stringify({response:h})}]);
        const data=await post<{response:TutorResponse}>('/api/tutor',{problem:plainText(current.item.question),message:'Give me a hint. Do not reveal the final answer or the full solution.',history},'Could not get a hint.');
        patchRun({busy:false,hints:[...current.hints,data.response]});
    });
    // Guided help: one /api/guide request per move; reaching the answer solves the problem, scored by how many hints it took.
    const guideStep=(action:GuideAction,message='')=>run(async current=>{
        const starting=action==='start',level=action==='hint'?current.guideLevel+1:current.guideLevel,history=starting?[]:current.guideTurns;
        if(action==='reply')patchRun({guidePending:message,guideInput:''});
        const {response}=await post<{response:GuideResponse}>('/api/guide',{problem:plainText(current.item.question),action,message,hint_level:level,history},'Could not get guidance.');
        const guideHints=current.guideHints+(action==='hint'?1:0);
        const change:Partial<Run>={busy:false,guiding:true,guidePending:'',guide:[...current.guide,{learner:action==='reply'?message:'',action,response}],guideTurns:[...history,{role:'user',content:guideMessage(action,message,level)},{role:'assistant',content:JSON.stringify(response)}],guideLevel:response.verdict==='correct'||response.finished?0:level,guideHints};
        if(!response.finished){patchRun(change);return;}
        // The full solution is still loaded so the learner can read it and ask questions about it.
        const solution=current.solution??await post<Evaluation>('/api/work-check',{problem:plainText(current.item.question),work:'',mode:'solve'},'Could not load the solution.').catch(()=>null);
        finish('solved',guidedScore(guideHints),{...change,solution:solution??current.solution},undefined,true);
    });
    const reveal=()=>run(async current=>{
        const solution=current.solution??await post<Evaluation>('/api/work-check',{problem:plainText(current.item.question),work:'',mode:'solve'},'Could not load the solution.');
        finish('revealed',problemScore({hints:current.hints.length,wrong:current.wrong,revealed:true}),{solution});
    });
    // Skipping before any check changes nothing. Moving on after a wrong check counts as a miss and scores 0.
    const leave=(status:'skipped'|'missed')=>{
        const {skill,current}=latest.current;if(!current||current.busy)return;
        const score=status==='missed'?0:null;
        let after=target;
        if(score!==null){onResult(skill,current.item.level,score);after=levelForMastery(updateMastery(m,current.item.level,score).score);}
        setS(prev=>startNext({...prev,done:[...prev.done,{level:current.item.level,variation:current.item.variation,question:current.item.question,status,score}]},after));
    };
    // Follow-ups reuse the tutor endpoint with the displayed solution as the first assistant turn.
    const ask=(suggested?:string)=>run(async current=>{
        const message=(suggested??current.ask).trim();
        if(!message||!current.solution) {patchRun({busy:false});return;}
        patchRun({asking:message,ask:''});
        const history:Turn[]=[{role:'user',content:'Explain this problem with a full solution.'},{role:'assistant',content:JSON.stringify({response:current.solution.response})},...current.qa.flatMap(item=>[{role:'user' as const,content:item.question},{role:'assistant' as const,content:JSON.stringify({response:item.response})}])];
        const data=await post<{response:TutorResponse}>('/api/tutor',{problem:plainText(current.item.question),message,history},'Could not answer that question.');
        patchRun({busy:false,asking:'',qa:[...current.qa,{question:message,response:data.response}],ask:''});
    });
    const next=()=>setS(prev=>startNext(prev,target));
    const retry=()=>setFetchError('');

    const current=s.current,finished=current&&current.status!=='active';
    const checkedOnce=Boolean(current?.feedback?.review),unchanged=current?current.attempt===current.checked&&current.photo===current.checkedPhoto:false;
    const fileInput=useRef<HTMLInputElement>(null);
    function attachPhoto(e:React.ChangeEvent<HTMLInputElement>) {
        const file=e.target.files?.[0];e.target.value='';if(!file)return;
        const message=imageUploadError(file);
        if(message)patchRun({error:message});else patchRun({photo:file,error:''});
    }
    const solved=s.done.filter(d=>d.status==='solved').length,scored=s.done.filter(d=>d.score!==null);
    const average=scored.length?Math.round(scored.reduce((sum,d)=>sum+(d.score??0),0)/scored.length*100):null;
    return (
        <div className="practice-screen">
            <div className="page-heading">
                <div>
                    <p className="eyebrow">PRACTICE</p>
                    <h1>{s.skill||'Preparing your practice…'}</h1>
                    <div className="practice-source">Based on: <RichContent content={source}/></div>
                </div>
                <div className="practice-nav">
                    <button className="suggestion" onClick={onExit}><ArrowLeft size={14}/> Back to explanation</button>
                    {!summary&&s.done.length>0&&<button className="suggestion" onClick={()=>setSummary(true)}>Finish session</button>}
                </div>
            </div>
            <div className="practice-layout">
                <section className="practice-main">
                    {summary?(
                        <div className="practice-card">
                            <h2>Session summary</h2>
                            <p className="practice-progress">{solved} of {s.done.length} solved{average!==null&&` · average score ${average}%`}{s.startScore!==null&&` · mastery ${Math.round(s.startScore)} → ${Math.round(m.score)}`}</p>
                            <ol className="practice-history">{s.done.map((d,i)=>(
                                <li key={i}><span className={'practice-status practice-'+d.status}>{d.status==='solved'?'Solved':d.status==='revealed'?'Revealed':d.status==='missed'?'Missed':'Skipped'}</span> <small>Level {d.level}{d.score!==null&&` · ${Math.round(d.score*100)}%`}</small><div className="problem-text"><RichContent content={d.question}/></div></li>
                            ))}</ol>
                            <button className="primary-button practice-resume" onClick={()=>setSummary(false)}>Keep practicing</button>
                        </div>
                    ):current?(
                        <div className="practice-card">
                            <div className="work-section-heading"><strong>Problem {s.done.length+(finished?0:1)} · Level {current.item.level}: {LEVELS[current.item.level-1].name}</strong><span className={'practice-status practice-'+current.status}>{current.status==='solved'?'Solved':current.status==='revealed'?'Solution revealed':'In progress'}</span></div>
                            {current.guide.length>0
                                ?<div className="pinned pinned-problem"><div className="problem-text"><RichContent content={current.item.question}/></div><GuideSoFar steps={current.guide[current.guide.length-1].response.established}/></div>
                                :<div className="problem-text"><RichContent content={current.item.question}/></div>}
                            {current.hints.map((h,n)=><div className="work-hint" key={n}><h3>Hint {n+1}</h3><RichContent content={h.intro}/></div>)}
                            {current.guide.length>0&&<GuideTranscript entries={current.guide} pending={current.guidePending}/>}
                            {current.ruling&&<div className="work-hint practice-ruling"><h3>{current.ruling.verdict==='revised'?'Reassessed: the assessment changed':'Reassessed: the original assessment stands'}</h3><RichContent content={current.ruling.explanation}/></div>}
                            {current.feedback?.review&&<WorkReview interpretation={current.feedback.interpretation} review={current.feedback.review}/>}
                            {!finished&&current.feedback?.review&&current.feedback.review.overall_status!=='correct'&&current.disputes<MAX_DISPUTES&&(current.checked.trim()!==''||current.checkedPhoto!==null)&&(
                                current.disputing?(
                                    <form className="practice-dispute" onSubmit={e=>{e.preventDefault();void dispute();}}>
                                        <label htmlFor="practice-dispute">Why do you think this assessment is wrong?</label>
                                        <textarea autoComplete="off" id="practice-dispute" maxLength={2000} value={current.reason} disabled={current.busy} placeholder="e.g. My answer is the same value written differently, or step 2 is valid because…" onChange={e=>patchRun({reason:e.target.value})}/>
                                        <div className="practice-actions">
                                            <button className="primary-button" disabled={current.busy||!current.reason.trim()}>{current.busy?<LoaderCircle className="spin" size={15}/>:<Send size={15}/>} Ask for a reassessment</button>
                                            <button type="button" className="suggestion" disabled={current.busy} onClick={()=>patchRun({disputing:false})}>Cancel</button>
                                        </div>
                                    </form>
                                ):<button type="button" className="suggestion practice-dispute-open" disabled={current.busy} onClick={()=>patchRun({disputing:true})}><Scale size={14}/> I disagree with this assessment</button>
                            )}
                            {current.feedback&&!current.feedback.review&&<div className="work-hint"><h3>We couldn’t grade that</h3><RichContent content={current.feedback.response.intro}/></div>}
                            {!finished&&current.guiding&&(
                                <div className="followup guide-controls">
                                    <form onSubmit={e=>{e.preventDefault();if(current.guideInput.trim())void guideStep('reply',current.guideInput.trim());}}>
                                        <label htmlFor="practice-guide" className="sr-only">Your next step</label>
                                        <input autoComplete="off" id="practice-guide" value={current.guideInput} onChange={e=>patchRun({guideInput:e.target.value})} maxLength={3000} disabled={current.busy} placeholder="Type your step or answer, or ask a question…"/>
                                        <button aria-label="Send your step" disabled={current.busy||!current.guideInput.trim()}>{current.busy?<LoaderCircle className="spin" size={16}/>:<ArrowUp size={18}/>}</button>
                                    </form>
                                    <div className="guide-actions">
                                        <button type="button" className="suggestion" disabled={current.busy||current.guideLevel>=MAX_HINT_LEVEL||current.guide[current.guide.length-1]?.response.kind==='clarification'} onClick={()=>void guideStep('hint')}><Lightbulb size={14}/> Give me a hint{current.guideLevel>0?` (${current.guideLevel}/${MAX_HINT_LEVEL})`:''}</button>
                                        <button type="button" className="suggestion" disabled={current.busy} onClick={()=>void reveal()}><Eye size={14}/> Finish it</button>
                                        <button type="button" className="suggestion" disabled={current.busy} onClick={()=>patchRun({guiding:false})}>Work on my own</button>
                                    </div>
                                    <p className="practice-hint-text">Reaching the answer with guidance scores a little less than solving it alone. Finish it shows the solution and scores 0.</p>
                                </div>
                            )}
                            {!finished&&!current.guiding&&(
                                <form onSubmit={e=>{e.preventDefault();void check();}}>
                                    <label htmlFor="practice-attempt" className="sr-only">Your answer or working</label>
                                    <textarea autoComplete="off" id="practice-attempt" placeholder={current.photo?'Optional: add notes about your photo…':'Type your answer or working…'} maxLength={6000} value={current.attempt} disabled={current.busy} onChange={e=>patchRun({attempt:e.target.value})}/>
                                    <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={attachPhoto} disabled={current.busy}/>
                                    {current.photo&&<PhotoPreview file={current.photo} disabled={current.busy} onRemove={()=>patchRun({photo:null})}/>}
                                    <div className="practice-actions">
                                        <button className="primary-button" disabled={current.busy||(!current.attempt.trim()&&!current.photo)||(checkedOnce&&unchanged)}>{current.busy?<LoaderCircle className="spin" size={15}/>:<Send size={15}/>} {checkedOnce?'Check again':'Check my answer'}</button>
                                        <button type="button" className="suggestion" disabled={current.busy} onClick={()=>fileInput.current?.click()}><Camera size={14}/> {current.photo?'Replace photo':'Attach a photo'}</button>
                                        <button type="button" className="suggestion" disabled={current.busy||current.hints.length>=MAX_HINTS} onClick={()=>void hint()}><Lightbulb size={14}/> Give me a hint</button>
                                        <button type="button" className="suggestion" disabled={current.busy} onClick={()=>void(current.guide.length?patchRun({guiding:true}):guideStep('start'))}><Compass size={14}/> {current.guide.length?'Resume the guide':'Guide me'}</button>
                                        <button type="button" className="suggestion" disabled={current.busy} onClick={()=>void reveal()}><Eye size={14}/> Show the solution</button>
                                        {checkedOnce
                                            ?<button type="button" className="suggestion" disabled={current.busy} onClick={()=>leave('missed')}><ArrowRight size={14}/> Next problem</button>
                                            :<button type="button" className="suggestion" disabled={current.busy} onClick={()=>leave('skipped')}><SkipForward size={14}/> Skip</button>}
                                    </div>
                                    {checkedOnce&&<p className="practice-hint-text">Edit your answer and check again, or move on. Moving on without solving counts as a miss.</p>}
                                </form>
                            )}
                            {current.error&&<div className="error" role="alert">{current.error}</div>}
                            {finished&&current.solution&&(
                                <details className="practice-solution" open={current.status==='revealed'}>
                                    <summary>Full solution</summary>
                                    <div className="response-heading"><h3>{current.solution.response.title}</h3></div>
                                    <TutorBody response={current.solution.response}/>
                                </details>
                            )}
                            {finished&&current.solution&&(
                                <div className="practice-qa">
                                    <p className="eyebrow">QUESTIONS ABOUT THIS SOLUTION</p>
                                    {current.qa.map((item,n)=>(
                                        <article key={n} className="tutor-response">
                                            <div className="learner-question"><span>You asked</span><p>{item.question}</p></div>
                                            <TutorBody response={item.response}/>
                                        </article>
                                    ))}
                                    {current.busy&&current.asking&&<article className="tutor-response"><div className="learner-question"><span>You asked</span><p>{current.asking}</p></div></article>}
                                    {current.qa.length===0&&<button className="suggestion" disabled={current.busy} onClick={()=>void ask('Why does this method work?')}>Why does this method work?</button>}
                                    <form className="practice-ask" onSubmit={e=>{e.preventDefault();void ask();}}>
                                        <label htmlFor="practice-ask" className="sr-only">Ask about this solution</label>
                                        <input autoComplete="off" id="practice-ask" value={current.ask} onChange={e=>patchRun({ask:e.target.value})} maxLength={3000} disabled={current.busy} placeholder="Ask about a step you’re unsure of…"/>
                                        <button aria-label="Send question" disabled={current.busy||!current.ask.trim()}>{current.busy?<LoaderCircle className="spin" size={16}/>:<ArrowUp size={18}/>}</button>
                                    </form>
                                </div>
                            )}
                            {finished&&<button className="primary-button practice-resume" disabled={current.busy} onClick={next}>Next problem <ArrowRight size={16}/></button>}
                        </div>
                    ):(
                        <div className="practice-card">
                            {fetchError?<div className="error" role="alert">{fetchError} <button className="suggestion" onClick={retry}>Try again</button></div>:<div className="loading" role="status"><LoaderCircle size={19} className="spin"/><div>Preparing your next problem…<small>Problems are generated ahead of time so later ones appear instantly.</small></div></div>}
                        </div>
                    )}
                    {!summary&&current&&fetchError&&<div className="error" role="alert">{fetchError} <button className="suggestion" onClick={retry}>Try again</button></div>}
                </section>
                <aside className="mastery-card" aria-label="Mastery">
                    <p className="eyebrow">MASTERY</p>
                    <div className="mastery-score">{Math.round(m.score)}<small>/100</small></div>
                    <div className="mastery-label">{masteryLabel(m.score)}</div>
                    <div className="mastery-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(m.score)}><span style={{width:m.score+'%'}}/></div>
                    <p className="mastery-note">{m.attempts?`${m.attempts} scored ${m.attempts===1?'problem':'problems'}`:'Starting estimate · not enough data yet'}</p>
                    <p className="mastery-note">Next problems: Level {target} · {LEVELS[target-1].name}</p>
                    <p className="mastery-note">{s.pool.length>0?'Next problem ready':fetching?'Preparing the next problem…':''}</p>
                    {s.weak.length>0&&<div className="weak-spots"><p className="eyebrow">FOCUSING ON</p><ul>{topWeak(s.weak,WEAK_TARGETS).map(label=><li key={label}>{label}</li>)}</ul></div>}
                    {s.done.length>0&&<div className="mastery-history" aria-label="Recent results">{s.done.slice(-12).map((d,i)=><span key={i} className={'practice-dot practice-'+d.status} title={`Level ${d.level} · ${d.status}`}>{d.level}</span>)}</div>}
                    <p className="mastery-note">Kept in this browser tab only. Refreshing clears it.</p>
                </aside>
            </div>
        </div>
    );
}
