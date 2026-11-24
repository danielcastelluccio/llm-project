export type Pt=[number,number];
const EPS=1e-12;

export const midpoint=(a:Pt,b:Pt):Pt=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
export const distance=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// The point on line ab closest to p.
export function foot(p:Pt,a:Pt,b:Pt):Pt|null {
  const dx=b[0]-a[0],dy=b[1]-a[1],len2=dx*dx+dy*dy;
  if(len2<EPS)return null;
  const t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/len2;
  return [a[0]+t*dx,a[1]+t*dy];
}
export function reflect(p:Pt,a:Pt,b:Pt):Pt|null {
  const f=foot(p,a,b);
  return f?[2*f[0]-p[0],2*f[1]-p[1]]:null;
}
export function rotate(p:Pt,center:Pt,radians:number):Pt {
  const c=Math.cos(radians),s=Math.sin(radians),x=p[0]-center[0],y=p[1]-center[1];
  return [center[0]+x*c-y*s,center[1]+x*s+y*c];
}
export const dilate=(p:Pt,center:Pt,k:number):Pt=>[center[0]+(p[0]-center[0])*k,center[1]+(p[1]-center[1])*k];

export function lineLine(a:Pt,b:Pt,c:Pt,d:Pt):Pt|null {
  const r:Pt=[b[0]-a[0],b[1]-a[1]],s:Pt=[d[0]-c[0],d[1]-c[1]],den=r[0]*s[1]-r[1]*s[0];
  if(Math.abs(den)<EPS)return null;
  const t=((c[0]-a[0])*s[1]-(c[1]-a[1])*s[0])/den;
  return [a[0]+t*r[0],a[1]+t*r[1]];
}
// Both intersections of line ab with a circle, ordered by position along a to b.
export function lineCircle(a:Pt,b:Pt,center:Pt,radius:number):Pt[] {
  const dx=b[0]-a[0],dy=b[1]-a[1],fx=a[0]-center[0],fy=a[1]-center[1];
  const A=dx*dx+dy*dy,B=2*(fx*dx+fy*dy),C=fx*fx+fy*fy-radius*radius;
  if(A<EPS)return [];
  const disc=B*B-4*A*C;
  if(disc<-1e-9)return [];
  const root=Math.sqrt(Math.max(0,disc)),ts=disc<=1e-12?[-B/(2*A)]:[(-B-root)/(2*A),(-B+root)/(2*A)];
  return ts.map(t=>[a[0]+t*dx,a[1]+t*dy] as Pt);
}
// Both intersections of two circles, ordered by x then y.
export function circleCircle(c1:Pt,r1:number,c2:Pt,r2:number):Pt[] {
  const d=distance(c1,c2);
  if(d<EPS||d>r1+r2+1e-9||d<Math.abs(r1-r2)-1e-9)return [];
  const a=(r1*r1-r2*r2+d*d)/(2*d),h=Math.sqrt(Math.max(0,r1*r1-a*a));
  const mx=c1[0]+a*(c2[0]-c1[0])/d,my=c1[1]+a*(c2[1]-c1[1])/d;
  const pts:Pt[]=[[mx+h*(c2[1]-c1[1])/d,my-h*(c2[0]-c1[0])/d],[mx-h*(c2[1]-c1[1])/d,my+h*(c2[0]-c1[0])/d]];
  return (h<1e-9?[pts[0]]:pts).sort((p,q)=>p[0]-q[0]||p[1]-q[1]);
}

export const centroid=(a:Pt,b:Pt,c:Pt):Pt=>[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3];
export function circumcenter(a:Pt,b:Pt,c:Pt):Pt|null {
  const d=2*(a[0]*(b[1]-c[1])+b[0]*(c[1]-a[1])+c[0]*(a[1]-b[1]));
  if(Math.abs(d)<EPS)return null;
  const a2=a[0]*a[0]+a[1]*a[1],b2=b[0]*b[0]+b[1]*b[1],c2=c[0]*c[0]+c[1]*c[1];
  return [(a2*(b[1]-c[1])+b2*(c[1]-a[1])+c2*(a[1]-b[1]))/d,(a2*(c[0]-b[0])+b2*(a[0]-c[0])+c2*(b[0]-a[0]))/d];
}
export function incenter(a:Pt,b:Pt,c:Pt):Pt|null {
  const la=distance(b,c),lb=distance(a,c),lc=distance(a,b),sum=la+lb+lc;
  if(sum<EPS)return null;
  return [(la*a[0]+lb*b[0]+lc*c[0])/sum,(la*a[1]+lb*b[1]+lc*c[1])/sum];
}
export function orthocenter(a:Pt,b:Pt,c:Pt):Pt|null {
  const o=circumcenter(a,b,c);
  return o?[a[0]+b[0]+c[0]-2*o[0],a[1]+b[1]+c[1]-2*o[1]]:null;
}

// Sutherland-Hodgman: the part of `subject` inside the convex polygon `clip`.
export function clipConvex(subject:Pt[],clip:Pt[]):Pt[] {
  const twice=clip.reduce((n,p,i)=>{const q=clip[(i+1)%clip.length];return n+p[0]*q[1]-q[0]*p[1];},0);
  const c=twice<0?[...clip].reverse():clip;
  let out=subject;
  for(let i=0;i<c.length&&out.length;i++){
    const a=c[i],b=c[(i+1)%c.length],input=out;
    const side=(p:Pt)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
    out=[];
    input.forEach((p,j)=>{
      const q=input[(j+1)%input.length],pin=side(p)>=-1e-12,qin=side(q)>=-1e-12;
      if(pin)out.push(p);
      if(pin!==qin){const x=lineLine(p,q,a,b);if(x)out.push(x);}
    });
  }
  return out;
}
export const polygonArea=(pts:Pt[])=>Math.abs(pts.reduce((n,p,i)=>{const q=pts[(i+1)%pts.length];return n+p[0]*q[1]-q[0]*p[1];},0))/2;
