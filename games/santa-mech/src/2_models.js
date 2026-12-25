// ===== MESH BUILDER =====
// vertex = pos3 nor3 uv2 | col[rgba] | mat[metal,rough,extra,kind] | bone[b,b2,weight]
class B{constructor(){this.v=[];this.m=I4();this.c=[1,1,1,1];this.t=[0,.6,0,0];this.b=[0,0,0]}
 mat(c,t){this.c=c.length<4?[...c,1]:c;this.t=t;return this}
 bone(b){this.b=[b,0,0];return this}
 at(m,f){const o=this.m;this.m=mm(o,m);f();this.m=o;return this}
 raw(p,n,u,w){let c=this.c,b=this.b;if(w)b=w;this.v.push(p[0],p[1],p[2],n[0],n[1],n[2],u[0],u[1],c,this.t,b)}
 face(pts,O){ // flat convex polygon, oriented away from O (local). uv = distance to edge, face inradius
  const p=pts.map(q=>tp(this.m,q)),o=tp(this.m,O),n=p.length;let c=[0,0,0];p.forEach(q=>c=add(c,q));c=mul(c,1/n);
  let N=[0,0,0];for(let i=0;i<n;i++)N=add(N,cross(sub(p[i],c),sub(p[(i+1)%n],c)));if(len(N)<1e-7)return;N=norm(N);if(dot(N,sub(c,o))<0){p.reverse();N=mul(N,-1)}
  const hs=p.map((a,i)=>{const b=p[(i+1)%n],e=sub(b,a);return len(cross(e,sub(c,a)))/(len(e)||1)}),r=Math.min(...hs);
  for(let i=0;i<n;i++){const a=p[i],b=p[(i+1)%n];let k=norm(cross(sub(a,c),sub(b,c)));if(dot(k,N)<.2)k=N;k=norm(add(N,mul(k,1.2)));this.raw(c,k,[hs[i],r]);this.raw(a,k,[0,r]);this.raw(b,k,[0,r])}}
 box(w,h,d,c=.08,wp){w/=2;h/=2;d/=2;c=Math.min(c,w*.9,h*.9,d*.9);const f=wp||(p=>p),S=[-1,1],O=f([0,0,0]);
  const X=(x,y,z)=>f([x*w,y*(h-c),z*(d-c)]),Y=(x,y,z)=>f([x*(w-c),y*h,z*(d-c)]),Z=(x,y,z)=>f([x*(w-c),y*(h-c),z*d]);
  for(const s of S){this.face([X(s,-1,-1),X(s,1,-1),X(s,1,1),X(s,-1,1)],O);this.face([Y(-1,s,-1),Y(1,s,-1),Y(1,s,1),Y(-1,s,1)],O);this.face([Z(-1,-1,s),Z(1,-1,s),Z(1,1,s),Z(-1,1,s)],O)}
  for(const a of S)for(const b of S){this.face([X(a,b,-1),X(a,b,1),Y(a,b,1),Y(a,b,-1)],O);this.face([X(a,-1,b),X(a,1,b),Z(a,1,b),Z(a,-1,b)],O);this.face([Y(-1,a,b),Y(1,a,b),Z(1,a,b),Z(-1,a,b)],O);for(const e of S)this.face([X(a,b,e),Y(a,b,e),Z(a,b,e)],O)}return this}
 loft(R,k=.32,cap=true){ // rings [y,rx,rz,ox,oz] chamfered-rectangle cross-sections, flat facets
  const ring=([y,a,b,ox=0,oz=0])=>[[a,b*(1-k)],[a*(1-k),b],[-a*(1-k),b],[-a,b*(1-k)],[-a,-b*(1-k)],[-a*(1-k),-b],[a*(1-k),-b],[a,-b*(1-k)]].map(q=>[q[0]+ox,y,q[1]+oz]);
  const L=R.map(ring);for(let i=0;i<L.length-1;i++){const O=[((R[i][3]||0)+(R[i+1][3]||0))/2,(R[i][0]+R[i+1][0])/2,((R[i][4]||0)+(R[i+1][4]||0))/2];for(let j=0;j<8;j++)this.face([L[i][j],L[i][(j+1)%8],L[i+1][(j+1)%8],L[i+1][j]],O)}
  if(cap){const e=R.length-1,mid=[0,(R[0][0]+R[e][0])/2,0];this.face(L[0],mid);this.face(L[e],mid)}return this}
 plate(P,t=.12,bv=.06){ // bevelled armour plate from a 2D outline, facing +z
  let cx=0,cy=0;P.forEach(p=>{cx+=p[0];cy+=p[1]});cx/=P.length;cy/=P.length;const O=[cx,cy,-.5];const I=P.map(p=>{const dx=cx-p[0],dy=cy-p[1],l=Math.hypot(dx,dy);return[p[0]+dx/l*bv*1.3,p[1]+dy/l*bv*1.3]});
  this.face(I.map(p=>[p[0],p[1],t]),O);for(let i=0;i<P.length;i++){const j=(i+1)%P.length;this.face([[...P[i],t-bv],[...P[j],t-bv],[...I[j],t],[...I[i],t]],O);this.face([[...P[i],-.05],[...P[j],-.05],[...P[j],t-bv],[...P[i],t-bv]],[cx,cy,t/2])}return this}
 surf(nu,nv,fp,fu,w){ // smooth parametric surface
  const G=[];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const u=i/nu,v=j/nv,e=.002,p=fp(u,v);const n=cross(sub(fp(u+e,v),fp(u-e,v)),sub(fp(u,Math.min(v+e,1)),fp(u,Math.max(v-e,0))));G.push([p,n,fu?fu(u,v,p):[9,0],w&&w(u,v,p)])}
  const M=this.m,W=nu+1;const flip=M[0]*(M[5]*M[10]-M[6]*M[9])-M[4]*(M[1]*M[10]-M[2]*M[9])+M[8]*(M[1]*M[6]-M[2]*M[5])<0;
  const q=G.map(g=>[tp(M,g[0]),norm(mul(td(M,len(g[1])>1e-12?norm(g[1]):[0,1,0]),1)),g[2],g[3]]);
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*W+i,k=[a,a+1,a+W+1,a,a+W+1,a+W];for(let t=0;t<6;t+=3){let T3=[q[k[t]],q[k[t+1]],q[k[t+2]]];const n=cross(sub(T3[1][0],T3[0][0]),sub(T3[2][0],T3[0][0]));if(len(n)<1e-9)continue;if(dot(n,add(add(T3[0][1],T3[1][1]),T3[2][1]))<0)T3.reverse();T3.forEach(x=>this.raw(x[0],x[1],x[2],x[3]))}}return this}
 ell(rx,ry,rz,nu=20,nv=12,fu){return this.surf(nu,nv,(u,v)=>{const a=-u*TAU,b=(v-.5)*PI*.998;return[rx*Math.cos(b)*Math.cos(a),ry*Math.sin(b),rz*Math.cos(b)*Math.sin(a)]},fu)}
 torus(R,r,nu=32,nv=10,fu,sq=1){return this.surf(nu,nv,(u,v)=>{const a=-u*TAU,b=v*TAU;const q=R+r*Math.cos(b);return[q*Math.cos(a),r*sq*Math.sin(b),q*Math.sin(a)]},fu)}
 cyl(r1,r2,h,n=14,cap=true){const p=(r,y,i)=>[r*Math.cos(i/n*TAU),y,r*Math.sin(i/n*TAU)];for(let i=0;i<n;i++){const N=k=>[Math.cos(k/n*TAU),(r1-r2)/h,Math.sin(k/n*TAU)];const Q4=[[p(r1,0,i),N(i)],[p(r2,h,i),N(i)],[p(r2,h,i+1),N(i+1)],[p(r1,0,i+1),N(i+1)]];let tr=[0,1,2,0,2,3];const W=Q4.map(q=>[tp(this.m,q[0]),norm(td(this.m,q[1]))]);const g=cross(sub(W[1][0],W[0][0]),sub(W[2][0],W[0][0]));if(dot(g,W[0][1])<0)tr=[0,2,1,0,3,2];const eh=k=>(k===0||k===3)?0:0;tr.forEach(k=>this.raw(W[k][0],W[k][1],[.5,.05]))}
  if(cap){const b=.12*Math.min(r1,r2);this.face(Array.from({length:n},(_,i)=>p(r2,h,i)),[0,0,0]);this.face(Array.from({length:n},(_,i)=>p(r1,0,i)),[0,h,0])}return this}
 quad(w,h){const p=[[-w,-h],[w,-h],[w,h],[-w,-h],[w,h],[-w,h]];const n=norm(td(this.m,[0,0,1]));let a=p.map(q=>[tp(this.m,[q[0],q[1],0]),[q[0]/w,q[1]/h]]);if(dot(cross(sub(a[1][0],a[0][0]),sub(a[2][0],a[0][0])),n)<0)a=[a[0],a[2],a[1],a[3],a[5],a[4]];a.forEach(q=>this.raw(q[0],n,q[1]));return this}
 lock(P0,P1,P2,r0,rm,seed,sway,nb=0){ // tapered curved strand clump
  const N=9,K=5;const bz=t=>add(add(mul(P0,(1-t)*(1-t)),mul(P1,2*t*(1-t))),mul(P2,t*t));let X=norm(cross(norm(sub(P2,P0)),[.13,.1,1]));
  return this.surf(K,N,(u,v)=>{const p=bz(v),d=norm(sub(bz(Math.min(v+.02,1.02)),bz(v-.02)));const x=norm(cross(d,cross(X,d))),z=cross(d,x),a=-u*TAU,r=(v<.35?lerp(r0,rm,v/.35):rm*Math.pow(Math.max(1-(v-.35)/.65,0),.75))+.004;return add(p,add(mul(x,Math.cos(a)*r*1.35),mul(z,Math.sin(a)*r*.8)))},(u,v)=>[u*.5+seed,v],sway?(u,v)=>[this.b[0],nb,v*v*sway]:null)}
}
const RED=[.80,.10,.10],REDM=[.72,.27,.06,0],SIL=[.86,.85,.84],SILM=[.92,.33,0,0],GOLD=[1,.80,.46],GOLDM=[1,.24,0,0],DK=[.30,.31,.34],DKM=[.85,.45,0,0],GLOW=[1,1,1],GLM=[0,.3,.6,12],WHITE=[.78,.78,.81],SKIN=[.88,.62,.52];
const m_=(x,y,z,rx=0,ry=0,rz=0)=>mch(T(x,y,z),RY(ry),RX(rx),RZ(rz));
// skeleton measurements in model units (Santa is 10 units tall)
const SK={hip:[.78,-.3,0],torso:[0,.4,0],sh:[1.95,1.95,-.05],ua:1.65,fa:1.75,th:2.1,sn:2.0,ank:.55,neck:[0,2.36,.2]};
function finger(b,s,bp,bd,x,len1){ // pivots handled per-bone: prox bone origin at knuckle row
 b.bone(bp).mat(DK,DKM).at(T(x,0,0),()=>{b.at(T(0,-.17,0),()=>b.box(.15,.36,.17,.03));b.mat(SIL,SILM).at(T(0,-.17,.05),()=>b.box(.19,.27,.16,.05))});
 b.bone(bd).mat(DK,DKM).at(T(x,0,0),()=>{b.at(T(0,-.15*len1,0),()=>b.box(.13,.34*len1,.15,.03));b.mat(SIL,SILM).at(T(0,-.17*len1,.04),()=>b.box(.17,.30*len1,.15,.06))})}
