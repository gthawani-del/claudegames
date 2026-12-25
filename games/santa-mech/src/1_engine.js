// ===== MATH =====
const PI=Math.PI,TAU=PI*2;
const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x,lerp=(a,b,t)=>a+(b-a)*t,ss=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=a=>Math.hypot(a[0],a[1],a[2]),norm=a=>{const l=len(a)||1;return[a[0]/l,a[1]/l,a[2]/l]},mixv=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
const angd=(a,b)=>{let d=(b-a)%TAU;if(d>PI)d-=TAU;if(d<-PI)d+=TAU;return d};
function rng(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const I4=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function mm(a,b){const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o}
const mch=(...a)=>a.reduce(mm);
const T=(x,y,z)=>[1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1],Sc=(x,y=x,z=x)=>[x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1];
const RX=a=>{const c=Math.cos(a),s=Math.sin(a);return[1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]},RY=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]},RZ=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]};
const tp=(m,p)=>[m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]];
const td=(m,p)=>[m[0]*p[0]+m[4]*p[1]+m[8]*p[2],m[1]*p[0]+m[5]*p[1]+m[9]*p[2],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]];
const basis=(x,y,z,o)=>[x[0],x[1],x[2],0,y[0],y[1],y[2],0,z[0],z[1],z[2],0,o[0],o[1],o[2],1];
const persp=(f,a,n,r)=>{const t=1/Math.tan(f/2);return[t/a,0,0,0,0,t,0,0,0,0,(r+n)/(n-r),-1,0,0,2*r*n/(n-r),0]};
const ortho=(w,h,n,f)=>[1/w,0,0,0,0,1/h,0,0,0,0,-2/(f-n),0,0,0,-(f+n)/(f-n),1];
function look(e,c,u=[0,1,0]){const z=norm(sub(e,c)),x=norm(cross(u,z)),y=cross(z,x);return[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1]}

// ===== SHADERS =====
const NOISE=`
float h1(float n){return fract(sin(n)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec2 p){return n2(p)*.5+n2(p*2.03+7.)*.27+n2(p*4.1+3.)*.15+n2(p*8.3)*.08;}
`;
const ENV=`
vec3 skyc(vec3 d){float y=max(d.y,0.);
 vec3 c=mix(vec3(.085,.13,.27),vec3(.012,.026,.085),smoothstep(0.,.65,y));
 c+=vec3(.55,.25,.10)*exp(-y*10.)*.42;return c;}
vec3 envc(vec3 d,float r){
 vec3 c=skyc(vec3(d.x,abs(d.y),d.z));
 c=mix(c,vec3(.075,.06,.06),smoothstep(.02,-.25,d.y));
 float az=atan(d.x,d.z);
 float b=mix(smoothstep(.55,.68,n2(vec2(az*7.,d.y*11.))),.28,smoothstep(.1,.6,r));
 c+=vec3(1.5,.8,.34)*b*smoothstep(.6,.05,abs(d.y-.14))*1.1;
 float w=mix(.03,.55,r);
 c+=vec3(.62,.8,1.15)*mix(2.6,1.3,r)*smoothstep(-w,w,dot(d,vec3(-.42,.78,.46))-.83);
 c+=vec3(.4,.55,.95)*1.5*smoothstep(-w,w,dot(d,vec3(.72,.3,-.62))-.86);
 c+=vec3(1.5,.72,.3)*1.2*smoothstep(-w,w,dot(d,vec3(.8,-.12,.58))-.84);
 return c;}
`;
const VS=`#version 300 es
precision highp float;
layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec2 aU;layout(location=3)in vec4 aC;layout(location=4)in vec4 aM;layout(location=5)in vec4 aB;
uniform mat4 uVP;uniform mat4 uB[28];uniform float uShells;uniform vec3 uWind;
out vec3 vW,vN,vL;out vec2 vU;out vec4 vC;out vec3 vM;flat out int vK;out float vS;
void main(){int b=int(aB.x*255.+.5),b2=int(aB.y*255.+.5);mat4 m=uB[b]*(1.-aB.z)+uB[b2]*aB.z;
 vec4 w=m*vec4(aP,1.);vN=normalize(mat3(m)*aN);vS=0.;
#ifdef FUR
 float s=(float(gl_InstanceID)+.5)/uShells;vS=s;float L=aC.a*length(m[1].xyz);
 w.xyz+=vN*L*s+(vec3(0,-.55,0)+uWind)*L*s*s;
#endif
 vW=w.xyz;vL=aP+vec3(aB.x*90.,0,0);vU=aU;vC=vec4(aC.rgb*aC.rgb,aC.a);vM=aM.xyz;vK=int(aM.w*255.+.5);gl_Position=uVP*w;}`;
