// ===== RIG: one skeleton for Santa and every robot =====
const POSE0={lean:.04,tw:0,side:0,hx:0,hy:0,hz:0,drop:.15,fwd:0,
 aLx:.18,aLy:0,aLz:.16,eL:.42,wL:0, aRx:.18,aRy:0,aRz:.16,eR:.42,wR:0, fL:.45,fR:.45, tL:0,tR:0,
 flx:.16,flz:.12,frx:.16,frz:-.28,fly:0,fry:0,flp:0,frp:0};
const pose=o=>Object.assign({},POSE0,o);
const POSES={
 idle:pose({}),
 guard:pose({lean:.16,hx:-.06,drop:.32,aLx:.85,aLz:.22,eL:1.45,aRx:.65,aRz:.25,eR:1.55,fL:1.5,fR:1.5,flx:.3,frx:.3,flz:.65,frz:-.65}),
 wL:pose({lean:.05,tw:-.5,drop:.4,aLx:-.5,aLz:.55,eL:1.9,aRx:.9,eR:1.5,fL:1.6,fR:1.6,flz:.4,frz:-.9,flx:.3,frx:.35}),
 sL:pose({lean:.34,tw:.62,hy:-.5,drop:.45,fwd:.5,aLx:1.62,aLy:-.1,aLz:.05,eL:.06,aRx:.2,aRz:.4,eR:1.8,fL:1.6,fR:1.6,flz:1.1,frz:-1.1,flx:.3,frx:.35}),
 wR:pose({lean:.05,tw:.5,drop:.4,aRx:-.5,aRz:.55,eR:1.9,aLx:.9,eL:1.5,fL:1.6,fR:1.6,flz:.9,frz:-.4,flx:.35,frx:.3}),
 sR:pose({lean:.34,tw:-.62,hy:.5,drop:.45,fwd:.5,aRx:1.62,aRy:-.1,aRz:.05,eR:.06,aLx:.2,aLz:.4,eL:1.8,fL:1.6,fR:1.6,flz:1.1,frz:-1.1,flx:.35,frx:.3}),
 wU:pose({lean:-.22,drop:.1,hx:-.2,aLx:2.9,aLz:.18,eL:.8,aRx:2.9,aRz:.18,eR:.8,fL:1.6,fR:1.6,flz:.3,frz:-.5,flx:.35,frx:.35}),
 sU:pose({lean:.72,drop:1.05,fwd:.4,hx:-.45,aLx:1.15,aLz:.02,eL:.12,aRx:1.15,aRz:.02,eR:.12,fL:1.6,fR:1.6,flz:.9,frz:-.9,flx:.5,frx:.5}),
 wS:pose({lean:-.1,drop:0,hx:.1,aLx:.6,aLz:1.0,eL:.9,aRx:.6,aRz:1.0,eR:.9,fL:1.4,fR:1.4,fry:1.7,frz:.55,frx:.25,frp:.3}),
 sS:pose({lean:.42,drop:1.0,hx:-.25,aLx:.1,aLz:.8,eL:.5,aRx:.1,aRz:.8,eR:.5,fL:1.4,fR:1.4,frz:.7,flz:-.4,flx:.6,frx:.6}),
 beam:pose({lean:-.16,drop:.42,hx:-.1,aLx:-.35,aLz:.75,eL:.9,aRx:-.35,aRz:.75,eR:.9,fL:1.5,fR:1.5,flz:.7,frz:-.7,flx:.4,frx:.4}),
 hurt:pose({lean:-.3,tw:.25,side:.12,hx:.25,hz:.2,drop:.35,fwd:-.3,aLx:.3,aLz:.7,eL:.8,aRx:.9,aRz:.4,eR:1.4,flz:.3,frz:-.9}),
 dash:pose({lean:.5,drop:.55,hx:-.4,aLx:-.7,aLz:.35,eL:.7,aRx:-.7,aRz:.35,eR:.7,fL:1.4,fR:1.4,flz:.9,frz:-.9}),
 kneel:pose({lean:.46,drop:2.15,hx:.22,aLx:.5,aLz:.12,eL:.9,aRx:1.02,aRy:-.1,aRz:.05,eR:.12,wR:1.25,fR:.12,fL:.6,flx:.35,frx:.3,flz:1.15,frz:-1.6,fry:.0,frp:1.0}),
 fallen:pose({lean:.72,drop:2.5,hx:.5,hz:.12,aLx:.9,aLz:.2,eL:.18,aRx:.95,aRz:.3,eR:.3,fL:1.2,fR:.8,flx:.4,frx:.4,flz:-.9,frz:-1.5,flp:1,frp:1}),
 cheer:pose({lean:-.14,drop:.1,hx:-.25,aLx:2.75,aLz:.42,eL:.35,aRx:2.75,aRz:.42,eR:.35,fL:1.6,fR:1.6,flz:.1,frz:-.1,flx:.4,frx:.4}),
 roar:pose({lean:-.2,drop:.45,hx:-.35,aLx:.3,aLz:1.05,eL:1.2,aRx:.3,aRz:1.05,eR:1.2,fL:1.6,fR:1.6,flz:.3,frz:-.5,flx:.55,frx:.55}),
 heart:pose({lean:.05,drop:.2,hx:.18,hz:.1,aRx:.95,aRy:-.55,eR:1.75,fR:.6,aLx:.1,aLz:.14,eL:.2}),
 claw:pose({lean:-.05,tw:.55,drop:.4,aRx:2.2,aRz:.6,eR:.9,aLx:.5,eL:1.2,fR:.1,flz:.7,frz:-.5}),
 clawS:pose({lean:.5,tw:-.55,drop:.6,fwd:.4,aRx:1.0,aRy:-.4,eR:.2,aLx:.3,eL:1.2,fR:.5,flz:.9,frz:-1}),
 down:pose({lean:-.35,drop:3.2,hx:.3,aLx:-.5,aLz:1.1,eL:.3,aRx:-.5,aRz:1.2,eR:.4,flz:2.4,frz:2.0,flp:-.6,frp:-.6}),
};
function newRig(scale,wide=1){return{S:scale,wide,p:pose({}),b:new Float32Array(28*16),wk:0,ph:0,mvx:0,mvz:0,kick:0}}
const blendPose=(p,q,k)=>{for(const i in q)p[i]+=(q[i]-p[i])*k};
function ik(H,A,L1,L2,f){let d=sub(A,H),D=len(d);const M=L1+L2-.02;if(D>M){d=mul(d,M/D);D=M}const n=mul(d,1/(D||1));let p=norm(sub(f,mul(n,dot(f,n))));const c=clamp((L1*L1+D*D-L2*L2)/(2*L1*D),-1,1),s=Math.sqrt(1-c*c);const K=add(H,add(mul(n,L1*c),mul(p,L1*s)));return[K,add(H,d)]}
const boneM=(a,b,f)=>{const y=norm(sub(a,b)),x=norm(cross(y,f)),z=cross(x,y);return basis(x,y,z,a)};
// world position, yaw; r.wk = walk weight, r.ph = phase, r.mvx/mvz = local move direction
function solve(r,x,y,z,yaw,tilt=0){const p=r.p,W=r.wk,ph=r.ph*TAU,s1=Math.sin(ph),bob=Math.abs(Math.cos(ph))*.26*W;
 const root=mch(T(x,y,z),RY(yaw),RX(tilt),Sc(r.S));const hipY=4.85-p.drop-W*.32+bob*.7+(r.breath||0)*.03;
 const pel=mch(T(p.fwd*1.1,0,0).map((v,i)=>i===12?s1*.12*W:i===13?hipY:i===14?p.fwd*1.1:v),RY(p.tw*.25+s1*.16*W),RX(p.lean*.35),RZ(-s1*.05*W));
 const tor=mch(pel,T(...SK.torso),RY(p.tw*.75-s1*.24*W),RX(p.lean*.65+.05*W),RZ(p.side+s1*.03*W),Sc(1,1+(r.breath||0)*.010,1+(r.breath||0)*.03));
 const head=mch(tor,T(...SK.neck),RY(p.hy-p.tw*.5+s1*.1*W),RX(p.hx-p.lean*.3),RZ(p.hz),Sc(r.head||.9));
 const L=r.loc||(r.loc=[]);L[0]=pel;L[1]=tor;L[2]=head;
 const arm=(s,i,ax,ay,az,e,w,fi,fb)=>{const sw=s*s1*W;const u=mch(tor,T(s*SK.sh[0]*r.wide,SK.sh[1],SK.sh[2]),RY(ay*s),RZ(az*s),RX(-(ax+sw*.55)));const f=mch(u,T(0,-SK.ua,0),RX(-(e+Math.max(0,sw)*.35)));const h=mch(f,T(0,-SK.fa,0),RX(-w));L[i]=u;L[i+1]=f;L[i+2]=h;
  L[fb]=mch(h,T(0,-.72,.04),RX(-fi*.95));L[fb+1]=mch(L[fb],T(0,-.36,0),RX(-fi*1.1));L[fb+2]=mch(h,T(-s*.40,-.2,.08),RZ(-s*(.6-fi*.32)),RX(-fi*.45),RY(-s*.5))};
 arm(1,3,p.aLx,p.aLy,p.aLz,p.eL,p.wL,p.fL,16);arm(-1,6,p.aRx,p.aRy,p.aRz,p.eR,p.wR,p.fR,19);
 const foot=(s,i,fx,fy,fz,fp)=>{let q=(r.ph+(s>0?0:.5))%1,st,li=0,pi=0;if(q<.56)st=1-2*q/.56;else{const k=(q-.56)/.44;st=-1+2*ss(0,1,k);li=Math.sin(k*PI);pi=(k<.5?.55*Math.sin(k*2*PI):-.3*Math.sin((k-.5)*2*PI))}
  const A=[s*(SK.hip[0]*r.wide+fx*(1-W*.6))+r.mvx*st*1.55*W,SK.ank+fy+li*1.0*W,fz*(1-W)+r.mvz*st*1.75*W];const f=norm([s*.18,0,1]);
  const H=tp(pel,[s*SK.hip[0]*r.wide,SK.hip[1],0]);const[K,An]=ik(H,A,SK.th,SK.sn,f);L[i]=boneM(H,K,f);L[i+1]=boneM(K,An,f);L[i+2]=mch(T(...An),RY(s*.16),RX(pi*W+fp))};
 foot(1,9,p.flx,p.fly,p.flz,p.flp);foot(-1,12,p.frx,p.fry,p.frz,p.frp);
 const E=r.emo||{angry:0,happy:0,sad:0};const sw=r.sway||[0,0];
 L[15]=mch(head,T(.35,2.0,-.1),RZ(sw[0]),RX(sw[1]),T(-.35,-2.0,.1));L[22]=mch(head,T(0,.6,.4),RZ(sw[0]*.5),RX(sw[1]*.5),T(0,-.6,-.4));
 for(const[s,i]of[[1,23],[-1,24]])L[i]=mch(head,T(s*.30,1.33+E.happy*.05+E.sad*.03-E.angry*.045,.70),RY(s*.42),RZ(s*(E.angry*.5-E.sad*.5)-s*.04));
 for(let i=0;i<25;i++)r.b.set(mm(root,L[i]),i*16);r.root=root;return r}
const jp=(r,i,p=[0,0,0])=>{const m=r.b.subarray(i*16,i*16+16);return tp(m,p)};
function solveKid(k,t){const b=k.b,run=k.run||0,p=t*11;const R=mch(T(k.x,k.y||0,k.z),RY(k.yaw),Sc(k.s||1));const B0=mch(R,T(0,run*Math.abs(Math.sin(p))*.09,0),RX(run*.18));b.set(B0,0);b.set(mch(B0,T(0,1.42,0),RX(-(k.up||0)),RY(k.hy||0),RZ(Math.sin(t*1.3)*.04)),16);
 const sw=Math.sin(p)*run;b.set(mch(B0,T(.27,1.27,0),RZ(.25+(k.armOut||0)),RX(-(k.armL||0)-sw*.7)),32);b.set(mch(B0,T(-.27,1.27,0),RZ(-.25),RX(-(k.armR||0)+sw*.5)),48);b.set(mch(R,T(.15,.5,0),RX(sw*.8)),64);b.set(mch(R,T(-.15,.5,0),RX(-sw*.8)),80)}