function hand(b,s,h,fp,fd,tm,col=SIL,colm=SILM){b.bone(h).mat(DK,DKM).at(T(0,-.12,0),()=>b.cyl(.27,.27,.2,12));b.at(T(0,-.42,0),()=>b.box(.72,.62,.34,.1));b.mat(col,colm).at(T(0,-.4,.13),()=>b.box(.78,.5,.22,.1));b.mat(col,colm).at(T(s*-.02,-.4,-.16),()=>b.box(.62,.46,.12,.05));
 [-.29,-.1,.1,.29].forEach((x,i)=>finger(b,s,fp,fd,x,[.9,1.05,1.05,.9][i]));
 b.bone(tm).mat(DK,DKM).at(T(0,-.16,0),()=>b.box(.17,.34,.17,.04));b.mat(col,colm).at(T(0,-.36,0),()=>b.box(.21,.36,.2,.07))}
function buildSanta(){const b=new B(),f=new B(),R=rng(11);
 const both=fn=>{fn(1);fn(-1)};
 // --- pelvis
 b.bone(0).mat(DK,DKM).box(1.35,.75,.85,.16);b.at(T(0,.35,0),()=>b.cyl(.52,.5,.35,14));
 b.mat(SIL,SILM).at(T(0,-.28,.42),()=>b.loft([[-.62,.16,.12],[-.4,.34,.2],[.3,.42,.22],[.48,.3,.12]]));
 b.mat(GOLD,GOLDM).at(m_(0,.3,.55),()=>b.plate([[-.42,-.2],[.42,-.2],[.52,.12],[.36,.26],[-.36,.26],[-.52,.12]],.18,.05));b.mat(GLOW,GLM).at(T(0,.34,.74),()=>b.box(.3,.12,.06,.02));
 b.mat(SIL,SILM).at(T(0,-.12,-.42),()=>b.loft([[-.5,.3,.14],[.3,.5,.2],[.42,.4,.12]]));
 both(s=>{b.mat(RED,REDM).at(m_(s*.92,-.18,.12,0,s*.35,s*.22),()=>b.loft([[-.75,.14,.36],[-.3,.24,.52],[.32,.2,.5],[.5,.1,.34]]));b.mat(SIL,SILM).at(m_(s*.55,.02,.46,-.1,s*.3,0),()=>b.box(.36,.5,.2,.07));b.mat(GOLD,GOLDM).at(m_(s*1.12,.12,.22,0,0,s*(-PI/2)),()=>b.cyl(.17,.13,.14,12))});
 // --- torso: abdomen
 b.bone(1).mat(DK,DKM).loft([[-.15,.55,.42],[.35,.62,.46],[.9,.85,.55]]);
 for(let i=0;i<3;i++)b.mat(i%2?SIL:RED,i%2?SILM:REDM).at(m_(0,-.02+i*.3,.46+i*.045,-.12),()=>b.box(.62+i*.13,.25,.2,.06));
 both(s=>{for(let i=0;i<3;i++)b.mat(SIL,SILM).at(m_(s*(.56+i*.09),.02+i*.29,.24,0,s*.75,0),()=>b.box(.34,.2,.2,.05));b.mat(DK,DKM).at(m_(s*.5,.35,-.36),()=>b.cyl(.09,.09,.9,8))});
 // chest block
 b.mat(DK,DKM).loft([[.8,.95,.6],[1.3,1.42,.82],[2.0,1.5,.86],[2.35,1.0,.6],[2.5,.5,.4]]);
 both(s=>{b.mat(RED,REDM).at(T(s*.92,0,0),()=>b.loft([[.72,.3,.42,0,.22],[1.0,.5,.6,0,.26],[1.75,.62,.68,s*.03,.24],[2.15,.56,.6,0,.16],[2.45,.32,.38,-s*.12,.05]],.34));
  b.mat(SIL,SILM).at(m_(s*.92,1.62,.86,-.1,s*.2),()=>b.plate([[-.34*s,-.5],[.3*s,-.36],[.42*s,.22],[.2*s,.44],[-.4*s,.44]],.18,.07));
  b.mat(RED,REDM).at(m_(s*1.0,.98,.8,.2,s*.3),()=>b.plate([[-.42*s,-.28],[.3*s,-.2],[.4*s,.12],[-.36*s,.2]],.14,.05));
  b.mat(DK,DKM).at(m_(s*.86,.62,.62,PI/2,s*.35),()=>b.cyl(.27,.27,.2,18));b.mat(GOLD,GOLDM).at(m_(s*.86,.62,.70,PI/2,s*.35),()=>{b.torus(.24,.05,24,6)});b.mat(GLOW,GLM).at(m_(s*.86,.62,.78,PI/2,s*.35),()=>b.cyl(.1,.08,.09,12));
  b.mat(GOLD,GOLDM).at(m_(s*.62,1.5,.98,-.1,s*.1,s*.24),()=>b.box(.12,1.05,.2,.04));b.mat(RED,REDM).at(m_(s*.72,2.42,.1,.1,0,-s*.42),()=>b.box(.95,.34,1.05,.12));
  b.mat(GOLD,GOLDM).at(m_(s*.72,2.38,.62,.3,0,-s*.42),()=>b.box(.85,.1,.12,.03))});
 b.mat(GOLD,GOLDM).at(m_(0,1.5,.98,-.1),()=>b.plate([[0,-.86],[.44,-.52],[.76,.42],[.56,.62],[-.56,.62],[-.76,.42],[-.44,-.52]],.16,.06));
 b.mat(RED,REDM).at(m_(0,1.5,1.09,-.1),()=>b.plate([[0,-.72],[.35,-.43],[.64,.38],[.48,.52],[-.48,.52],[-.64,.38],[-.35,-.43]],.15,.07));
 b.mat([.8,.9,1],[0,.3,1,6]).at(m_(0,1.52,1.262,-.1),()=>b.quad(.42,.42));
 b.mat(SIL,SILM).at(m_(0,.78,.86,.25),()=>b.plate([[-.3,-.24],[.3,-.24],[.46,.16],[-.46,.16]],.13,.05));
 // back: power sack / thrusters
 b.mat(RED,REDM).at(T(0,1.55,-.98),()=>b.loft([[-.85,.5,.24],[-.5,.82,.42],[.45,.86,.46],[.8,.55,.3]]));b.mat(SIL,SILM).at(T(0,1.5,-1.36),()=>b.loft([[-.8,.16,.12],[-.4,.24,.16],[.5,.24,.16],[.75,.12,.1]]));
 b.mat([.8,.9,1],[0,.3,1,6]).at(m_(0,1.75,-1.55,0,PI),()=>b.quad(.3,.3));
 both(s=>{b.mat(DK,DKM).at(m_(s*.62,.62,-1.18,.28),()=>b.cyl(.36,.25,.62,16));b.mat(GOLD,GOLDM).at(m_(s*.62,.62,-1.18,.28),()=>b.torus(.35,.06,22,6));b.mat(GLOW,GLM).at(m_(s*.62,.60,-1.18,.28),()=>b.cyl(.26,.26,.03,16));
  b.mat(GOLD,GOLDM).at(m_(s*.7,2.12,-1.3,-.3),()=>b.box(.34,.34,.24,.07));b.mat(SIL,SILM).at(m_(s*.66,1.5,-1.4),()=>b.box(.3,.75,.14,.05))});
 b.mat(DK,DKM).at(T(0,2.35,.05),()=>b.cyl(.42,.36,.4,14));
 // --- arms
 for(const[s,ua,fa,ha,fp,fd,tm]of[[1,3,4,5,16,17,18],[-1,6,7,8,19,20,21]]){
  b.bone(ua).mat(DK,DKM).ell(.46,.46,.46,18,12);b.at(T(0,-1.0,0),()=>b.cyl(.3,.34,.9,12));
  b.at(T(s*.22,.18,0),()=>{ // shoulder pauldron: gift-box armour with gold ribbon frame
   b.mat(RED,REDM).loft([[-.72,.5,.62,s*.06],[-.45,.72,.82,s*.06],[.42,.78,.86],[.62,.6,.7]],.22);
   b.mat(SIL,SILM).at(T(s*.1,-.62,0),()=>b.loft([[-.22,.5,.66],[.0,.76,.86],[.14,.76,.86]],.22));
   b.mat(GOLD,GOLDM).at(T(0,.02,0),()=>{b.at(T(0,.0,.84),()=>b.box(.26,1.15,.14,.04));b.at(T(0,0,-.84),()=>b.box(.26,1.15,.14,.04));b.at(T(0,.62,0),()=>b.box(.26,.14,1.6,.04));b.at(T(s*.79,0,0),()=>b.box(.12,1.05,.26,.04));b.at(T(0,.62,0),()=>b.box(1.3,.12,.24,.04))});
   b.mat(GOLD,GOLDM).at(T(0,.76,0),()=>b.box(.4,.18,.4,.07));both(k=>{b.mat(GOLD,GOLDM).at(m_(0,.8,k*.34,k*.4),()=>b.box(.3,.2,.5,.08));b.mat(SIL,SILM).at(T(s*.52,.55,k*.58),()=>b.box(.4,.22,.36,.07));b.mat(GLOW,[0,.3,.35,12]).at(T(s*.72,-.1,k*.5),()=>b.box(.12,.2,.2,.04))})});
  b.mat(SIL,SILM).at(T(s*.05,-.98,.02),()=>b.loft([[-.42,.3,.32],[-.15,.42,.44],[.3,.4,.42],[.42,.28,.3]]));
  b.bone(fa).mat(DK,DKM).at(m_(-.4,0,0,0,0,-PI/2),()=>b.cyl(.36,.36,.8,18));both(k=>{b.mat(GOLD,GOLDM).at(m_(k*.42,0,0,0,0,-PI/2),()=>b.torus(.25,.07,20,6));b.mat(SIL,SILM).at(m_(k*.42-(k<0?.06:0),0,0,0,0,-PI/2),()=>b.cyl(.15,.15,.08,10))});
  b.mat(DK,DKM).at(T(0,-1.55,0),()=>b.cyl(.34,.36,1.4,14));
  b.mat(RED,REDM).loft([[-1.42,.56,.58],[-1.1,.74,.76],[-.62,.78,.80],[-.3,.6,.64],[-.16,.44,.46]],.36);
  b.mat(SIL,SILM).loft([[-1.55,.44,.46],[-1.47,.62,.64],[-1.38,.62,.64]],.36);both(k=>b.mat(GOLD,GOLDM).at(m_(0,-.86,k*.80,k*.04),()=>b.box(.2,.72,.09,.03)));
  b.mat(SIL,SILM).at(m_(-s*.62,-.75,0),()=>b.box(.34,.62,.5,.1));
  b.mat([1,.9,.85],[0,.3,1,6]).at(m_(s*.805,-.86,0,0,s*PI/2),()=>b.quad(.32,.32));
  f.bone(fa).mat([...WHITE,.19],[0,.9,0,11]).at(T(0,-1.62,0),()=>{f.torus(.44,.17,40,12,(u,v)=>[u*105,v*36],.85)});
  hand(b,s,ha,fp,fd,tm)}
 // --- legs
 for(const[s,th,sh,ft]of[[1,9,10,11],[-1,12,13,14]]){
  b.bone(th).mat(DK,DKM).ell(.42,.42,.42,16,10);b.at(T(0,-1.95,0),()=>b.cyl(.28,.36,1.9,12));
  b.mat(SIL,SILM).loft([[-1.75,.34,.38,0,.02],[-1.45,.46,.5,0,.03],[-.65,.52,.56,0,.02],[-.2,.36,.42]],.34);
  b.mat(RED,REDM).at(m_(s*.42,-.75,.02,0,0,s*.05),()=>b.loft([[-.75,.12,.3],[-.4,.2,.46],[.35,.22,.48],[.6,.1,.3]]));b.mat(GOLD,GOLDM).at(T(s*.63,-.75,0),()=>b.box(.07,.7,.2,.03));
  b.mat(DK,DKM).at(T(0,-1.35,.5),()=>b.box(.4,.3,.14,.05));
  b.bone(sh).mat(DK,DKM).at(m_(-.4,0,0,0,0,-PI/2),()=>b.cyl(.34,.34,.8,18));both(k=>{b.mat(GOLD,GOLDM).at(m_(k*.43,0,0,0,0,-PI/2),()=>b.torus(.22,.06,20,6));b.mat(SIL,SILM).at(m_(k*.43-(k<0?.05:0),0,0,0,0,-PI/2),()=>b.cyl(.13,.13,.07,10))});
  b.mat(RED,REDM).at(T(0,.08,.36),()=>b.loft([[-.42,.3,.12],[-.15,.42,.24],[.25,.38,.22],[.45,.22,.08]]));
  b.mat(DK,DKM).at(T(0,-1.9,-.04),()=>b.cyl(.3,.34,1.8,12));
  b.mat(SIL,SILM).loft([[-1.86,.44,.5,0,.03],[-1.55,.6,.66,0,.04],[-.7,.6,.64,0,.0],[-.38,.42,.46]],.34);
  b.mat(RED,REDM).at(m_(0,-1.08,.58,.05),()=>b.loft([[-.78,.3,.1],[-.6,.46,.2],[.3,.48,.22],[.62,.26,.1]]));b.mat(GOLD,GOLDM).at(m_(0,-.55,.72,.05),()=>b.box(.5,.1,.16,.03));
  b.mat(RED,REDM).at(T(s*.56,-1.1,0),()=>b.loft([[-.6,.08,.3],[-.35,.15,.46],[.3,.14,.42],[.5,.06,.24]]));b.mat(GLOW,[0,.3,.4,12]).at(T(s*.7,-1.05,.0),()=>b.box(.05,.5,.1,.02));
  b.mat(SIL,SILM).at(m_(0,-1.0,-.62),()=>b.box(.4,.9,.16,.06));
  b.bone(ft).mat(DK,DKM).ell(.34,.3,.36,14,8);
  b.mat(RED,REDM).at(T(0,-.12,.2),()=>b.loft([[-.3,.56,.86,0,.08],[-.1,.56,.84,0,.05],[.16,.42,.5,0,-.08],[.34,.36,.36,0,-.18]],.3));
  b.mat(DK,DKM).at(T(0,-.46,.24),()=>b.box(1.16,.18,1.9,.05));b.mat(SIL,SILM).at(m_(0,-.22,1.02,.25),()=>b.box(.92,.34,.42,.1));b.mat(SIL,SILM).at(T(0,-.2,-.62),()=>b.box(.8,.42,.3,.1));b.mat(GOLD,GOLDM).at(T(0,.08,.62),()=>b.box(.5,.1,.3,.04))}
 // --- head (face centre ~ y .85)
 b.bone(2).mat(SKIN,[0,.5,0,9]).at(T(0,.86,.02),()=>b.ell(.56,.66,.56,26,18));
 b.at(T(0,.80,.62),()=>b.ell(.135,.13,.16,16,10));both(s=>b.at(T(s*.29,.76,.42),()=>b.ell(.18,.15,.16,14,10)));
 b.mat(DK,DKM).at(T(0,.4,-.05),()=>b.cyl(.44,.5,.4,14));both(s=>{b.mat(DK,DKM).at(m_(s*.5,.92,-.02,0,0,-s*PI/2),()=>b.cyl(.27,.23,.2,16));b.mat(GOLD,GOLDM).at(m_(s*.7,.92,-.02,0,0,-s*PI/2),()=>b.torus(.18,.045,20,6));b.mat(GLOW,GLM).at(m_(s*.69,.92,-.02,0,0,-s*PI/2),()=>b.cyl(.09,.08,.04,10))});
 // visor glass (curved) with expressive eyes, gold frame
 b.mat([.1,.12,.18],[.2,.06,0,3]);b.surf(28,8,(u,v)=>{const a=(u-.5)*2.05,k=.655-.05*(v-.5)*(v-.5)*4;return[Math.sin(a)*k*.98,1.02+(v-.5)*.36-Math.cos(a*2)*.0,Math.cos(a)*k+.02]},(u,v)=>[(u-.5)*2,(v-.5)*.62]);
 b.mat(GOLD,GOLDM);both(k=>b.surf(26,6,(u,v)=>{const a=(u-.5)*2.12,q=v*TAU,r=.04;const dip=k<0?-.05*Math.exp(-a*a*14)*-1:0;return[Math.sin(a)*(.665+r*Math.cos(q)),1.02+k*.2+dip+r*Math.sin(q)*k,Math.cos(a)*(.665+r*Math.cos(q))+.02]}));
 both(s=>b.at(m_(s*.6,1.02,.32,0,s*1.05),()=>b.box(.1,.46,.1,.03)));b.at(T(0,.96,.70),()=>b.box(.1,.26,.07,.03));
 // hat: velvet, leaning and drooping to the left
 const HC=t=>[lerp(0,1,t)*0+ss(.25,1,t)*1.15,1.52+Math.sin(Math.min(t*1.25,1.35)*PI*.62)*1.0-ss(.62,1,t)*.75,-.06-.12*t],HR=t=>lerp(.66,.13,Math.pow(t,.8));
 b.mat([.74,.05,.07],[0,.9,0,5]).surf(30,26,(u,v)=>{const c=HC(v),d=norm(sub(HC(v+.02),HC(v-.02))),x=norm(cross(d,[0,0,1])),z=cross(x,d),a=u*TAU;let r=HR(v);r*=1+.05*Math.sin(a*3+v*14)*ss(.1,.5,v)+.035*Math.sin(v*34+a)*ss(.2,.6,v);return add(c,add(mul(x,Math.cos(a)*r),mul(z,Math.sin(a)*r)))},(u,v)=>[u,v],(u,v)=>[2,15,ss(.3,1,v)]);
 f.bone(2).mat([...WHITE,.17],[0,.9,0,11]).at(m_(0,1.56,-.04,-.10),()=>f.torus(.60,.17,52,12,(u,v)=>[u*150,v*38],.95));
 f.b=[2,15,1];const ht=HC(1);f.at(T(ht[0],ht[1]-.16,ht[2]),()=>f.ell(.2,.2,.2,22,14,(u,v)=>[u*48,v*24]));f.bone(2);
 // brows
 for(const[s,bn]of[[1,23],[-1,24]])f.bone(bn).mat([...WHITE,.10],[0,.9,0,11]).ell(.21,.055,.075,16,8,(u,v)=>[u*22,v*12]);
 // beard: overlapping strand locks, moustache
 const HM=[0,.55,0,4],hc=()=>{const k=.70+.12*R();return[k,k,k*1.01,1]};b.bone(2);
 for(let r=0;r<6;r++){const n=[30,28,26,22,18,12][r];for(let i=0;i<n;i++){const u=(i+.5+(R()-.5)*.6)/n*2-1,a=u*1.62,rr=.60-r*.055,y0=.78-r*.085-(1-u*u)*.24+Math.abs(u)*.12,L=(.72+Math.pow(1-u*u,1.5)*1.45)*(1-r*.02)*(.8+.4*R());const p0=[Math.sin(a)*rr*.98,y0,Math.cos(a)*rr*.98+.02],o=.30+.10*r*.4;const p1=[p0[0]*(1.25)+(R()-.5)*.1,y0-L*.42,p0[2]*1.1+o*Math.cos(a)],p2=[p0[0]*.5+(R()-.5)*.24,y0-L,p0[2]*.75+.26*Math.cos(a)+(R()-.5)*.1];b.mat(hc(),HM);b.lock(p0,p1,p2,.05,.105+.03*R(),R()*9,.8,22)}}
 both(s=>{for(let i=0;i<16;i++){const k=i/15,y=.655+.05*Math.sin(k*3)+(R()-.5)*.03;b.mat(hc(),HM);b.lock([s*.02,y+.02-k*.05,.64+.05*(1-k)],[s*(.26+.06*R()),y+.10-k*.12,.80-.03*k],[s*(.56+.2*R()),y-.10-k*.17+(R()-.5)*.1,.52+.08*R()],.05,.075,R()*9)}
  for(let i=0;i<12;i++){const y=1.15-i*.055;b.mat(hc(),HM);b.lock([s*.5,y,-.1+(i%3)*.12],[s*.66,y-.2,-.12+(i%3)*.12],[s*.6,y-.55,-.1+(i%3)*.14],.05,.09,R()*9)}});
 for(let i=0;i<22;i++){const a=PI+(i/21-.5)*2.6;b.mat(hc(),HM);b.lock([Math.sin(a)*.5,1.15,Math.cos(a)*.52],[Math.sin(a)*.72,.85,Math.cos(a)*.72],[Math.sin(a)*.6,.42,Math.cos(a)*.62],.06,.12,R()*9)}
 return{mesh:new Mesh(b),fur:new Mesh(f)}}