const FS=`#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 vW,vN,vL;in vec2 vU;in vec4 vC;in vec3 vM;flat in int vK;in float vS;
uniform vec3 uEye;uniform mat4 uSM;uniform sampler2DShadow uSh;uniform sampler2D uRef;uniform vec2 uRes;
uniform vec4 uPL[6];uniform vec3 uPC[6];uniform vec4 uCr[6];uniform float uT,uClip,uFade,uFlash,uCity,uTree,uDmg,uRefOn,uKey;
uniform vec4 uEmo;uniform vec3 uGlow;
out vec4 O;
${NOISE}${ENV}
const vec3 LD=normalize(vec3(-.5,.76,.42));
float shadow(vec3 p,vec3 n){vec4 q=uSM*vec4(p+n*.22,1.);vec3 s=q.xyz*.5+.5;if(any(lessThan(s,vec3(.01)))||any(greaterThan(s,vec3(.99))))return 1.;
 float r=h2(gl_FragCoord.xy)*6.28,a=0.;vec2 c=vec2(cos(r),sin(r))*1.1/2048.;
 a+=texture(uSh,vec3(s.xy+c,s.z-.0008));a+=texture(uSh,vec3(s.xy-c,s.z-.0008));a+=texture(uSh,vec3(s.xy+vec2(-c.y,c.x)*1.8,s.z-.0008));a+=texture(uSh,vec3(s.xy-vec2(-c.y,c.x)*1.8,s.z-.0008));return a*.25;}
vec3 brdf(vec3 N,vec3 V,vec3 L,vec3 al,vec3 f0,float r){float nl=max(dot(N,L),0.);if(nl<=0.)return vec3(0);vec3 H=normalize(L+V);float nh=max(dot(N,H),0.),nv=max(dot(N,V),.05),vh=max(dot(V,H),0.);
 float a=r*r,a2=a*a,d=nh*nh*(a2-1.)+1.;float D=a2/(3.1416*d*d),k=(r+1.)*(r+1.)/8.,G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);
 vec3 F=f0+(1.-f0)*pow(1.-vh,5.);return(al*(1.-F)+min(D*G,40.)*F)*nl;}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,c=b-a;return length(q-c*clamp(dot(q,c)/dot(c,c),0.,1.));}
float flake(vec2 p){float a=atan(p.y,p.x)+.5236,r=length(p);a=mod(a,1.0472)-.5236;p=vec2(cos(a),abs(sin(a)))*r;
 float d=seg(p,vec2(0),vec2(.92,0));d=min(d,seg(p,vec2(.38,0),vec2(.56,.2)));d=min(d,seg(p,vec2(.6,0),vec2(.76,.17)));d=min(d,seg(p,vec2(.2,0),vec2(.3,.13)));return d;}
void main(){
 if(uClip>.5&&vW.y<.02)discard;
 if(uFade<.99&&h2(floor(gl_FragCoord.xy)+.5)>uFade)discard;
 vec3 N=normalize(vN),V=normalize(uEye-vW);float dist=length(uEye-vW);
#ifndef FUR
 if(vK!=4&&vK!=7&&!gl_FrontFacing)N=-N;
#endif
 vec3 al=vC.rgb,em=vec3(0);float me=vM.x,ro=max(vM.y,.06),ao=1.,wrap=0.,refl=0.;vec2 ruv=vec2(0);
#ifdef FUR
 vec2 g=vU,gc=floor(g),gf=fract(g)-.5;float hh=h2(gc+.5);gf+=(vec2(h2(gc+3.1),h2(gc+9.7))-.5)*.5+vS*(vec2(h2(gc*.31+1.),h2(gc*.37+5.))-.5)*.5;
 if(vS>.06&&(length(gf)>.62*(1.-vS)+.10||hh*.75+.3<vS))discard;
 ao=mix(.38,1.08,vS);me=0.;ro=.75;wrap=.55;al*=mix(.85,1.05,hh);
#else
 if(vK==0){ // armour: painted metal with worn edges, panel grooves, grime
  float e=vU.x,big=vU.y;float n=n3(vL*5.),nf=n3(vL*23.),sc=n3(vL*vec3(60.,7.,60.));
  float gr=smoothstep(.012,.005,abs(e-.085))*step(.24,big)*.8;
  float wear=smoothstep(.016,.002,e-(nf-.55)*.05)*smoothstep(.42,.7,n+.1);wear=max(wear,smoothstep(.84,.9,sc)*.25*step(.12,big));
  float lum=dot(al,vec3(.4));if(lum>.012){al=mix(al,vec3(.62,.58,.54),wear*.75);me=mix(me,1.,wear);ro=mix(ro,.32,wear);}
  al*=mix(1.,.25,gr);ro=mix(ro,.7,gr);
  float gm=smoothstep(.35,.8,n3(vL*2.1)*.6+nf*.4);al*=mix(1.,.72,gm);ro=clamp(ro+(n-.5)*.22+gm*.12,.08,1.);
  float so=smoothstep(1.02-uDmg*.55,1.12-uDmg*.55,n3(vL*1.7+4.)*.75+nf*.35);al*=mix(1.,.16,so);ro=mix(ro,.85,so);
  vec3 fq=vec3(floor(dot(vL,vec3(.8,1.1,.35))*2.3),floor(dot(vL,vec3(-1.,.75,.6))*2.0),floor(dot(vL,vec3(.3,-.6,1.2))*1.9)+vM.z);
  float gem=step(.2,big)*(vC.r>vC.g*2.?1.:.55);N=normalize(N+(vec3(h3(fq+.5),h3(fq+5.5),h3(fq+9.5))-.5)*.30*gem);al*=1.+(h3(fq+2.5)-.5)*.35*gem;
  ao=mix(.55,1.,smoothstep(0.,.05,e+.02));
  float sn=smoothstep(.72,.95,vN.y+(nf-.5)*.5)*.35;al=mix(al,vec3(.75,.8,.9),sn);me*=1.-sn;ro=mix(ro,.8,sn);
 }else if(vK==1){ // building
  vec2 cs=vec2(3.4,3.9),q=vU/cs,i=floor(q),f=fract(q);float id=vM.z*255.;float h=h2(i+id*7.3);
  float w=step(.2,f.x)*step(f.x,.8)*step(.18,f.y)*step(f.y,.84);float mull=step(.03,abs(f.x-.5));w*=mull;
  if(abs(vN.y)>.5)w=0.;float lit=step(1.-uCity*(.45+.75*n2(i*.23+id)),h)*w*step(.5,i.y+.6);
  vec3 wc=mix(vec3(1.,.55,.2),vec3(1.,.82,.55),h1(h*91.));if(h1(h*37.)>.93)wc=vec3(.5,.8,1.);
  em=wc*lit*(.35+.95*h1(h*17.))*(.65+.35*f.y);
  float n=fb(vU*.35+id);al*=.65+.6*n;al*=1.-.35*step(.93,f.y);ro=mix(.85,.42,w);me=0.;al=mix(al,vec3(.02,.03,.045),w);
  float sn=smoothstep(.5,.8,N.y);al=mix(al,vec3(.55,.62,.75),sn);
  em+=vC.rgb*vec3(1.6,.75,.3)*exp(-vW.y*.10)*.7*(1.-w);
 }else if(vK==2){ // ground
  vec2 p=vW.xz;float R=length(p);float s=fb(p*.045),s2=fb(p*.3+9.);
  vec2 tl=p/5.;vec2 tf=abs(fract(tl)-.5);float ln=smoothstep(.47,.495,max(tf.x,tf.y));float th=h2(floor(tl));
  float road=smoothstep(88.,89.,R)*smoothstep(118.,117.,R);
  vec3 pave=vec3(.085,.088,.10)*(.7+.6*th)*(.7+.5*s2),asph=vec3(.028,.030,.036)*(.6+.9*n2(p*3.));
  al=mix(pave*(1.-.6*ln),asph,road);float dash=smoothstep(.35,.1,abs(R-103.))*step(.5,fract(atan(p.x,p.y)*16.));al=mix(al,vec3(.55),dash*road*.7);
  float sn=smoothstep(.44,.62,s+.28*s2-.1*road);sn=max(sn,smoothstep(118.,119.,R)*.9);sn*=1.-.75*smoothstep(80.,30.,R)*(1.-smoothstep(.55,.75,s));
  ro=mix(.30+.35*s2,.12,smoothstep(.45,.3,s));al=mix(al,vec3(.30,.37,.50)*(.65+.5*s2),sn);ro=mix(ro,.85,sn);
  N=normalize(vec3((n2(p*1.7)-.5)*.12+(n2(p*6.)-.5)*.10*sn,1.,(n2(p*1.7+31.)-.5)*.12+(n2(p*6.+9.)-.5)*.10*sn));
  for(int i=0;i<6;i++){vec4 k=uCr[i];if(k.z<=0.)continue;vec2 d=p-k.xy;float r=length(d)/k.z;if(r<1.3){float an=atan(d.y,d.x);float ck=abs(fract(an*1.75+n2(vec2(an*2.,r*3.))*1.1)-.5);float cr=smoothstep(.09*(1.1-r),.0,ck)*smoothstep(1.1,.2,r);
    cr=max(cr,smoothstep(.05,.0,abs(r-.45-.12*n2(d*.4)))*.8);al*=1.-.85*cr;al*=mix(.45,1.,smoothstep(0.,.5,r));em+=uGlow*cr*k.w*1.6;}}
  refl=(1.-sn)*uRefOn;ruv=gl_FragCoord.xy/uRes+N.xz*.07;
  float A=6.28318/16.;float a=atan(p.x,p.y);a=(floor(a/A)+.5)*A;vec2 lp=vec2(sin(a),cos(a))*92.;float ld=length(p-lp);
  em+=al*vec3(1.,.55,.22)*16./(1.+ld*ld*.022);
 }else if(vK==3){ // visor with expressive eyes: x angry, y happy, z sad, w open
  vec2 p=vU;float sx=sign(p.x);p.x=abs(p.x)-.47;vec2 q=p;float tilt=uEmo.x*.55-uEmo.z*.5;q.y-=p.x*tilt;
  float up=.19*uEmo.w,dn=.17*uEmo.w;up*=1.-.45*uEmo.x;dn*=1.-.2*uEmo.z;
  float cv=1.-pow(abs(q.x)/.33,2.);float top=up*cv,bot=-dn*cv;
  bot=mix(bot,top-.10*max(cv,0.),uEmo.y);top=mix(top,.19*cv,uEmo.y);bot=mix(bot,.19*cv-.12,uEmo.y);
  float e=min(top-q.y,q.y-bot);e=min(e,(.33-abs(q.x))*.7);
  float a=smoothstep(-.012,.02,e),core=smoothstep(.0,.12,e);float gl=exp(-max(-e,0.)*11.);
  float sc=.85+.15*sin(p.y*150.);em=uGlow*(a*(1.4+2.6*core)*sc+gl*.45);al=vec3(.01,.015,.03);me=.2;ro=.06;
 }else if(vK==4){ // hair locks
  float st=n2(vec2(vU.x*46.,vU.y*2.2)),s3=n2(vec2(vU.x*130.,vU.y*3.));al*=.55+.45*st+.25*s3;ao=mix(.45,1.05,smoothstep(0.,.5,vU.y))*(.6+.5*st);
  N=normalize(N+(vec3(st,s3,st)-.5)*.55);wrap=.5;ro=.55;me=0.;
 }else if(vK==5){ // velvet
  float n=n3(vL*28.),k=n3(vL*vec3(3.,5.,3.));al*=.7+.5*n;N=normalize(N+(vec3(n,k,n3(vL*28.+5.))-.5)*.35);float f=pow(1.-max(dot(N,V),0.),2.5);em=vC.rgb*f*1.1;ro=.9;me=0.;wrap=.3;
 }else if(vK==6){ // snowflake emblem
  float d=flake(vU*1.08);float a=smoothstep(.065,.035,d);if(a<.02&&exp(-d*20.)<.05)discard;em=uGlow*(a*2.1+exp(-d*20.)*.22);al=vC.rgb*.4;
 }else if(vK==7){ // pine
  al*=.55+.7*vU.x;float sn=smoothstep(.55,.95,vU.y)*smoothstep(-.2,.5,vN.y+.35);al=mix(al,vec3(.62,.7,.82),sn*.75);wrap=.35;ro=.8;ao=mix(.25,1.,vU.y);
 }else if(vK==8){ // bulbs
  float on=step(h1(vU.x*31.),uTree);em=al*on*(2.2+1.6*sin(uT*2.2+vU.x*40.))*1.5+al*.03;
 }else if(vK==9){ // skin
  float n=n3(vL*30.);al*=.9+.2*n;wrap=.35;ro=.48;em=vec3(.25,.03,.01)*pow(1.-max(dot(N,V),0.),3.)*.25;
 }else if(vK==10){ // stone / street props with snow
  float n=fb(vL.xz*.9+vL.y*.7);al*=.6+.8*n;float sn=smoothstep(.55,.8,N.y+(n-.5)*.4)*vM.z;al=mix(al,vec3(.62,.69,.8),sn);ro=mix(ro,.85,sn);me*=1.-sn;
 }else if(vK==12){em=al*uGlow*vM.z*7.;al=vec3(.02);ro=.2;} // glow in owner's colour
 else if(vK==13){em=al*vM.z*9.;al*=.1;}
 else if(vK==14){float up=exp(-vW.y*.028);float n=fb(vU*.5);al*=.6+.7*n;em=al*vec3(1.5,.78,.33)*up*2.1*(.7+.6*n);} // uplit cathedral
#endif
 al=max(al,vec3(0));vec3 f0=mix(vec3(.04),al,me),dc=al*(1.-me);
 float sh=vK==1||vK==14?1.:shadow(vW,normalize(vN));float nl=dot(N,LD);
 vec3 kc=vec3(.72,.90,1.30)*1.45*uKey;
 vec3 c=brdf(N,V,LD,dc,f0,ro)*kc*sh+dc*kc*wrap*max(.0,(nl+.6)/1.6)*mix(.45,1.,sh)*.55;
 vec3 RL=normalize(vec3(.62,.35,-.7));c+=brdf(N,V,RL,dc,f0,ro)*vec3(.42,.58,1.1)*.95;
 c+=dc*mix(vec3(.13,.085,.07),vec3(.09,.14,.27),N.y*.5+.5)*.85*ao;
 for(int i=0;i<6;i++){float r=uPL[i].w;if(r<=0.)continue;vec3 d=uPL[i].xyz-vW;float D=length(d);if(D>r)continue;float at=1.-D/r;at*=at;vec3 L=d/D;c+=(brdf(N,V,L,dc,f0,max(ro,.2))+dc*wrap*.3)*uPC[i]*at;}
 vec3 R=reflect(-V,N);float nv=max(dot(N,V),0.);vec3 F=f0+(max(vec3(1.-ro),f0)-f0)*pow(1.-nv,5.);
 vec3 er=envc(R,ro);if(refl>0.){vec3 rr=texture(uRef,ruv).rgb;er=mix(er,rr,.92*refl);F=mix(F,max(F,vec3(.07+.55*pow(1.-nv,3.))*(1.-ro*.6)),refl);}
 c+=er*F*ao*(vK==1?.7:1.);c+=em;c=mix(c,vec3(1.3,1.05,.8),uFlash);
 vec3 vd=-V;float fg=1.-exp(-pow(dist*.0031,1.5));fg*=mix(1.,.45,smoothstep(0.,120.,vW.y));vec3 fc=skyc(vec3(vd.x,abs(vd.y)*.5+.16,vd.z))*.8;c=mix(c,fc,clamp(fg,0.,1.));
 O=vec4(min(c,vec3(30.)),1.);}`;
