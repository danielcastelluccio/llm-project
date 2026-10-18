import {RichContent} from './MathText';
import {statusLabels,type Interpretation,type Review} from '../lib/work-check/contract';
export default function WorkReview({interpretation,review}:{interpretation:Interpretation;review:Review}){
 return <section className="work-review" aria-label="Review of your work">
     <div className="work-section-heading"><h3>Review of your work</h3><span className={'assessment assessment-'+review.overall_status}>{statusLabels[review.overall_status]}</span></div>
     <p className="interpretation-note">Model assessment · Not independently mathematically verified</p><RichContent content={review.summary}/>
     <ol className="work-step-reviews">{review.steps.map((assessment,index)=><li key={assessment.id}><div className="work-section-heading"><strong>Line {index+1}</strong><span className={'assessment assessment-'+assessment.assessment}>{statusLabels[assessment.assessment]}</span></div><div className="submitted-step"><RichContent content={interpretation.steps[index].content}/></div><RichContent content={assessment.feedback}/></li>)}</ol>
     <div className="answer"><div className="work-section-heading"><h3>Final answer assessment</h3><span className={'assessment assessment-'+review.final_answer_status}>{statusLabels[review.final_answer_status]}</span></div><RichContent content={review.final_answer_feedback}/></div>
     {review.next_hint.length>0&&<div className="work-hint"><h3>What to try next</h3><RichContent content={review.next_hint}/></div>}
 </section>;
}