// ===== ENEMIES: cold steel "Snuffers" =====
function buildBot(kind){const b=new B();const boss=kind===2,fast=kind===1;const A=boss?[.36,.38,.44]:fast?[.50,.54,.60]:[.42,.45,.50],AM=[.9,.4,0,0],C=[.20,.21,.24],CM=[.85,.5,0,0],BR=[.62,.50,.32],w=fast?.72:boss?1.12:1;const both=f=>{f(1);f(-1)};
 b.bone(0).mat(C,CM).box(1.2*w,.7,.8,.14);b.mat(A,AM).at(T(0,-.2,.38),()=>b.loft([[-.6,.12,.1],[.35,.4*w,.2]]));both(s=>b.at(m_(s*.8*w,-.15,0,0,0,s*.3),()=>b.box(.26,.85,.8,.1)));
 b.bone(1).mat(C,CM).loft([[-.1,.42*w,.38],[.8,.7*w,.5]]);for(let i=0;i<3;i++)b.mat(BR,AM).at(T(0,.05+i*.27,.0),()=>b.torus(.5*w+.06*i,.07,18,6));
 b.mat(A,AM).loft([[.75,.8*w,.6],[1.15,1.35*w,.88,0,.06],[1.9,1.55*w,.92,0,.02],[2.3,1.05*w,.62],[2.45,.6*w,.4]],.36);
 b.mat(C,CM).at(m_(0,1.45,.9,-.08),()=>b.plate([[-.66*w,-.4],[.66*w,-.4],[.86*w,.36],[-.86*w,.36]],.13,.06));for(let i=0;i<4;i++)b.mat(GLOW,[0,.3,.42,12]).at(m_(0,1.22+i*.15,1.05,-.08),()=>b.box((.62+i*.14)*w,.055,.05,.01));
 both(s=>{b.mat(A,AM).at(m_(s*.95*w,2.3,-.15,-.2,0,-s*.35),()=>b.box(.8,.3,1.15,.1));b.mat(BR,AM).at(m_(s*.5*w,1.6,-1.0,.1),()=>b.cyl(.2,.15,1.4,10));b.mat(GLOW,[0,.3,.25,12]).at(m_(s*.5*w,3.0,-.86,.1),()=>b.cyl(.13,.13,.04,10))});
 b.mat(C,CM).at(T(0,1.45,-.95),()=>b.box(1.1*w,1.1,.4,.12));
 // head: snuffer hood
 b.bone(2).mat(C,CM).at(T(0,.1,0),()=>b.cyl(.3,.34,.4,12));b.mat(A,AM).at(T(0,.35,.1),()=>b.loft([[-.12,.4,.42],[.1,.52,.56],[.55,.5,.52],[.95,.28,.3],[1.15,.1,.12]],.34));
 b.mat([.05,.05,.06],[.5,.3,0,0]).at(m_(0,.62,.62,-.05),()=>b.box(.86,.3,.12,.04));both(s=>b.mat(GLOW,[0,.3,1,12]).at(m_(s*.2,.62,.69,0,0,s*.32),()=>b.box(.27,.1,.05,.02)));b.mat(A,AM).at(m_(0,.24,.62,.2),()=>b.box(.5,.26,.2,.06));
 for(let i=-1;i<2;i++)b.mat(C,CM).at(m_(i*.13,.24,.73,.2),()=>b.box(.05,.2,.04,.01));
 if(boss){for(let i=0;i<7;i++){const a=(i-3)*.42;b.mat(BR,GOLDM).at(m_(Math.sin(a)*.5,1.12,Math.cos(a)*.42-.05,.12*Math.cos(a),a),()=>b.loft([[0,.13,.07],[.35,.11,.06],[1.0-Math.abs(i-3)*.14,.012,.012]]))}both(s=>{b.mat(BR,AM).at(m_(s*.52,.85,0,0,0,-s*1.1),()=>b.loft([[0,.16,.16],[.5,.13,.13],[1.0,.02,.02,s*-.25]]))});b.bone(1).mat(GLOW,[0,.3,1,12]).at(m_(0,1.0,1.0,PI/2-.05),()=>b.cyl(.26,.2,.12,16));b.mat(BR,GOLDM).at(m_(0,1.0,1.06,PI/2),()=>b.torus(.31,.07,20,6))}
 for(const[s,ua,fa,ha,fp,fd,tm]of[[1,3,4,5,16,17,18],[-1,6,7,8,19,20,21]]){const g=boss?1.25:fast?.8:1.08;
  b.bone(ua).mat(C,CM).ell(.4,.4,.4,14,10);b.at(T(0,-1.4,0),()=>b.cyl(.24,.28,1.3,10));b.mat(A,AM).at(m_(s*.16,.12,0,0,0,-s*.12),()=>b.loft([[-.55,.42*g,.5*g],[-.2,.62*g,.7*g],[.3,.58*g,.66*g],[.55,.28*g,.36*g]]));
  if(!fast)for(let i=0;i<3;i++)b.mat(BR,AM).at(m_(s*(.22+i*.2),.5-i*.12,0,0,0,-s*(.25+i*.35)),()=>b.loft([[0,.11,.11],[.5*g,.01,.01]]));
  b.mat(A,AM).at(T(0,-1.0,0),()=>b.box(.52*g,.62,.54*g,.1));
  b.bone(fa).mat(C,CM).at(m_(-.32,0,0,0,0,-PI/2),()=>b.cyl(.28,.28,.64,14));b.at(T(0,-1.6,0),()=>b.cyl(.26,.26,1.5,10));b.mat(A,AM).loft([[-1.6,.5*g,.52*g],[-1.2,.62*g,.64*g],[-.4,.44*g,.46*g],[-.2,.3*g,.32*g]],.34);b.mat(GLOW,[0,.3,.4,12]).at(T(s*.6*g,-1.1,0),()=>b.box(.06,.55,.1,.02));
  b.bone(ha).mat(C,CM).at(T(0,-.35,0),()=>b.box(.72*g,.62,.5*g,.1));for(const x of[-.26,0,.26]){b.bone(fp).mat(C,CM).at(T(x*g,-.16,0),()=>b.box(.17,.36,.2,.04));b.bone(fd).mat(BR,GOLDM).at(T(x*g,0,0),()=>b.loft([[-.62*g,.012,.012,0,.14],[-.25,.08,.1,0,.03],[0,.1,.11]]))}b.bone(tm).mat(BR,GOLDM).loft([[-.6,.015,.015,0,.1],[-.2,.09,.1],[0,.1,.1]])}
 for(const[s,th,sh,ft]of[[1,9,10,11],[-1,12,13,14]]){const g=fast?.78:1;b.bone(th).mat(C,CM).ell(.36,.36,.36,12,8);b.at(T(0,-1.95,0),()=>b.cyl(.25,.3,1.9,10));b.mat(A,AM).at(T(0,0,.03),()=>b.loft([[-1.6,.32*g,.36*g],[-1.2,.46*g,.5*g],[-.5,.5*g,.52*g],[-.2,.32*g,.36*g]]));
  b.bone(sh).mat(C,CM).at(m_(-.34,0,0,0,0,-PI/2),()=>b.cyl(.3,.3,.68,14));b.mat(BR,AM).at(T(0,.05,.34),()=>b.loft([[-.3,.24,.1],[.0,.32,.2],[.5,.04,.05]]));b.mat(C,CM).at(T(0,-1.95,-.04),()=>b.cyl(.24,.28,1.9,10));b.mat(A,AM).loft([[-1.85,.52*g,.56*g],[-1.3,.6*g,.64*g],[-.4,.36*g,.4*g]],.34);
  b.bone(ft).mat(C,CM).at(T(0,-.42,.2),()=>b.box(1.05*g,.26,1.65,.06));b.mat(A,AM).at(T(0,-.14,.1),()=>b.loft([[-.2,.46*g,.7],[.3,.3*g,.34,0,-.1]]));both(k=>b.mat(BR,AM).at(m_(k*.28*g,-.4,1.0,PI/2),()=>b.loft([[0,.13,.09],[.42,.02,.02]])))}
 return new Mesh(b)}