const SKYF=`#version 300 es
precision highp float;in vec2 q;uniform mat4 uIV;uniform float uT;uniform vec2 uTan;out vec4 O;${NOISE}${ENV}
void main(){vec3 d=normalize(mat3(uIV)*vec3(q*uTan,-1.));vec3 c=skyc(d);
 if(d.y>.0){vec2 p=d.xz/(d.y+.18)*1.4+uT*.006;float f=fb(p*1.3+fb(p*2.)*.8);float k=smoothstep(.42,.85,f)*smoothstep(0.,.25,d.y);c=mix(c,vec3(.13,.18,.32)*(.5+f),k*.75);
 vec2 s=d.xz/(d.y+.4)*90.;vec2 i=floor(s);float h=h2(i);c+=vec3(.9,.95,1.)*step(.985,h)*smoothstep(.25,.0,length(fract(s)-.5))*(1.-k)*smoothstep(.1,.5,d.y);
 float m=dot(d,normalize(vec3(-.5,.76,.42)));c+=vec3(1.4,1.5,1.7)*smoothstep(.9992,.9995,m)*2.+vec3(.2,.26,.4)*pow(max(m,0.),160.);}
 O=vec4(c,1.);}`;
const QV=`#version 300 es
out vec2 q;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;q=p;gl_Position=vec4(p,.99999,1.);}`;
const DOWN=`#version 300 es
precision highp float;in vec2 q;uniform sampler2D a;uniform vec2 px;uniform float th;out vec4 O;vec3 s(vec2 u){vec3 c=texture(a,u).rgb;if(th>0.){float l=max(c.r,max(c.g,c.b));c*=smoothstep(th*.6,th*1.8,l);c=min(c,vec3(12.));}return c;}
void main(){vec2 u=q*.5+.5;O=vec4((s(u+px*vec2(1,1))+s(u+px*vec2(-1,1))+s(u+px*vec2(1,-1))+s(u-px))*.25,1.);}`;
const UP=`#version 300 es
precision highp float;in vec2 q;uniform sampler2D a;uniform vec2 px;uniform float k;out vec4 O;
void main(){vec2 u=q*.5+.5;vec3 c=texture(a,u).rgb*4.;c+=(texture(a,u+vec2(px.x,0)).rgb+texture(a,u-vec2(px.x,0)).rgb+texture(a,u+vec2(0,px.y)).rgb+texture(a,u-vec2(0,px.y)).rgb)*2.;c+=texture(a,u+px).rgb+texture(a,u-px).rgb+texture(a,u+vec2(px.x,-px.y)).rgb+texture(a,u+vec2(-px.x,px.y)).rgb;O=vec4(c/16.*k,1.);}`;
const COMP=`#version 300 es
precision highp float;in vec2 q;uniform sampler2D a,b;uniform float uT,face,hurt,grey,ca;out vec4 O;${NOISE}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 u=q*.5+.5;vec3 c;if(face>.5){float r=length(q);if(r>1.)discard;c=texture(a,u).rgb*1.25;c*=smoothstep(1.02,.75,r)*.5+.5;c+=vec3(.5,.02,.0)*hurt;c=aces(c);O=vec4(pow(c,vec3(1./2.2)),smoothstep(1.,.97,r));return;}
 vec2 o=q*dot(q,q)*ca;c=vec3(texture(a,u+o).r,texture(a,u).g,texture(a,u-o).b);c+=texture(b,u).rgb*.34;
 c*=.98;c=aces(c);c=mix(c,c*c*(3.-2.*c),.42);float v=dot(q*vec2(.62,.6),q*vec2(.62,.6));c*=1.-.5*v;c=mix(c,vec3(.7,.03,.02),hurt*smoothstep(.35,1.6,dot(q,q))*.75);
 float l=dot(c,vec3(.3,.59,.11));float ky=smoothstep(.10,.30,min(c.r,c.g*1.25)-c.b)*smoothstep(.25,.5,c.g/max(c.r,.01));c=mix(c,vec3(l)*vec3(.82,.92,1.12),grey*(1.-ky));c=mix(vec3(l),c,1.08);c=pow(max(c,0.),vec3(1./2.2));c+=(h2(gl_FragCoord.xy+fract(uT)*91.)-.5)*.028;O=vec4(c,1.);}`;
