'use client';
import {Lightbulb,Sparkles} from 'lucide-react';
import {RichContent} from './MathText';
import {hasContent,type Content} from '../lib/tutor/contract';
import type {GuideEntry,GuideVerdict} from '../lib/guide/contract';
const verdictLabels:Partial<Record<GuideVerdict,string>>={correct:'Right',partly_correct:'Almost there',incorrect:'Not quite'};
// What the learner has established so far; sits under the pinned problem so it stays in view.
export function GuideSoFar({steps}:{steps:Content[]}) {
    if(!steps.length)return null;
    return (
        <div className="guide-sofar">
            <p className="eyebrow">WHAT YOU’VE DONE SO FAR</p>
            <ol>{steps.map((step,i)=><li key={i}><RichContent content={step}/></li>)}</ol>
        </div>
    );
}
export default function GuideTranscript({entries,pending}:{entries:GuideEntry[];pending:string}) {
    return (
        <div className="guide-transcript" aria-live="polite">
            {entries.map((entry,index)=>{
                const r=entry.response,last=index===entries.length-1;
                return (
                    <article className="tutor-response guide-turn" key={index}>
                        {entry.learner&&<div className="learner-question"><span>You said</span><p>{entry.learner}</p></div>}
                        {hasContent(r.feedback)&&(
                            <div className={entry.action==='hint'?'guide-feedback hint':'guide-feedback '+r.verdict}>
                                <p className="eyebrow">{entry.action==='hint'?<><Lightbulb size={12}/> HINT</>:(verdictLabels[r.verdict]??'GUIDE').toUpperCase()}</p>
                                <RichContent content={r.feedback}/>
                            </div>
                        )}
                        {r.finished&&(
                            <>
                                <div className="answer"><p className="eyebrow">FINAL ANSWER</p><RichContent content={r.answer}/></div>
                                {hasContent(r.closing)&&<p className="closing"><RichContent content={r.closing}/></p>}
                            </>
                        )}
                        {hasContent(r.prompt)&&(
                            <div className={last?'guide-prompt':'guide-prompt past'}>
                                <p className="eyebrow">{last&&<Sparkles size={12}/>} {!last?'ASKED':r.kind==='clarification'?'QUESTION FOR YOU':`YOUR TURN · STEP ${Math.min(r.steps_done+1,r.steps_total)}`}</p>
                                <RichContent content={r.prompt}/>
                                {last&&r.kind==='guide'&&(
                                    <div className="guide-progress">
                                        <div className="guide-bar" role="progressbar" aria-valuemin={0} aria-valuemax={r.steps_total} aria-valuenow={r.steps_done} aria-label="Steps completed">
                                            <span style={{width:`${Math.round(r.steps_done/r.steps_total*100)}%`}}/>
                                        </div>
                                        <small>{r.steps_done} of about {r.steps_total} steps done</small>
                                    </div>
                                )}
                            </div>
                        )}
                    </article>
                );
            })}
            {pending&&<article className="tutor-response"><div className="learner-question"><span>You said</span><p>{pending}</p></div></article>}
        </div>
    );
}