// ===== MIRA, the child (units = metres-ish, ~2.3 tall) =====
function buildKid(){const b=new B(),f=new B();const Y=[.98,.72,.16],YM=[0,.85,0,9],both=g=>{g(1);g(-1)};
 b.bone(0).mat(Y,YM).surf(24,14,(u,v)=>{const a=-u*TAU,r=[.50,.47,.40,.33,.26,.16][Math.min(4,Math.floor(v*5))]*(1-(v*5%1))+[.50,.47,.40,.33,.26,.16][Math.min(5,Math.floor(v*5)+1)]*(v*5%1);return[Math.cos(a)*r,.45+v*.95,Math.sin(a)*r*.86]});
 b.mat([.75,.12,.14],YM).at(T(0,1.36,0),()=>b.torus(.21,.095,22,8));b.at(m_(.12,1.12,.3,-.25,0,.1),()=>b.box(.15,.5,.06,.02));
 for(let i=0;i<3;i++)b.mat([.35,.2,.1],YM).at(T(0,.72+i*.2,.45-i*.055),()=>b.ell(.035,.035,.03,8,6));
 f.bone(0).mat([...WHITE,.10],[0,.9,0,11]).at(T(0,.46,0),()=>f.torus(.47,.06,34,8,(u,v)=>[u*80,v*12]));
 b.bone(1).mat([.72,.47,.36],[0,.5,0,9]).at(T(0,.33,0),()=>b.ell(.34,.35,.33,24,16));b.at(T(0,.27,.33),()=>b.ell(.045,.04,.045,10,8));
 both(s=>{b.mat([.06,.04,.04],[0,.12,0,9]).at(T(s*.125,.36,.295),()=>b.ell(.045,.062,.03,14,10));b.mat([1,1,1],[0,.2,.25,13]).at(T(s*.125+.016,.385,.322),()=>b.ell(.012,.014,.008,8,6));b.mat([.9,.36,.32],[0,.6,0,9]).at(T(s*.2,.25,.255),()=>b.ell(.06,.04,.03,10,8));b.mat([.12,.06,.04],[0,.6,0,9]).at(m_(s*.13,.46,.30,0,0,-s*.12),()=>b.ell(.055,.012,.014,8,6))});
 b.mat([.45,.1,.1],[0,.5,0,9]);b.surf(10,5,(u,v)=>{const a=(u-.5)*1.5,q=v*TAU;return[Math.sin(a)*.085,.195-Math.cos(a)*.035+.03+Math.sin(q)*.009,.315+Math.cos(q)*.009-Math.abs(a)*.02]});
 b.mat([.14,.07,.05],[0,.55,0,4]);const R=rng(5);for(let i=0;i<34;i++){const a=PI+(i/33-.5)*4.4;b.lock([Math.sin(a)*.3,.48,Math.cos(a)*.3],[Math.sin(a)*.42,.25,Math.cos(a)*.42],[Math.sin(a)*.34,-.12+R()*.08,Math.cos(a)*.36],.04,.07,R()*9)}
 b.mat([.78,.10,.14],[0,.9,0,5]).at(T(0,.45,-.02),()=>b.ell(.37,.36,.36,24,12,(u,v)=>[u,v]));f.bone(1).mat([...WHITE,.1],[0,.9,0,11]).at(m_(0,.47,0,-.08),()=>f.torus(.345,.055,34,8,(u,v)=>[u*64,v*12]));f.at(T(0,.86,-.02),()=>f.ell(.085,.085,.085,14,10,(u,v)=>[u*26,v*12]));
 for(const[s,a,l]of[[1,2,4],[-1,3,5]]){b.bone(a).mat(Y,YM).surf(12,6,(u,v)=>{const q=-u*TAU,r=.11-.02*v;return[Math.cos(q)*r,-v*.5,Math.sin(q)*r]});b.mat([.75,.12,.14],YM).at(T(0,-.55,0),()=>b.ell(.095,.1,.095,12,8));b.bone(l).mat([.2,.22,.32],YM).at(T(0,-.4,0),()=>b.cyl(.1,.11,.4,10));b.mat([.40,.22,.12],YM).at(T(0,-.46,.05),()=>b.ell(.13,.1,.2,12,8))}
 // lantern in right hand
 b.bone(3).mat(GOLD,GOLDM).at(T(0,-.72,.02),()=>{b.at(T(0,-.02,0),()=>b.cyl(.08,.03,.08,8));b.at(T(0,-.3,0),()=>b.cyl(.09,.09,.04,8))});b.mat([1,.62,.25],[0,.4,1,13]).at(T(0,-.85,.02),()=>b.ell(.06,.1,.06,10,8));
 return{mesh:new Mesh(b),fur:new Mesh(f)}}