const PV=`#version 300 es
precision highp float;layout(location=0)in vec4 iP;layout(location=1)in vec4 iC;layout(location=2)in vec4 iD;uniform mat4 uVP,uV;uniform vec3 uEye;out vec2 q;out vec4 c;flat out int k;out float dd;
void main(){vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=v;c=iC;k=int(iD.w);vec3 X=vec3(uV[0][0],uV[1][0],uV[2][0]),Y=vec3(uV[0][1],uV[1][1],uV[2][1]);vec3 p=iP.xyz;
 if(k==1||k==5){float L=length(iD.xyz);vec3 d=iD.xyz/max(L,.001);vec3 s=normalize(cross(d,uEye-p));p+=s*v.x*iP.w+d*v.y*(k==5?L:max(L,iP.w));}
 else if(k==3||k==4){p+=vec3(v.x,0.,v.y)*iP.w;}
 else{float a=iD.x,C=cos(a),S=sin(a);p+=(X*(v.x*C-v.y*S)+Y*(v.x*S+v.y*C))*iP.w;}
 dd=length(uEye-p);gl_Position=uVP*vec4(p,1.);}`;
const PF=`#version 300 es
precision highp float;in vec2 q;in vec4 c;flat in int k;in float dd;out vec4 O;${NOISE}
void main(){float r=length(q),a;vec3 col=c.rgb;float add=1.;
 if(k==0){if(r>1.)discard;a=smoothstep(1.,.1,r+(n2(q*2.6+c.rg*50.)-.5)*.7)*c.a*smoothstep(7.,34.,dd);O=vec4(col*a,a);return;}
 if(k==1){a=smoothstep(1.,0.,abs(q.x))*smoothstep(1.,.2,abs(q.y));}
 else if(k==2){a=pow(max(1.-r,0.),2.6)+.6*smoothstep(.16,.0,r);}
 else if(k==3){a=smoothstep(.12,0.,abs(r-.88))+smoothstep(.88,.4,abs(r-.45))*.0+step(r,.88)*pow(r,5.)*.5;}
 else if(k==4){float an=atan(q.y,q.x);a=smoothstep(.045,.0,abs(r-.95))+step(r,.95)*(.10+.12*step(.5,fract(an*3.5+r*3.)));}
 else if(k==5){float x=abs(q.x);float n=n2(vec2(q.y*22.-c.a*0.,q.x*4.));a=smoothstep(.34,.12,x)*2.4+pow(1.-x,3.)*(.5+.6*n);}
 else{a=smoothstep(1.,.3,r);O=vec4(col*a*c.a,a*c.a);return;}
 O=vec4(col*a*c.a,0.);}`;
