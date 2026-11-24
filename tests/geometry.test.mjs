import test from 'node:test';
import assert from 'node:assert/strict';
import {foot,reflect,rotate,dilate,lineLine,lineCircle,circleCircle,centroid,circumcenter,incenter,orthocenter,midpoint,distance} from '../lib/diagram/geometry.ts';

const near=(p,q,eps=1e-9)=>{assert.ok(p&&Math.abs(p[0]-q[0])<eps&&Math.abs(p[1]-q[1])<eps,`${JSON.stringify(p)} != ${JSON.stringify(q)}`);};
test('midpoint, foot of a perpendicular and reflection',()=>{
  near(midpoint([2,1],[8,5]),[5,3]);near(foot([3,4],[0,0],[6,0]),[3,0]);near(foot([0,5],[0,0],[5,5]),[2.5,2.5]);
  near(reflect([3,4],[0,0],[6,0]),[3,-4]);near(reflect([1,0],[0,0],[1,1]),[0,1]);assert.equal(foot([1,1],[2,2],[2,2]),null);assert.equal(reflect([1,1],[2,2],[2,2]),null);
});
test('rotation and dilation about a centre',()=>{
  near(rotate([1,0],[0,0],Math.PI/2),[0,1]);near(rotate([2,1],[1,1],Math.PI),[0,1]);near(dilate([2,3],[1,1],3),[4,7]);near(dilate([2,3],[1,1],-1),[0,-1]);
});
test('line and circle intersections',()=>{
  near(lineLine([0,0],[4,4],[0,4],[4,0]),[2,2]);assert.equal(lineLine([0,0],[1,1],[0,1],[1,2]),null);
  const hits=lineCircle([-10,1],[10,1],[0,0],5);assert.equal(hits.length,2);near(hits[0],[-Math.sqrt(24),1]);near(hits[1],[Math.sqrt(24),1]);
  assert.equal(lineCircle([-10,6],[10,6],[0,0],5).length,0);assert.equal(lineCircle([-10,5],[10,5],[0,0],5).length,1);
  const c=circleCircle([0,0],5,[6,0],5);assert.equal(c.length,2);near(c[0],[3,-4]);near(c[1],[3,4]);
  assert.equal(circleCircle([0,0],1,[5,0],1).length,0);assert.equal(circleCircle([0,0],5,[1,0],1).length,0);assert.equal(circleCircle([0,0],1,[2,0],1).length,1);
});
test('triangle centres',()=>{
  const A=[0,0],B=[6,0],C=[0,8];
  near(centroid(A,B,C),[2,8/3]);near(circumcenter(A,B,C),[3,4]);near(orthocenter(A,B,C),[0,0]);
  const i=incenter(A,B,C);near(i,[2,2]);for(const [p,q] of [[A,B],[B,C],[A,C]])assert.ok(Math.abs(distance(i,foot(i,p,q))-2)<1e-9);
  assert.equal(circumcenter([0,0],[1,1],[2,2]),null);
  const O=circumcenter([1,5],[7,2],[-3,-1]);assert.ok(Math.abs(distance(O,[1,5])-distance(O,[7,2]))<1e-9&&Math.abs(distance(O,[1,5])-distance(O,[-3,-1]))<1e-9);
});