// ===== CITY =====
function buildCity(){const b=new B(),R=rng(77);b.bone(0);
 b.mat([.3,.3,.3],[0,.5,0,2]);{const N=26,S=460;for(let i=0;i<N;i++)for(let j=0;j<N;j++){const g=k=>{const q=k/N*2-1;return Math.sign(q)*q*q*S};const x0=g(i),x1=g(i+1),z0=g(j),z1=g(j+1);for(const p of[[x0,z0],[x1,z1],[x1,z0],[x0,z0],[x0,z1],[x1,z1]])b.raw([p[0],0,p[1]],[0,1,0],[0,0])}}
 let id=1;const wall=(w,h,d,y0=0)=>{const X=w/2,Z=d/2;const q=(p,n,U,V2)=>{const uv=[[0,0],[U,0],[U,V2],[0,V2]];const I=[0,1,2,0,2,3];const W=p.map(k=>tp(b.m,k)),nn=norm(td(b.m,n));const gg=cross(sub(W[1],W[0]),sub(W[2],W[0]));const J=dot(gg,nn)<0?[0,2,1,0,3,2]:I;J.forEach(k=>b.raw(W[k],nn,[uv[k][0]+y0*0,uv[k][1]]))};const Y=y0,H=y0+h;
  q([[-X,Y,Z],[X,Y,Z],[X,H,Z],[-X,H,Z]],[0,0,1],w,h);q([[-X,Y,-Z],[X,Y,-Z],[X,H,-Z],[-X,H,-Z]],[0,0,-1],w,h);q([[X,Y,-Z],[X,Y,Z],[X,H,Z],[X,H,-Z]],[1,0,0],d,h);q([[-X,Y,-Z],[-X,Y,Z],[-X,H,Z],[-X,H,-Z]],[-1,0,0],d,h);q([[-X,H,-Z],[X,H,-Z],[X,H,Z],[-X,H,Z]],[0,1,0],1,1)};
 const cols=[[.34,.27,.24],[.30,.30,.34],[.38,.33,.28],[.26,.27,.32],[.36,.25,.22],[.40,.38,.36]];
 const building=(a,r,w,h,d)=>{const c=cols[Math.floor(R()*6)];id=(id+1)%250;b.at(mch(RY(a),T(0,0,r+d/2)),()=>{b.mat(c,[0,.8,id/255,1]);wall(w,h,d);let y=h;if(R()<.6){const k=.62+.2*R(),h2=h*(.12+.35*R());wall(w*k,h2,d*k,h);y=h+h2;if(R()<.4){wall(w*k*.6,h2*.6,d*k*.6,y);y+=h2*.6}}
   b.mat(mul(c,1.25),[0,.8,1,10]);b.at(T(0,h,0),()=>b.box(w+1,1.1,d+1,.3));b.at(T(0,4.6,0),()=>b.box(w+.8,.7,d+.8,.2));if(R()<.5)b.at(T((R()-.5)*w*.4,y,0),()=>b.cyl(.3,.05,8+R()*8,6));else b.at(T((R()-.5)*w*.4,y+1.5,0),()=>b.box(4,3,4,.3));
   if(R()<.55){b.mat(R()<.5?[1,.25,.18]:[.3,.9,.5],[0,.5,.14,13]);b.at(T(0,5.4,-d/2-.55),()=>b.box(w*.9,.18,.12,.02))}})};
 for(let i=0;i<30;i++){const a=i/30*TAU+(R()-.5)*.03;const da=Math.abs(angd(a,PI));if(da<.36)continue;building(a,124+R()*5,20+R()*5,24+R()*34,20)}
 for(let i=0;i<34;i++){const a=i/34*TAU+.06;if(Math.abs(angd(a,PI))<.2)continue;building(a,172+R()*20,26+R()*10,50+R()*62,24)}
 for(let i=0;i<30;i++)building(i/30*TAU,260+R()*50,38+R()*14,60+R()*100,26);
 // cathedral, behind the tree (direction -z)
 b.at(mch(RY(PI),T(0,0,140)),()=>{const S=[.62,.52,.40],SM=[0,.85,0,14];b.mat(S,SM);wall(34,34,46);b.at(T(0,34,0),()=>b.loft([[0,17,23],[14,.6,23]],.02));
  const lancet=(x,y,w,h,z)=>{b.mat([1,.72,.35],[0,.5,.24,13]);const P=[[-w,0],[w,0],[w,h*.62],[w*.55,h*.87],[0,h],[-w*.55,h*.87],[-w,h*.62]];b.at(mch(T(x,y,z),RY(PI)),()=>{b.face(P.map(p=>[p[0],p[1],.12]),[0,h/2,-1]);b.mat([.75,.64,.5],SM);b.at(T(0,h*.4,.2),()=>b.box(.25,h*.95,.2,.05))})};
  for(const s of[1,-1]){b.at(T(s*21,0,-20),()=>{b.mat(S,SM);wall(13,54,13);for(const y of[18,34,54])b.at(T(0,y,0),()=>b.box(14.4,1.2,14.4,.3));for(const p of[-1,1])for(const q of[-1,1]){b.at(T(p*6.2,0,q*6.2),()=>{b.box(2.2,108,2.2,.4);b.at(T(0,54,0),()=>b.loft([[0,1.1,1.1],[2,1.3,1.3],[11,.08,.08]]))})}b.at(T(0,54,0),()=>b.loft([[0,5.4,5.4],[4,4.6,4.6],[26,.15,.15]]));for(const y of[21,38])for(const x of[-2.6,2.6])lancet(x,y,1.3,12,-6.6);lancet(0,4,2,10,-6.6)})}
  for(const x of[-9,-3,3,9])lancet(x,15,1.5,13,-23.1);lancet(0,1,3.4,11,-23.1);b.mat([1,.7,.38],[0,.5,.2,13]);b.at(m_(0,34,-23.2,PI/2),()=>b.torus(4,.35,30,6));for(let i=0;i<8;i++)b.at(m_(0,34,-23.2,0,0,i*PI/4),()=>b.box(.3,7.4,.3,.05))});
 // lamp posts
 for(let i=0;i<16;i++){const a=(i+.5)/16*TAU;b.at(mch(RY(a),T(0,0,92)),()=>{b.mat([.22,.22,.25],[.8,.45,.6,10]);b.cyl(.3,.16,11,8);b.at(T(0,.5,0),()=>b.cyl(.6,.4,1,8));b.at(T(0,11,-1),()=>b.box(.3,.3,2.6,.08));b.mat([1,.62,.28],[0,.4,1,13]);b.at(T(0,10.5,-1.9),()=>b.ell(.55,.6,.55,10,8));
   // garland between lamps
   const p=[0,10.6,0],q=tp(mch(T(0,0,-92),RY(TAU/16),T(0,0,92)),[0,10.6,0]);for(let k=1;k<14;k++){const t=k/14,c=mixv(p,q,t);c[1]-=Math.sin(t*PI)*2.6;b.mat([[1,.3,.2],[1,.75,.3],[.3,.7,1]][k%3],[0,.4,.5,13]);b.at(T(...c),()=>b.box(.32,.32,.32,.1))}})}
 // gifts & benches near the ring
 for(let i=0;i<18;i++){const a=R()*TAU,r=84+R()*4;b.at(mch(T(Math.sin(a)*r,0,Math.cos(a)*r),RY(R()*6)),()=>{b.mat([.35,.24,.16],[0,.7,1,10]);b.at(T(0,.6,0),()=>b.box(3,.2,.9,.05));b.at(T(0,1.2,-.4),()=>b.box(3,.8,.15,.05));b.mat([.2,.2,.22],[.7,.5,1,10]);for(const s of[-1.2,1.2])b.at(T(s,.3,0),()=>b.box(.15,.6,.8,.04))})}
 return new Mesh(b)}