const SNV=`#version 300 es
precision highp float;uniform mat4 uVP,uV;uniform vec3 uEye;uniform float uT;out vec2 q;out float al;
float h(float n){return fract(sin(n)*43758.5453);}
void main(){float i=float(gl_InstanceID);vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=v;vec3 B=vec3(90.,60.,90.);
 vec3 p=vec3(h(i*1.7),h(i*3.1+2.),h(i*7.7+5.))*B;float s=.7+h(i*9.1);p+=vec3(sin(uT*.7+i)*1.6+uT*4.5,-uT*(5.+s*4.),cos(uT*.6+i*2.)*1.6);
 vec3 o=uEye-B*.5;p=o+mod(p-o,B);vec3 X=vec3(uV[0][0],uV[1][0],uV[2][0]),Y=vec3(uV[0][1],uV[1][1],uV[2][1]);float d=length(p-uEye);float z=.10*s+.0014*d;p+=(X*v.x+Y*v.y)*z;
 al=smoothstep(2.,9.,d)*smoothstep(48.,28.,d)*.75;gl_Position=uVP*vec4(p,1.);}`;
const SNF=`#version 300 es
precision mediump float;in vec2 q;in float al;out vec4 O;void main(){float a=smoothstep(1.,.2,length(q))*al;O=vec4(vec3(.62,.72,.95)*a,a*.8);}`;

