import { Quaternion, Vector3 } from '../vendor/three-dice-r180/three.module.min.js';
import { DIE_RADIUS } from './die-geometry.js';
const UP=new Vector3(0,1,0), AX=new Vector3(1,0,0), AZ=new Vector3(0,0,1);
export const FACE_NORMALS=Object.freeze({1:[0,1,0],2:[0,0,1],3:[1,0,0],4:[-1,0,0],5:[0,0,-1],6:[0,-1,0]});
export const EDGES=['south','north','east','west'];
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v)),mix=(a,b,u)=>a+(b-a)*u,smooth=t=>t*t*(3-2*t);
function seedOf(v){let h=2166136261;for(const c of String(v))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;}
function stream(seed){let s=seedOf(seed);return ()=>{s+=0x6d2b79f5;let z=Math.imul(s^(s>>>15),1|s);z^=z+Math.imul(z^(z>>>7),61|z);return ((z^(z>>>14))>>>0)/4294967296;};}
export function resolveTop(quaternion){let best=-2,face=0;for(const [number,axis] of Object.entries(FACE_NORMALS)){const d=new Vector3(...axis).applyQuaternion(quaternion).y;if(d>best){best=d;face=+number;}}return face;}
export function targetFor(face,yaw){return new Quaternion().setFromAxisAngle(UP,yaw).multiply(new Quaternion().setFromUnitVectors(new Vector3(...FACE_NORMALS[face]),UP)).normalize();}
export function supportHeight(quaternion,size=1){return size*((.5-DIE_RADIUS)*[AX,UP,AZ].reduce((n,v)=>n+Math.abs(v.clone().applyQuaternion(quaternion).y),0)+DIE_RADIUS);}
// Authoritative values enter here. The seeded generator never picks or changes either face.
export function makeRoll(faces,seed=37,edge='south',{landingZ=0,lane=0}={}){
 if(!Array.isArray(faces)||faces.length!==2||!faces.every(n=>Number.isInteger(n)&&n>=1&&n<=6))throw new TypeError('Supply exactly two integer faces from 1 to 6.');
 if(!EDGES.includes(edge))throw new TypeError('edge must be north, south, east or west.');
 const r=stream(seed),j=(a)=>(r()*2-1)*a;
 const dice=faces.map((face,i)=>{
  const side=i?1:-1, delay=i?.036+j(.008):0;
  const boundaries=[delay,delay+(i?.473:.441)+j(.018)];
  boundaries.push(boundaries[1]+(i?.205:.220)+j(.011));
  boundaries.push(boundaries[2]+.135+j(.009));
  boundaries.push(boundaries[3]+.106+j(.007));
  const xStart=side*(.70+j(.10))+j(.13)+lane,zStart=(edge==='north'?-1:1)*(7.87+j(.19));
  const start=(edge==='south'||edge==='north')?[xStart,zStart]:[(edge==='west'?-1:1)*(6.91+j(.16)),side*(.60+j(.10))+lane];
  const end=[side*(1.02+j(.11))+j(.09),(i?-.20:.29)+j(.16)+landingZ];
  const displacement=new Vector3(end[0]-start[0],0,end[1]-start[1]).normalize();
  const axis1=new Vector3(-displacement.z+j(.22),j(.38),displacement.x+j(.28)).normalize();
  const axis2=new Vector3(j(.25),side*(.90+j(.11)),j(.32)).normalize();
  const target=targetFor(face,side*(.31+j(.09))+j(.06));
  return {face,target,start,end,delay,boundaries,axis1,axis2,bend:side*(.48+j(.15)),lift:[(i?1.79:1.55)+j(.14),.33+j(.055),.073+j(.014)], spin:[(i?2.45:2.79)*Math.PI+j(.46),.59*Math.PI+j(.25),.095*Math.PI+j(.06),-.033*Math.PI+j(.02),0], twist:[(i?1.49:1.17)*Math.PI+j(.51),.21*Math.PI+j(.14),-.035*Math.PI+j(.08),.018*Math.PI+j(.015),0]};
 });
 const contacts=dice.flatMap((d,i)=>d.boundaries.slice(1,4).map((time,bounce)=>({time,die:i,contact:bounce+1,gain:[i?.74:.93,.38,.16][bounce]}))).sort((a,b)=>a.time-b.time);
 return {faces:[...faces],seed,edge,dice,contacts,settle:Math.max(...dice.map(d=>d.boundaries[4]))};
}
export function sampleDie(d,t,size=1.16){
 const b=d.boundaries, active=t>=d.delay;const clamped=clamp(t,b[0],b[4]);
 let segment=0;while(segment<3&&clamped>b[segment+1])segment++;
 const u=clamp((clamped-b[segment])/(b[segment+1]-b[segment]));
 const progressStops=[0,.754,.933,.986,1];
 const decel=segment===0?u*(1.025-.025*u):1-(1-u)**(segment===3?1.7:1.12);
 const progress=mix(progressStops[segment],progressStops[segment+1],decel);
 const direction=new Vector3(d.end[0]-d.start[0],0,d.end[1]-d.start[1]).normalize();
 const lateral=d.bend*Math.sin(progress*Math.PI)*(1-.20*progress);
 const x=mix(d.start[0],d.end[0],progress)-direction.z*lateral;
 const z=mix(d.start[1],d.end[1],progress)+direction.x*lateral;
 const angleU=segment===3?smooth(u):u;
 const angle=mix(d.spin[segment],d.spin[segment+1],angleU),twist=mix(d.twist[segment],d.twist[segment+1],angleU);
 const quaternion=new Quaternion().setFromAxisAngle(d.axis1,angle).multiply(new Quaternion().setFromAxisAngle(d.axis2,twist)).multiply(d.target).normalize();
 const flight=segment<3?(4*d.lift[segment]*u*(1-u)+(segment===0?.073*(1-u):0)):0;
 const y=supportHeight(quaternion,size)+flight;
 return {position:new Vector3(x,y,z),quaternion,height:flight,visible:active,size,top:resolveTop(quaternion)};
}