function buildTree(){const b=new B(),R=rng(31);b.bone(0).mat([.34,.22,.14],[0,.9,0,10]);b.cyl(1.5,.4,26,10);const H=30;
 for(let i=0;i<3600;i++){const t=Math.pow(R(),.72),y=3.2+t*(H-4),tier=(t*7)%1,rad=(1-t)*10.8*(.80+.24*(1-tier))+.35,a=R()*TAU,L=1.5+1.9*(1-t);const dir=norm([Math.sin(a),-.50+.25*R(),Math.cos(a)]),tip=add([0,y+.8,0],mul(dir,rad*(.75+.3*R()))),base=add(tip,mul(dir,-L));const side=mul(norm(cross(dir,[0,1,0])),.34+.3*(1-t)),up=[0,.22,0];const g=.8+.35*R(),v=.25+.75*R();b.mat([.20*g,.40*g,.27*g],[0,.8,0,7]);const n0=norm([dir[0]*.7,.8,dir[2]*.7]);
  for(const[p,q]of[[side,up],[up,mul(side,-1)]]){b.raw(add(base,p),norm(add(n0,mul(side,1))),[v,.1]);b.raw(tip,n0,[v,1]);b.raw(add(base,q),norm(add(n0,mul(side,-1))),[v,.1]);b.raw(add(base,p),n0,[v,.1]);b.raw(add(base,q),n0,[v,.1]);b.raw(tip,n0,[v,1])}}
 const BC=[[1,.22,.14],[1,.70,.22],[.25,.65,1],[.35,1,.45],[1,.45,.75]];for(let i=0;i<330;i++){const t=i/330,y=4+t*(H-5.2),a=i*2.39996,rad=(1-t)*10.9+.5;b.mat(BC[i%5],[0,.4,0,8]);b.at(T(Math.sin(a)*rad,y,Math.cos(a)*rad),()=>{const r=.22+.12*R(),P=[[r,0,0],[0,0,r],[-r,0,0],[0,0,-r]];for(let k=0;k<4;k++)for(const s of[r,-r]){const A=[P[k],P[(k+1)%4],[0,s,0]].map(q=>tp(b.m,q)),n=norm(sub(mul(add(add(A[0],A[1]),A[2]),1/3),tp(b.m,[0,0,0])));const g=cross(sub(A[1],A[0]),sub(A[2],A[0]));if(dot(g,n)<0)A.reverse();A.forEach(q=>b.raw(q,n,[i*.37,0]))}})}
 b.mat([1,.78,.35],[0,.3,0,8]);for(const ry of[0,PI/2])b.at(mch(T(0,H+.8,0),RY(ry)),()=>{for(let i=0;i<5;i++){const a=i/5*TAU,p=(q,r)=>tp(b.m,[Math.sin(q)*r,Math.cos(q)*r,0]),c=tp(b.m,[0,0,.45]),d=tp(b.m,[0,0,-.45]);for(const[u,w]of[[a-TAU/10,a],[a,a+TAU/10]]){const A=p(u,u===a?2:.85),C=p(w,w===a?2:.85);for(const z of[c,d]){let tt=[A,C,z];const n=norm(td(b.m,[0,0,z===c?1:-1]));if(dot(cross(sub(tt[1],tt[0]),sub(tt[2],tt[0])),n)<0)tt.reverse();tt.forEach(q=>b.raw(q,n,[.001,0]))}}}});
 const GC=[[.75,.1,.12],[.15,.42,.26],[.9,.88,.85],[.2,.3,.6]];for(let i=0;i<16;i++){const a=i/16*TAU+R()*.3,r=8.6+R()*2.6,s=1.3+R()*1.5;b.at(mch(T(Math.sin(a)*r,s/2,Math.cos(a)*r),RY(R()*6)),()=>{b.mat(GC[i%4],[0,.45,.5,10]);b.box(s*1.2,s,s,.06);b.mat(GOLD,GOLDM);b.at(T(0,.02,0),()=>{b.box(s*.18,s+.05,s+.05,.02);b.box(s*1.2+.05,s+.05,s*.18,.02)})})}
 return new Mesh(b)}