// ===== RENDERER =====
let gl,cv,Q={shells:16,ref:1,msaa:4,scale:1.5,snow:1300};
const P={},RT={};
function prog(v,f,def=''){const mk=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,def?s.replace('\n','\n'+def+'\n'):s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o)+def);return o};
 const p=gl.createProgram();gl.attachShader(p,mk(gl.VERTEX_SHADER,v));gl.attachShader(p,mk(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
 const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i).name;u[a.replace('[0]','')]=gl.getUniformLocation(p,a)}return{p,u}}
let HF,hdr=true;
function tex(w,h,f=true){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);if(hdr)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
 for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);return t}
function target(w,h,ms=0,depth=true){const o={w,h,t:tex(w,h),f:gl.createFramebuffer()};gl.bindFramebuffer(gl.FRAMEBUFFER,o.f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,o.t,0);o.rb=[];
 if(ms>1){o.m=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,o.m);const c=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,c);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,ms,hdr?gl.RGBA16F:gl.RGBA8,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,c);o.rb.push(c)}
 if(depth){const d=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,d);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,ms>1?ms:0,gl.DEPTH_COMPONENT24,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,d);o.rb.push(d)}
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)o.bad=1;return o}
const kill=o=>{if(!o)return;gl.deleteTexture(o.t);gl.deleteFramebuffer(o.f);if(o.m)gl.deleteFramebuffer(o.m);o.rb.forEach(r=>gl.deleteRenderbuffer(r))};
const resolve=o=>{if(!o.m)return;gl.bindFramebuffer(gl.READ_FRAMEBUFFER,o.m);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,o.f);gl.blitFramebuffer(0,0,o.w,o.h,0,0,o.w,o.h,gl.COLOR_BUFFER_BIT,gl.NEAREST)};
const PMAX=1100,pbuf=new Float32Array(PMAX*12);let pvb,pva,eva;
function initGL(c){cv=c;gl=c.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'});if(!gl)return false;
 HF=gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');hdr=!!HF;
 P.main=prog(VS,FS);P.fur=prog(VS,FS,'#define FUR');const DF=`#version 300 es
precision mediump float;void main(){}`;P.dep=prog(VS,DF);P.depf=prog(VS,DF,'#define FUR');P.sky=prog(QV,SKYF);P.down=prog(QV,DOWN);P.up=prog(QV,UP);P.comp=prog(QV,COMP);P.part=prog(PV,PF);P.snow=prog(SNV,SNF);
 const s=RT.sh={w:2048};s.t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,s.t);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,2048,2048,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
 for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL]])gl.texParameteri(gl.TEXTURE_2D,k,v);
 s.f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,s.f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,s.t,0);
 eva=gl.createVertexArray();pva=gl.createVertexArray();gl.bindVertexArray(pva);pvb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,pvb);gl.bufferData(gl.ARRAY_BUFFER,pbuf.byteLength,gl.DYNAMIC_DRAW);
 for(let i=0;i<3;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,i*16);gl.vertexAttribDivisor(i,1)}gl.bindVertexArray(null);return true}
