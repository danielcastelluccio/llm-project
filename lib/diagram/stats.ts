export const median=(sorted:number[])=>{
  const n=sorted.length;
  return n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2;
};

// Five-number summary with the usual school convention: quartiles are the medians of the lower and upper halves
// (the median itself is left out of both halves when the count is odd), and points beyond 1.5 IQR are outliers.
export function fiveNumber(values:number[]) {
  const s=[...values].sort((a,b)=>a-b),n=s.length,half=Math.floor(n/2);
  const q1=median(s.slice(0,half)),q3=median(s.slice(n-half)),m=median(s),iqr=q3-q1;
  const low=q1-1.5*iqr,high=q3+1.5*iqr,inside=s.filter(v=>v>=low&&v<=high);
  return {min:s[0],q1,median:m,q3,max:s[n-1],outliers:s.filter(v=>v<low||v>high),whiskerLow:inside[0]??s[0],whiskerHigh:inside[inside.length-1]??s[n-1]};
}

// Least-squares line and correlation coefficient; null when x never varies.
export function regression(points:[number,number][]):{slope:number;intercept:number;r:number}|null {
  const n=points.length,mx=points.reduce((a,p)=>a+p[0],0)/n,my=points.reduce((a,p)=>a+p[1],0)/n;
  let sxx=0,syy=0,sxy=0;
  for(const [x,y] of points){sxx+=(x-mx)**2;syy+=(y-my)**2;sxy+=(x-mx)*(y-my);}
  if(sxx<1e-12)return null;
  return {slope:sxy/sxx,intercept:my-sxy/sxx*mx,r:syy<1e-12?0:sxy/Math.sqrt(sxx*syy)};
}

// Abramowitz and Stegun 7.1.26, absolute error below 1.5e-7.
export function erf(x:number):number {
  const t=1/(1+.3275911*Math.abs(x)),poly=((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592;
  const y=1-poly*t*Math.exp(-x*x);
  return x>=0?y:-y;
}
export const normalCdf=(z:number)=>.5*(1+erf(z/Math.SQRT2));
export const normalPdf=(z:number)=>Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);