function buildCars(n){const b=new B(),C=[[.62,.62,.66],[.65,.12,.12],[.95,.72,.16],[.18,.28,.42],[.12,.13,.15],[.85,.85,.85]];for(let i=0;i<n;i++){b.bone(i);const c=C[i%6],cm=[.35,.3,.7,10];
  b.mat(c,cm).at(T(0,.85,0),()=>b.box(2.1,.8,4.9,.25));b.at(T(0,1.45,-.25),()=>b.box(1.8,.75,2.7,.2,p=>[p[0]*(p[1]>0?.86:1),p[1],p[2]*(p[1]>0?.78:1)]));b.mat([.06,.07,.09],[.2,.1,0,10]).at(T(0,1.45,-.25),()=>b.box(1.86,.45,2.45,.1,p=>[p[0]*(p[1]>0?.92:1),p[1],p[2]*(p[1]>0?.9:1.06)]));
  for(const s of[-1,1]){b.mat([1,.9,.7],[0,.3,.55,13]).at(T(s*.7,.9,2.44),()=>b.box(.4,.2,.08,.02));b.mat([1,.1,.05],[0,.3,.4,13]).at(T(s*.7,.95,-2.44),()=>b.box(.45,.16,.08,.02));for(const z of[-1.5,1.55])b.mat([.10,.10,.11],[.1,.8,0,10]).at(m_(s*1.0-.15,.42,z,0,0,-PI/2),()=>b.cyl(.42,.42,.3,12))}}return new Mesh(b)}
function buildDebris(n){const b=new B(),R=rng(9);for(let i=0;i<n;i++){b.bone(i).mat(i%3?[.42,.45,.5]:[.62,.5,.32],[.9,.4,0,0]);b.box(.6+R()*.9,.5+R()*.6,.5+R()*1.1,.12);if(i%4===0)b.mat(GLOW,[0,.3,.6,12]).at(T(0,.2,.2),()=>b.box(.3,.5,.9,.05))}return new Mesh(b)}