function sizeRT(w,h){if(RT.main&&RT.main.w===w&&RT.main.h===h)return;kill(RT.main);kill(RT.ref);kill(RT.face);(RT.bl||[]).forEach(kill);
 let m=Q.msaa;do{RT.main=target(w,h,m);if(!RT.main.bad)break;kill(RT.main);if(m>1)m=0;else{hdr=false}}while(1);
 RT.ref=target(Math.max(8,w>>1),Math.max(8,h>>1));RT.face=target(200,200,m);RT.bl=[];let a=w>>1,b=h>>1;for(let i=0;i<5&&a>4&&b>4;i++){RT.bl.push(target(a,b,0,false));a>>=1;b>>=1}}
class Mesh{constructor(b){this.n=b.v.length/11;const ab=new ArrayBuffer(this.n*44),f=new Float32Array(ab),u=new Uint8Array(ab);
  for(let i=0;i<this.n;i++){for(let k=0;k<8;k++)f[i*11+k]=b.v[i*11+k];const o=i*44+32,s=b.v[i*11+8],t=b.v[i*11+9],r=b.v[i*11+10];for(let k=0;k<4;k++){u[o+k]=clamp(Math.round(s[k]*255),0,255);u[o+4+k]=k<3?clamp(Math.round(t[k]*255),0,255):t[3];u[o+8+k]=r[k]||0}}
  this.va=gl.createVertexArray();gl.bindVertexArray(this.va);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,ab,gl.STATIC_DRAW);
  [[3,gl.FLOAT,false,0],[3,gl.FLOAT,false,12],[2,gl.FLOAT,false,24],[4,gl.UNSIGNED_BYTE,true,32],[4,gl.UNSIGNED_BYTE,true,36],[4,gl.UNSIGNED_BYTE,true,40]].forEach((a,i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,a[0],a[1],a[2],44,a[3])});gl.bindVertexArray(null)}}
// scene.draws: {mesh,fur,bones:Float32Array,emo,glow,flash,fade,dmg,noShadow,noRef}
const bset=(f,ms)=>{for(let i=0;i<ms.length;i++)if(ms[i])f.set(ms[i],i*16);return f};
function drawAll(sc,pass,VP,eye,extra={}){const main=pass==='main';
 for(const fur of[0,1]){const pr=main?(fur?P.fur:P.main):(fur?P.depf:P.dep);gl.useProgram(pr.p);const u=pr.u;gl.uniformMatrix4fv(u.uVP,false,VP);
  if(fur){gl.uniform1f(u.uShells,main?Q.shells:3);gl.uniform3fv(u.uWind,sc.wind)}
  if(main){gl.uniform3fv(u.uEye,eye);gl.uniformMatrix4fv(u.uSM,false,sc.SM);gl.uniform1i(u.uSh,0);gl.uniform1i(u.uRef,1);gl.uniform2f(u.uRes,extra.w,extra.h);gl.uniform4fv(u.uPL,sc.pl);gl.uniform3fv(u.uPC,sc.pc);gl.uniform4fv(u.uCr,sc.cr);gl.uniform1f(u.uT,sc.t);gl.uniform1f(u.uClip,extra.clip||0);gl.uniform1f(u.uCity,sc.city);gl.uniform1f(u.uTree,sc.tree);gl.uniform1f(u.uRefOn,extra.ref||0);gl.uniform1f(u.uKey,sc.key)}
  for(const d of(extra.only||sc.draws)){const me=fur?d.fur:d.mesh;if(!me)continue;if(!main&&d.noShadow)continue;if(extra.clip&&d.noRef)continue;
   gl.uniformMatrix4fv(u.uB,false,d.bones);if(main){gl.uniform4fv(u.uEmo,d.emo||[0,0,0,1]);gl.uniform3fv(u.uGlow,d.glow||sc.glow);gl.uniform1f(u.uFlash,d.flash||0);gl.uniform1f(u.uFade,extra.only?1:d.fade??1);gl.uniform1f(u.uDmg,d.dmg||0)}
   gl.bindVertexArray(me.va);if(fur)gl.drawArraysInstanced(gl.TRIANGLES,0,me.n,main?(extra.clip?6:Q.shells):3);else gl.drawArrays(gl.TRIANGLES,0,me.n)}}}
const quad=()=>{gl.bindVertexArray(eva);gl.drawArrays(gl.TRIANGLES,0,3)};
function skyPass(sc,V,tx,ty){gl.useProgram(P.sky.p);const iv=[V[0],V[4],V[8],0,V[1],V[5],V[9],0,V[2],V[6],V[10],0,0,0,0,1];gl.uniformMatrix4fv(P.sky.u.uIV,false,iv);gl.uniform1f(P.sky.u.uT,sc.t);gl.uniform2f(P.sky.u.uTan,tx,ty);gl.depthMask(false);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);quad();gl.enable(gl.CULL_FACE);gl.depthMask(true)}
function render(sc,W,H){const cam=sc.cam,asp=W/H;sizeRT(W,H);
 gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);gl.frontFace(gl.CCW);gl.disable(gl.BLEND);gl.colorMask(true,true,true,true);
 const L=norm([-.5,.76,.42]),fc=sc.focus,R=sc.shR||75;const tx=2*R/2048;const LV0=look(mul(L,200),[0,0,0]);let c=tp(LV0,fc);c=[Math.round(c[0]/tx)*tx,Math.round(c[1]/tx)*tx,c[2]];
 const LV=mm(T(-c[0],-c[1],-c[2]-200),LV0);sc.SM=mm(ortho(R,R,20,380),LV);
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,null);
 gl.bindFramebuffer(gl.FRAMEBUFFER,RT.sh.f);gl.viewport(0,0,2048,2048);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.5,3);drawAll(sc,'dep',sc.SM,null);gl.disable(gl.POLYGON_OFFSET_FILL);
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,RT.sh.t);
 const Vm=look(cam.p,cam.t,cam.up||[0,1,0]),Pm=persp(cam.f,asp,cam.near||.8,800),VP=mm(Pm,Vm),ty=Math.tan(cam.f/2),txx=ty*asp;
 const useRef=Q.ref&&cam.p[1]>.3;
 if(useRef){const r=RT.ref;gl.bindFramebuffer(gl.FRAMEBUFFER,r.f);gl.viewport(0,0,r.w,r.h);gl.clear(gl.DEPTH_BUFFER_BIT);const VR=mm(Vm,Sc(1,-1,1));const e=[cam.p[0],-cam.p[1],cam.p[2]];gl.frontFace(gl.CW);drawAll(sc,'main',mm(Pm,VR),cam.p,{w:r.w,h:r.h,clip:1});gl.frontFace(gl.CCW);skyPass(sc,VR,txx,ty);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,r.t)}
 const m=RT.main;gl.bindFramebuffer(gl.FRAMEBUFFER,m.m||m.f);gl.viewport(0,0,W,H);gl.clear(gl.DEPTH_BUFFER_BIT);
 drawAll(sc,'main',VP,cam.p,{w:W,h:H,ref:useRef?1:0});skyPass(sc,Vm,txx,ty);
 gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.disable(gl.CULL_FACE);
 if(sc.pn){gl.useProgram(P.part.p);const u=P.part.u;gl.uniformMatrix4fv(u.uVP,false,VP);gl.uniformMatrix4fv(u.uV,false,Vm);gl.uniform3fv(u.uEye,cam.p);gl.bindVertexArray(pva);gl.bindBuffer(gl.ARRAY_BUFFER,pvb);gl.bufferSubData(gl.ARRAY_BUFFER,0,pbuf,0,sc.pn*12);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,sc.pn)}
 gl.useProgram(P.snow.p);{const u=P.snow.u;gl.uniformMatrix4fv(u.uVP,false,VP);gl.uniformMatrix4fv(u.uV,false,Vm);gl.uniform3fv(u.uEye,cam.p);gl.uniform1f(u.uT,sc.t);gl.bindVertexArray(eva);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,Q.snow)}
 gl.disable(gl.BLEND);gl.depthMask(true);resolve(m);
 gl.disable(gl.DEPTH_TEST);const bl=RT.bl;gl.activeTexture(gl.TEXTURE0);
 let src=m;gl.useProgram(P.down.p);gl.uniform1i(P.down.u.a,0);bl.forEach((b,i)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,b.f);gl.viewport(0,0,b.w,b.h);gl.bindTexture(gl.TEXTURE_2D,src.t);gl.uniform2f(P.down.u.px,.5/b.w,.5/b.h);gl.uniform1f(P.down.u.th,i?0:hdr?1.5:.8);quad();src=b});
 gl.useProgram(P.up.p);gl.uniform1i(P.up.u.a,0);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);for(let i=bl.length-1;i>0;i--){const b=bl[i-1];gl.bindFramebuffer(gl.FRAMEBUFFER,b.f);gl.viewport(0,0,b.w,b.h);gl.bindTexture(gl.TEXTURE_2D,bl[i].t);gl.uniform2f(P.up.u.px,1/bl[i].w,1/bl[i].h);gl.uniform1f(P.up.u.k,.62);quad()}
 gl.disable(gl.BLEND);
 if(sc.face){const f=RT.face,fcam=sc.face;gl.enable(gl.DEPTH_TEST);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,RT.sh.t);gl.bindFramebuffer(gl.FRAMEBUFFER,f.m||f.f);gl.viewport(0,0,200,200);gl.clear(gl.DEPTH_BUFFER_BIT);const v=look(fcam.p,fcam.t,fcam.up);gl.enable(gl.CULL_FACE);drawAll(sc,'main',mm(persp(fcam.f,1,1,300),v),fcam.p,{w:200,h:200,only:[sc.santa]});const t=Math.tan(fcam.f/2);skyPass(sc,v,t,t);resolve(f);gl.disable(gl.DEPTH_TEST)}
 gl.disable(gl.CULL_FACE);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);gl.useProgram(P.comp.p);const u=P.comp.u;gl.uniform1i(u.a,0);gl.uniform1i(u.b,1);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,m.t);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,bl[0].t);
 gl.uniform1f(u.uT,sc.t);gl.uniform1f(u.face,0);gl.uniform1f(u.hurt,sc.hurt);gl.uniform1f(u.grey,sc.grey);gl.uniform1f(u.ca,.0016+sc.ca);quad();
 if(sc.face&&sc.faceRect){const r=sc.faceRect;gl.viewport(r[0],r[1],r[2],r[3]);gl.uniform1f(u.face,1);gl.uniform1f(u.hurt,sc.pain||0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,RT.face.t);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);quad();gl.disable(gl.BLEND)}
}
