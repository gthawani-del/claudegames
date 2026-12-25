// GLSL for Raftaar. Every world shares one winding road: x = RX(z), y = RY(z). Geometry is placed by (sideways u, height, z).
const G_COMMON = `#version 300 es
precision highp float;precision highp int;
uniform int uW;uniform float uT;uniform vec2 uR;uniform vec3 uCam;uniform mat4 uVP;uniform float uMir;uniform vec2 uClip;
uniform vec3 uSun,uSunC,uZen,uHor,uGnd,uFogC;uniform float uFog,uZ0,uFork;
float RX(float z){return 22.*sin(z/110.)+8.*sin(z/47.+1.);}
float RXd(float z){return .2*cos(z/110.)+.170213*cos(z/47.+1.);}
float RY(float z){return 3.*sin(z/130.)+1.2*sin(z/61.+2.);}
float ss(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
float HW(float z){return 7.+9.*max(ss(uR.y-270.,uR.y-140.,z)*step(z,uR.y+1.),1.-ss(uR.x+25.,uR.x+170.,z));}
uint hu(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
float h1(uint x){return float(hu(x)>>8)/16777216.;}
float h2(ivec2 p){return h1(uint(p.x)*73856093u^uint(p.y)*19349663u);}
float n2(vec2 p){vec2 f=floor(p);ivec2 i=ivec2(f);p-=f;p=p*p*(3.-2.*p);return mix(mix(h2(i),h2(i+ivec2(1,0)),p.x),mix(h2(i+ivec2(0,1)),h2(i+ivec2(1,1)),p.x),p.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n2(p);a*=.5;p=vec2(1.6*p.x+1.2*p.y+3.1,-1.2*p.x+1.6*p.y+7.7);}return s/.9375;}
float fb2(vec2 p){return (n2(p)*2.+n2(vec2(1.6*p.x+1.2*p.y+3.1,-1.2*p.x+1.6*p.y+7.7)))/3.;}
`;
const G_LIGHT = `
vec3 skyL(vec3 d){float y=abs(d.y);vec3 c=mix(uHor,uZen,pow(y,.48));float s=max(0.,dot(d,normalize(uSun)));c+=uSunC*(.05*pow(s,6.)+.25*pow(s,60.));
 if(uW==0){float a=atan(d.x,d.z);float b=step(.55,h1(uint(int(floor(a*22.))+400)))*ss(.42,.02,y);c+=mix(vec3(1.,.08,.45),vec3(.05,.7,1.),step(.5,h1(uint(int(floor(a*22.))+77))))*b*.75;}
 if(uW==6){float a=atan(d.x,d.z);c+=vec3(1.,.6,.25)*step(.6,h2(ivec2(floor(vec2(a*30.,y*34.)))+300))*ss(.45,.05,y)*.8;}
 if(uW==7){c+=vec3(1.,.5,.12)*1.6*ss(.10,.02,abs(abs(d.x/(y+.05))-.62))*step(.45,fract(d.z/(y+.05)*.55+uT*3.));}
 if(uW==8)c+=vec3(.7,.55,.42)*ss(.30,.26,length(d-normalize(vec3(.42,.32,.84))));
 return c;}
vec3 lamps(vec3 P,vec3 N,vec3 al){vec3 c=vec3(0);float u=P.x-RX(P.z),y=P.y-RY(P.z);
 if(uW==0){float k=.5+.5*cos(P.z*.2417);c+=al*mix(vec3(.35,.75,1.),vec3(1.,.55,.3),k)*(.35+.65*max(N.y,0.))*.85*ss(26.,6.,abs(u))*ss(14.,3.,y);c+=al*(vec3(1.,.1,.45)*max(0.,.5-.5*N.x)+vec3(.05,.55,1.)*max(0.,.5+.5*N.x))*.34;}
 if(uW==6){float k=.55+.45*cos(P.z*.2417);c+=al*vec3(1.,.56,.22)*k*(.35+.65*max(max(N.y,0.),abs(N.x)*.8))*1.25*ss(34.,7.,abs(u))*ss(30.,4.,y);}
 if(uW==7){float k=.8+.2*cos(P.z*.8976);c+=al*vec3(1.,.44,.12)*k*(.35+.75*max(N.y,0.)+.3*abs(N.x))*1.15;}
 if(uW==5){c+=al*vec3(1.,.24,.04)*(.35+.65*abs(N.x))*1.05*ss(60.,8.,abs(abs(u)-22.));}
 if(uW==4)c+=al*vec3(.05,.7,1.)*.35*ss(5.,0.,y);
 if(uW==8)c+=al*vec3(.08,.5,1.)*.45*ss(4.,0.,y)*ss(16.,6.,abs(u));
 return c;}
vec3 shade(vec3 al,vec3 N,vec3 P,float ao){vec3 S=normalize(uSun);float cs=1.;if(uW==4){float a=1.-abs(2.*n2(P.xz*.42+uT*.5)-1.),b=1.-abs(2.*n2(P.xz*.6-uT*.4+9.)-1.);cs=.3+3.2*pow(a*b,3.);}
 return al*(mix(uGnd,mix(uHor,uZen,.5),.5+.5*N.y)*ao+uSunC*max(0.,dot(N,S))*cs)+lamps(P,N,al);}
vec3 fogIt(vec3 c,vec3 P){vec3 d=P-uCam;float L=length(d);float f=1.-exp(-uFog*L);vec3 F=uFogC+uSunC*.10*pow(max(0.,dot(d/L,normalize(uSun))),6.);return mix(c,F,f);}
`;
const G_TERR = `
float riv(float u,float z){return u>0.?23.+6.*sin(z*.021)+3.*sin(z*.053):26.+7.*sin(z*.017+2.)+3.*sin(z*.047);}
float terr(float u,float z){float o=HW(z)-7.,au=max(0.,abs(u)-o),sg=u<0.?-1.:1.;float s=ss(8.6,14.,au);vec2 q=vec2(sg*au,z);float h=-.04;
 if(uW==0)return au>8.5?.16:-.04;
 if(uW==1){h+=s*1.5*fb2(q*.05);float e=28.+34.*n2(vec2(z*.011,sg*3.+9.));float w=ss(e,e+26.,au);float H=(16.+42.*n2(vec2(sg*5.+9.,z*.013)))*w;float k=floor(H/7.);h+=(k+ss(.5,.95,H/7.-k))*7.;return h;}
 if(uW==2){h+=s*.5*n2(q*.12)+ss(8.6,10.2,au)*.3;if(u>0.)h+=ss(12.,60.,au)*20.+max(0.,au-40.)*.45*(.5+n2(q*.012));else h-=ss(12.,70.,au)*16.;h+=ss(130.,330.,au)*190.*pow(fb2(q*.0065+3.),1.5);return h;}
 if(uW==4)return h-ss(9.8,16.,au)*3.+s*2.4*(n2(q*.045)-.45)+ss(26.,110.,au)*34.*pow(fb2(q*.018),1.6);
 if(uW==5){float d=abs(au-riv(u,z))+1.4*(n2(q*.25)-.5);h+=s*(1.9*fb2(q*.09)-.3)+ss(36.,140.,au)*60.*pow(fb2(q*.016),1.4);return mix(-2.6,h,ss(5.6,8.6,d));}
 if(uW==6){if(au<8.6)return -.04;if(u>0.)return au<13.8?.16:.16-ss(13.8,17.,au)*5.;return .16;}
 if(uW==7)return -.04;
 if(uW==8){float n=1.-abs(2.*n2(q*.06)-1.);h+=ss(9.,24.,au)*(1.6*n2(q*.09)-1.5*n*n*.8+.6)+ss(80.,300.,au)*85.*pow(fb2(q*.011),1.5);return h;}
 return h;}
`;
const G_WAVE = `
float wf(float p){return 2.*pow(.5+.5*sin(p),1.7)-1.;}
float wave(float u,float z){float a=ss(uR.x,uR.x+70.,z)*(1.-ss(uR.y-95.,uR.y-15.,z));float c=.25+.75*a;
 return -.35+c*(1.75*a*wf((z+8.*uT)*.136+.6*sin(u*.05))+.75*wf((z*.98+u*.35+7.*uT)*.21)+.36*wf((z*.9-u*.5+6.*uT)*.36)+.13*wf((u*.9+z*.4+3.*uT)*.66));}
`;
self.SH = {
  sky: [
    `#version 300 es
in vec2 aP;out vec2 v;void main(){v=aP;gl_Position=vec4(aP,.99999,1);}`,
    G_COMMON +
      `in vec2 v;out vec4 o;uniform vec3 uF,uRt,uUp;uniform vec2 uTan;` +
      G_LIGHT +
      `
float seg(float a,float c,float w){return ss(w,0.,abs(a-c));}
void main(){vec3 d=normalize(uF+uRt*v.x*uTan.x+uUp*v.y*uTan.y);d.y=abs(d.y);float y=d.y,az=atan(d.x,d.z);vec3 S=normalize(uSun);float s=max(0.,dot(d,S));vec3 c=mix(uHor,uZen,pow(y,.46));float k=1./(y+.12);vec2 q=d.xz*k;
 if(uW==0){c+=vec3(.5,.04,.28)*.22*exp(-y*6.);c*=.6+.8*fbm(q*1.1);for(int i=0;i<2;i++){float f=i==0?26.:15.;float b=floor(az*f+float(i)*40.);float h=(.05+.20*h1(uint(int(b)+900+i*50)))*(i==0?.75:1.);if(y<h){vec2 w=vec2(fract(az*f)*5.,y*120.);float l=step(.72,h2(ivec2(int(b)*7+int(w.x),int(w.y))));c=mix(vec3(.018,.012,.035),mix(vec3(1.,.6,.3),vec3(.3,.7,1.),h1(uint(int(b)+5))),l*.55*step(.25,fract(w.x))*step(.35,fract(w.y)))+uFogC*(i==0?.7:.35);}}}
 else if(uW==1||uW==3){float n=fbm(q*vec2(.9,1.5)+2.),m=fbm(q*vec2(.9,1.5)+2.+S.xz*.14);float cv=ss(.48,.68,n);float li=clamp(.5+(n-m)*4.+.4*pow(s,5.),0.,1.);vec3 lo=uW==1?vec3(.42,.24,.36):vec3(.20,.20,.27),hi=uW==1?vec3(1.35,.78,.50):vec3(1.3,.92,.62);c+=uSunC*(.10*pow(s,7.)+.35*pow(s,50.));c=mix(c,mix(lo,hi,li),cv*.85*ss(0.,.10,y));c+=uSunC*9.*ss(.9992,.9996,s);}
 else if(uW==2){float n=fbm(q*vec2(.7,1.2));c=mix(c,vec3(.80,.72,.74),ss(.45,.75,n)*.6);c+=uSunC*(.10*pow(s,6.)+.4*pow(s,80.));float r=.10+.20*pow(fbm(vec2(az*2.6+3.,1.)),1.2);if(y<r){float sn=ss(.35,.6,fbm(vec2(az*16.,y*30.)));c=mix(mix(vec3(.30,.36,.48),vec3(.86,.88,.95),sn),uFogC,.45+.4*ss(r,0.,y));}}
 else if(uW==4){float a=1.-abs(2.*n2(q*2.6+uT*.4)-1.),b=1.-abs(2.*n2(q*3.7-uT*.3)-1.);c=mix(uFogC*1.1,vec3(.05,.50,.66),pow(y,1.2))+vec3(.35,.85,1.)*pow(a*b,3.)*.8*ss(.15,.7,y);c+=vec3(.05,.25,.32)*n2(vec2(az*13.+uT*.3,1.5))*n2(vec2(az*27.-uT*.4,7.))*1.4*ss(0.,.4,y);}
 else if(uW==5){float n=fbm(q*1.3+uT*.03);c*=.45+1.1*n;float a=az-.42,h=.36-abs(a)*.85-.03*fbm(vec2(az*20.,2.));h=min(h,.335);if(y<h){float st=fbm(vec2(a/(h-y+.12)*1.6+4.,y*3.));float l=ss(.60,.68,st)*ss(.02,.2,y);c=mix(vec3(.030,.014,.014),vec3(1.,.28,.03)*2.4,l)+uFogC*.7*ss(h,0.,y);}else{float p=length(vec2(a+(y-.33)*.35,(y-.34)*.6));c+=vec3(1.,.28,.05)*exp(-length(vec2(a,(y-.34)))*18.)*2.;float sm=ss(.18,.02,abs(a+(y-.33)*.4+.06*fbm(vec2(y*14.-uT*.4,3.)))-(y-.33)*.35)*step(.33,y);c=mix(c,vec3(.05,.03,.034),sm*.85*ss(.33,.40,y));}}
 else if(uW==6){c*=.6+.9*fbm(q*1.1+uT*.05);c+=vec3(.09,.05,.02)*exp(-y*6.);float lf=pow(max(0.,sin(uT*1.7)*sin(uT*.77+1.)*sin(uT*7.)),14.);c+=vec3(.5,.6,1.)*lf*(.3+fbm(q));if(az>.08){float b=floor(az*34.);float h=.02+.10*h1(uint(int(b)+500))*ss(.08,.3,az);if(y<h){vec2 w=vec2(fract(az*34.)*4.,y*170.);c=vec3(.02,.022,.03)+vec3(1.,.72,.42)*.6*step(.62,h2(ivec2(int(b)*5+int(w.x),int(w.y))))*step(.3,fract(w.x))*step(.4,fract(w.y));}}}
 else if(uW==7)c=uFogC;
 else {c=vec3(.003,.004,.009);vec3 a=d*170.;vec3 i=floor(a);float h=h1(uint(int(i.x)+4000)*73856093u^uint(int(i.y)+4000)*19349663u^uint(int(i.z)+4000)*83492791u);vec3 f=a-i-.5;c+=step(.985,h)*exp(-dot(f,f)*14.)*2.6*(h-.98)*60.*vec3(.8,.9,1.);float mw=exp(-pow(dot(d,normalize(vec3(-.5,.55,.35))),2.)*18.);c+=mix(vec3(.16,.08,.30),vec3(.06,.2,.4),n2(d.xz*3.+5.))*mw*.5*fbm(d.xy*7.+d.z*4.+9.);
  vec3 C=normalize(vec3(.42,.32,.84))*100.;float b=dot(d,C),D=b*b-(10000.-900.);vec3 ax=normalize(vec3(.35,.86,-.36)),L=normalize(vec3(-.62,.45,-.35));float tp=1e9;if(D>0.){tp=b-sqrt(D);vec3 n=normalize(d*tp-C);float la=dot(n,ax);float tw=fbm(vec2(la*3.+n.x*2.,la*9.));c=mix(vec3(.93,.50,.22),vec3(.98,.86,.66),.5+.5*sin(la*21.+tw*4.))*clamp(dot(n,L)*1.15+.10,0.,1.);}float dn=dot(d,ax),t=dot(C,ax)/dn;if(t>0.&&t<tp){float r=length(d*t-C)/30.;if(r>1.32&&r<2.2)c=mix(c,vec3(.95,.8,.62)*.75,.8*ss(1.32,1.4,r)*ss(2.2,2.1,r)*(.35+.65*n2(vec2(r*30.,1.))));}}
 if(uW!=7&&uW!=4&&uW!=8)c=mix(c,uFogC+uSunC*.10*pow(s,6.),exp(-y*(uW==0||uW==6?16.:13.))*.85);
 o=vec4(c,1);}`,
  ],
  terr: [
    G_COMMON +
      G_TERR +
      `in vec2 aP;out vec3 vP,vN;out vec2 vU;void main(){float z=aP.y+uZ0,o=HW(z)-7.,u=aP.x+sign(aP.x)*o;float h=terr(u,z);vP=vec3(RX(z)+u,RY(z)+h,z);float e=1.4;vN=normalize(vec3(h-terr(u+e,z),e,h-terr(u,z+e)));vU=vec2(aP.x,h);gl_Position=uVP*vec4(vP-uCam,1);}`,
    G_COMMON +
      G_TERR +
      G_LIGHT +
      `in vec3 vP,vN;in vec2 vU;out vec4 o;void main(){if(vP.z<uClip.x||vP.z>uClip.y)discard;float u=vP.x-RX(vP.z),au=abs(vU.x);vec3 N=normalize(vN);vec2 q=vec2(u,vP.z);float L=length(vP-uCam);float a=fbm(q*.32),b=L<90.?n2(q*2.7):.5;vec3 al=vec3(.3),em=vec3(0);float sl=1.-N.y;float rf=0.;
 if(uW==0){al=vec3(.055,.055,.065)*(.7+.6*b);vec2 g=fract(q*.5);al*=(g.x<.03||g.y<.03)?.45:1.;rf=.25;}
 else if(uW==1){float st=n2(vec2(vU.y*.55+1.4*n2(q*.05),3.));vec3 rk=mix(vec3(.42,.125,.055),vec3(.72,.34,.16),ss(.25,.75,st))*(.7+.6*a);vec3 sd=mix(vec3(.58,.27,.13),vec3(.72,.40,.21),a)*(.92+.14*b);al=mix(sd,rk,ss(.10,.32,sl));}
 else if(uW==2){float k=ss(.30,.48,sl+.3*(a-.5));al=mix(vec3(.80,.84,.92)*(.9+.14*a),vec3(.20,.20,.22),k);al=mix(al,vec3(.07,.11,.10),ss(70.,150.,au)*ss(.42,.56,a)*(1.-k)*.8);}
 else if(uW==4){al=mix(vec3(.34,.31,.22),vec3(.50,.46,.33),a);al=mix(al,vec3(.05,.10,.08),ss(.52,.66,n2(q*.12)));}
 else if(uW==5){float d=abs(au-riv(u,vP.z))+1.4*(n2(vec2(sign(u)*au,vP.z)*.25)-.5);float lv=ss(6.8,5.6,d);al=mix(vec3(.022,.019,.02),vec3(.075,.062,.058),a)*(.6+.8*b);float cr=fbm(vec2(u*.5+n2(q*.2)*2.,vP.z*.38+uT*2.6));float hot=ss(.40,.62,cr);em=mix(vec3(.55,.045,.004),mix(vec3(1.,.22,.02),vec3(1.,.66,.2),ss(.58,.76,cr)),hot)*(.55+3.4*hot)*lv+vec3(1.,.16,.01)*.9*ss(9.6,6.8,d)*(1.-lv);}
 else if(uW==6){if(vU.y<-1.){vec3 V=normalize(vP-uCam);N=normalize(vec3((n2(q*.7+uT)-.5)*.25,1.,(n2(q*.5-uT*.8)-.5)*.25));al=vec3(.004,.012,.017);em=skyL(reflect(V,N))*(.10+.8*pow(1.-max(0.,-dot(V,N)),4.));}else{float ck=mod(floor(q.x)+floor(q.y),2.);al=mix(vec3(.12),vec3(.155,.145,.13),ck)*(.75+.5*a);rf=.2;}}
 else if(uW==8)al=mix(vec3(.15,.148,.155),vec3(.33,.32,.33),a)*(.7+.6*b);
 else al=vec3(.06,.05,.045);
 vec3 c=shade(al,N,vP,1.)+em;if(rf>0.){vec3 V=normalize(vP-uCam);c+=skyL(reflect(V,N))*rf*pow(1.-max(0.,-dot(V,N)),3.);}o=vec4(fogIt(c,vP),1);}`,
  ],
  road: [
    G_COMMON +
      `in vec2 aP;out vec3 vP;out vec2 vU;void main(){float z=aP.y+uZ0,w=HW(z);float u=aP.x*(w+.55);vP=vec3(RX(z)+u,RY(z),z);vU=vec2(u,w);gl_Position=uVP*vec4(vP-uCam,1);}`,
    G_COMMON +
      G_LIGHT +
      `in vec3 vP;in vec2 vU;out vec4 o;uniform float uWet;void main(){if(vP.z<uClip.x||vP.z>uClip.y)discard;float u=vU.x,au=abs(u),w=vU.y,z=vP.z;vec3 d=vP-uCam;float L=length(d);vec3 V=d/L;float aa=.012+L*.0022;float g=fbm(vec2(u,z*.7)*.5),f=L<40.?n2(vec2(u,z)*17.):.5;
 vec3 al=uW==1?vec3(.115,.09,.078):uW==2?vec3(.085,.09,.10):uW==7?vec3(.09,.085,.08):uW==8?vec3(.036,.038,.047):vec3(.045,.045,.052);al*=(.72+.45*g)*(.75+.5*f);
 float dirt=0.;if(uW==1)dirt=ss(.50,.78,fbm(vec2(u*.3,z*.07))+.35*ss(w-2.4,w,au));if(uW==2)dirt=ss(.50,.66,fbm(vec2(u*.5,z*.08))+.5*ss(w-2.6,w,au)-.05);if(uW==5)dirt=ss(.6,.85,g+.3*ss(w-2.,w,au));
 al=mix(al,uW==1?vec3(.55,.29,.15):uW==2?vec3(.74,.78,.86):vec3(.05,.045,.045),dirt*.85);
 float ln=max(clamp((.10-abs(au-w+.45))/aa+.5,0.,1.),clamp((.08-abs(abs(u)-w*.5+.1))/aa+.5,0.,1.)*step(.55,fract(z/10.)));ln=max(ln,clamp((.09-au)/aa+.5,0.,1.)*step(.55,fract(z/10.)));ln*=1.-dirt;vec3 em=vec3(0);
 al=mix(al,vec3(.62),ln*.8);float eg=ss(.32,.0,abs(au-w-.25));
 if(uW==0)em+=(u<0.?vec3(1.,.05,.42):vec3(.04,.7,1.))*eg*2.6;if(uW==4||uW==8)em+=vec3(.05,.65,1.)*eg*2.6;if(uW==5)em+=vec3(1.,.2,.02)*eg*(.4+n2(vec2(z*.6,1.)))*1.6;if(uW==6)al=mix(al,fract(z/2.4)<.5?vec3(.66,.42,.02):vec3(.02),eg);
 if(uW==8)em+=vec3(.75,.85,1.)*ln*.35;
 // fork: arrows and a hatched nose between the two rings
 float fk=ss(uR.y-150.,uR.y-90.,z)*step(z,uR.y);if(fk*uFork>0.){float nose=ss(uR.y-90.,uR.y-10.,z)*1.7;if(au<nose)al=mix(al,fract((z+au*2.)/4.)<.5?vec3(.9,.42,.02):vec3(.03),.9);}
 vec3 N=vec3(0,1,0);vec3 c=shade(al,N,vP,1.)+em;float fr=pow(1.-max(0.,-V.y),3.5);float pd=ss(.38,.60,fbm(vec2(u*.2+3.,z*.09)));float rf=uWet*(1.-dirt)*mix(.35,1.,pd)*(.16+.70*fr);
 if(uWet<.01){c+=skyL(reflect(V,N))*fr*.10;}
 float fg=1.-exp(-uFog*L);c=mix(c,uFogC+uSunC*.10*pow(max(0.,dot(V,normalize(uSun))),6.),fg);o=vec4(c,1.-rf*(1.-fg));}`,
  ],
  prop: [
    G_COMMON +
      `in vec3 aP,aN;in vec4 aC;in vec4 iA,iB,iC;out vec3 vP,vN,vL,vM;out vec4 vC,vT;flat out int vK;flat out vec3 vS;
 void main(){float z=iA.z,u=iA.x;if(abs(u)>7.7&&iC.w>=0.)u+=sign(u)*(HW(z)-7.);float a=iA.w+atan(RXd(z)),c=cos(a),s=sin(a);vec3 l=aP*iB.xyz;vec3 p=vec3(c*l.x+s*l.z,l.y,-s*l.x+c*l.z);vec3 n=normalize(aN/max(iB.xyz,.001));vN=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);vM=aN;
 vP=vec3(RX(z)+u,RY(z)+iA.y,z)+p;if(uMir<0.){vP.y=2.*RY(vP.z)-vP.y;vN.y=-vN.y;}vL=l;vC=aC;vT=iC;vK=int(iB.w+.5);vS=iB.xyz;gl_Position=uVP*vec4(vP-uCam,1);}`,
    G_COMMON +
      G_LIGHT +
      `in vec3 vP,vN,vL,vM;in vec4 vC,vT;flat in int vK;flat in vec3 vS;out vec4 o;
 float gl(vec2 p,int k){p=abs(p*2.-1.);if(k==0)return step(p.x,.28);if(k==1)return max(step(.62,p.x),step(p.y,.24));if(k==2)return step(abs(length(p)-.72),.24);if(k==3)return max(step(.62,p.y),step(p.x,.26));return step(abs(p.x-p.y*.6),.26);}
 void main(){if(vP.z<uClip.x||vP.z>uClip.y)discard;if(uMir<0.&&vP.y>RY(vP.z)+.02)discard;vec3 N=normalize(vN);vec3 al=vC.rgb*vT.rgb,em=al*vC.a;float ao=1.;float sd=vT.a;bool X=abs(vM.x)>.5;float a=X?vL.z:vL.x,y=vL.y;float L=length(vP-uCam);float fd=ss(260.,70.,L);
 if(vK==1){al=vec3(.03,.032,.045);if(abs(vM.y)<.5){vec2 c=vec2(a/2.3+40.,y/3.3);ivec2 i=ivec2(floor(c))+int(sd*997.)*13;vec2 f=fract(c);float h=h2(i+(X?0:71));float on=step(h,.30)*step(.16,f.x)*step(f.x,.84)*step(.24,f.y)*step(f.y,.80);vec3 wc=h1(uint(i.x*3+i.y))<.6?vec3(1.,.62,.3):vec3(.4,.72,1.);em=wc*mix(.10,on*(.3+1.1*h*3.),fd);if(y<5.){float s=floor(a/5.+40.);vec3 q=mix(vec3(1.,.15,.5),vec3(.1,.7,1.),h1(uint(int(s)+int(sd*300.))));em=q*.75*(.5+.5*n2(vec2(a*1.3,y)))*step(.07,fract(a/5.+40.))*step(1.,y)*step(y,4.6);}float eg=min(vS.x*.5-abs(vL.x),vS.z*.5-abs(vL.z));if(max(vS.x*.5-abs(vL.x),vS.z*.5-abs(vL.z))<.3||(y>vS.y-1.&&y<vS.y-.55))em=(sd<.33?vec3(1.,.08,.45):sd<.66?vec3(.05,.7,1.):vec3(1.,.45,.08))*2.6;}}
 else if(vK==2){float st=n2(vec2(a*.9,y*.22));al=vT.rgb*(.5+.5*st);if(X&&y>4.4){vec2 c=vec2(a/2.6+40.,(y-4.4)/3.4);ivec2 i=ivec2(floor(c))+int(sd*997.)*13;vec2 f=fract(c);float h=h2(i);float w=step(.2,f.x)*step(f.x,.8)*step(.26,f.y)*step(f.y,.78);al=mix(al,vec3(.02),w);em=vec3(1.,.62,.27)*w*step(h,.5)*(.35+h*1.5)*mix(.6,1.,fd);if(f.y<.10){al=vT.rgb*1.15;em=vec3(0);}}else if(X&&y>.4&&y<4.1){float s=floor(a/4.3+40.);em=(h1(uint(int(s)+int(sd*700.)))<.6?mix(vec3(1.,.62,.28),vec3(.5,.9,.95),step(.8,h1(uint(int(s)+9)))):vec3(0))*(.5+.6*n2(vec2(a*1.6,y*1.4)))*step(.09,fract(a/4.3+40.));}}
 else if(vK==3){float W=max(vS.x,vS.z);bool vt=vS.y>W;vec2 p=vt?vec2(a/W+.5,vL.y/W*.8):vec2(vL.y/vS.y,a/vS.y*.8+20.);float j=floor(p.y);vec2 f=vec2(clamp((p.x-.12)/.76,0.,1.),clamp((fract(p.y)-.1)/.8,0.,1.));float g=gl(vt?f:f.yx,int(h1(uint(int(j)+int(sd*500.)))*4.99))*step(.12,p.x)*step(p.x,.88)*step(.1,fract(p.y))*step(fract(p.y),.9);float bd=min(W*.5-abs(a),min(y,vS.y-y));em=vT.rgb*(bd<.14?2.4:.14)+mix(vT.rgb,vec3(1),.4)*g*2.2;al=vec3(0);}
 else if(vK==4){al=(y<3.4?vec3(.62,.58,.5):vec3(.24,.22,.2))*(.65+.6*n2(vec2(vP.z*.7,y*2.)));if(y>1.45&&y<1.75)al=vec3(.38,.05,.03);if(fract(vP.z/3.)<.012+L*.0004)al*=.4;em=vec3(0);}
 else if(vK==5){al=fract((vL.x+vL.y)/.9)<.5?vec3(.9,.12,.04):vec3(.85);em=al*(uW==0||uW>=4?.45:.0);}
 else if(vK==6){al*=.75+.5*n2(vP.xz*2.+vP.y*3.);if(uW==1||uW==5){al*=.6+.8*n2(vec2(vP.y*.9,sd*9.));}if(uW==2)al=mix(al,vec3(.82,.86,.94),ss(.3,.62,N.y));}
 else if(vK==7){al*=1.;if(uW==2)al=mix(al,vec3(.82,.86,.94),ss(.12,.62,N.y)*.85);ao=.4+.6*clamp(vL.y/vS.y,0.,1.);}
 else if(vK==9){em=vT.rgb*(1.4+1.2*step(.5,fract(vL.z*.25-uT*3.)));}
 vec3 c=shade(al,N,vP,ao)+em;o=vec4(fogIt(c,vP),1);}`,
  ],
  model: [
    G_COMMON +
      `in vec3 aP,aN;in vec3 aM;uniform float uS;uniform mat4 uMod;out vec3 vP,vN,vL,vLn;out vec3 vM;void main(){vL=aP*uS;vLn=aN;vP=(uMod*vec4(vL,1)).xyz;vN=mat3(uMod)*aN;if(uMir<0.){vP.y=2.*RY(vP.z)-vP.y;vN.y=-vN.y;}vM=aM;gl_Position=uVP*vec4(vP-uCam,1);}`,
    G_COMMON +
      G_LIGHT +
      `in vec3 vP,vN,vL,vLn,vM;out vec4 o;uniform vec3 uC1,uC2;uniform float uSpin,uHL,uFl;uniform int uKind;
 const float RF[16]=float[16](.800,.878,.949,1.012,1.067,1.115,1.156,1.185,1.202,1.204,1.179,1.101,.997,.878,.751,.620);const float CB[16]=float[16](.360,.423,.486,.545,.604,.656,.695,.722,.741,.755,.761,.757,.742,.711,.663,.580);
 void main(){if(vP.z<uClip.x||vP.z>uClip.y)discard;if(uMir<0.&&vP.y>RY(vP.z)+.02)discard;vec3 N=normalize(vN),V=normalize(vP-uCam);if(dot(N,V)>0.)N=-N;vec3 al=vec3(.05),em=vec3(0);float rf=0.,ao=vM.y;vec3 l=vL;float ax=abs(l.x);
 if(uKind==0){float t=clamp((l.z+2.1)/3.5*15.,0.,14.99);int i=int(t);float rr=mix(RF[i],RF[i+1],fract(t)),cw=mix(CB[i],CB[i+1],fract(t))-.42*(l.y-.84);vec3 n=normalize(vLn);rf=1.;al=uC1;bool dark=vM.x*255.>.5;
  if(l.y<.2||(l.z<-2.&&l.y<.47&&n.z<-.2)){al=vec3(.025);rf=.3;}
  else if(dark){al=vec3(.012);rf=.05;}
  else if(l.y>.87&&ax<cw+.05&&l.z<1.05&&l.z>-2.){bool g=(l.z>-.02&&n.z>.18&&ax<cw-.06&&l.y>.89&&l.y<1.15)||(abs(n.x)>.55&&l.y>.92&&l.y<rr-.08&&l.z>-1.15&&l.z<.78&&abs(l.z+.43)>.03)||(l.z<-.72&&n.y>.3&&ax<.44&&l.z>-1.64);if(g)al=vec3(.008);else if(abs(n.x)<.75&&l.z<.12&&l.z>-.74)al=vec3(.015);}
  else {if(n.y>.35||l.z<-2.){if(abs(l.x-.30)<.115||abs(l.x-.135)<.018)al=uC2;}else if(ax>.7){float s=l.y-(.36+.10*(l.z+1.));if(abs(s)<.035&&l.z<.92&&l.z>-.86)al=uC2;}}
  if(l.z<-2.02&&l.y>.62&&l.y<.79){al=vec3(.01);rf=.1;em=vec3(1.,.035,.02)*(ss(.030,.016,abs(l.y-.715))*3.4)*(1.+uFl);}
  if(l.z>1.55&&ax>.44&&l.y>.42){float a=ax-.66,b=(l.z-1.93)+.75*a;if(max(abs(a)-.185,abs(b)-.105)<0.){al=vec3(.01);em=vec3(.85,.93,1.)*(ss(.035,.02,abs(b))*step(abs(a),.15))*(1.2+4.*uHL);}}}
 else if(uKind==1){float r=length(l.yz),an=atan(l.y,l.z);if(r>.262){al=vec3(.022);}else{float sp=.5+.5*cos(an*5.);al=vec3(.34)*(.25+.55*ss(.35,.65,sp)*ss(.05,.14,r)+.6*ss(.225,.25,r)+.4*ss(.10,.05,r));rf=.25;}ao=.8;}
 else if(uKind==2){int m=int(vM.x*255.+.5);if(m==10){al=vec3(.80,.80,.76);if(l.y<-.06)al=vec3(.03);else if(vLn.y>.2){if(l.z<.25)al=vec3(.06);else if(abs(l.x)<.07)al=vec3(.85,.16,.05);}else if(l.z>-.2&&l.z<.75&&fract(l.z*2.2)<.5)al=vec3(.85,.16,.05);rf=.5;}else if(m==12)al=vec3(.035);else if(m==13)al=vec3(.022,.026,.034);else if(m==14)al=vec3(.12,.40,.44);else if(m==15)al=vec3(.42,.23,.14);else if(m==16){al=vec3(.85,.16,.05);rf=.6;}
  else {float v=vM.y,u=vM.z,g=v+.34*u;bool f=false;al=vec3(.80);if(u<.10)al=vec3(.02,.045,.10);else if(g>1.02)al=vec3(.88,.16,.06);else if(g>.93)al=vec3(.95,.55,.05);else if(g>.5)f=true;else if(g>.42)al=vec3(.88,.16,.06);else al=vec3(.02,.045,.10);float bt=9.;for(int i=0;i<6;i++){float q=i==0?.10:i==1?.27:i==2?.43:i==3?.60:i==4?.76:.90;bt=min(bt,abs(v-q-.018*u)*4.15);}if(bt<.02)al=vec3(.03);em=al*uSunC*max(0.,-dot(N,normalize(uSun)))*.32;if(f)em+=skyL(V)*.25;}ao=1.;}
 vec3 c=shade(al,N,vP,ao)+em;if(rf>0.){vec3 R=reflect(V,N);float fr=.05+.8*pow(1.-max(0.,-dot(V,N)),4.);vec3 e=R.y>0.?skyL(R):mix(uHor,uGnd,.8);c+=e*fr*rf*mix(.4,1.,ao);vec3 H=normalize(normalize(uSun)-V);c+=uSunC*pow(max(0.,dot(N,H)),120.)*rf*.9;}
 o=vec4(fogIt(c,vP),1);}`,
  ],
  sea: [
    G_COMMON +
      G_WAVE +
      `in vec2 aP;out vec3 vP,vN;out float vH;void main(){float z=aP.y+uZ0,u=aP.x;float h=wave(u,z);vP=vec3(RX(z)+u,RY(z)+h,z);float e=.7;vN=normalize(vec3(h-wave(u+e,z),e,h-wave(u,z+e)));vH=h;gl_Position=uVP*vec4(vP-uCam,1);}`,
    G_COMMON +
      G_LIGHT +
      `in vec3 vP,vN;in float vH;out vec4 o;void main(){if(vP.z<uClip.x||vP.z>uClip.y)discard;vec3 d=vP-uCam;float L=length(d);vec3 V=d/L;vec2 q=vec2(vP.x-RX(vP.z),vP.z);float f=ss(120.,10.,L);vec2 g=(vec2(n2(q*1.1+uT*vec2(.3,1.)),n2(q*1.1+uT*vec2(-.4,.8)+31.))-.5)*.42+(vec2(n2(q*3.1+uT),n2(q*3.1-uT+9.))-.5)*.34*f;vec3 N=normalize(normalize(vN)+vec3(g.x,0,g.y));if(dot(N,V)>-.03)N=normalize(N-V*(dot(N,V)+.03));
 vec3 S=normalize(uSun);float cr=ss(-.2,2.6,vH);float bk=pow(max(0.,dot(V,normalize(vec3(S.x,.05,S.z)))),2.);vec3 al=mix(vec3(.004,.035,.05),vec3(.012,.12,.125),cr);vec3 em=vec3(.012,.30,.27)*cr*(1.-N.y)*(1.2+3.2*bk);float fo=ss(1.25,2.5,vH+1.5*(fbm(q*.8)-.5))*.95;fo=max(fo,ss(.66,.82,fbm(vec2(q.x*.8,q.y*.16)))*.35);float tx=fbm(q*2.3+3.);fo*=ss(1.-fo,1.25-fo*.5,tx+.35);
 vec3 c=shade(al,N,vP,1.)+em;vec3 R=reflect(V,N);float fr=.03+.90*pow(1.-max(0.,-dot(V,N)),4.5);c+=skyL(R)*fr;vec3 H=normalize(S-V);c+=uSunC*pow(max(0.,dot(N,H)),180.)*2.2;c=mix(c,shade(vec3(.82,.86,.88),N,vP,1.)+vec3(.05),clamp(fo,0.,1.));o=vec4(fogIt(c,vP),1);}`,
  ],
  flat: [
    G_COMMON +
      `in vec3 aP;uniform vec4 uAt;uniform float uRad;out vec2 v;void main(){v=aP.xy;float z=uAt.z;vec3 P=vec3(RX(z)+uAt.x+aP.x*uRad,RY(z)+uAt.y+aP.y*uRad,z);gl_Position=uVP*vec4(P-uCam,1);}`,
    G_COMMON +
      `in vec2 v;out vec4 o;uniform vec4 uCol;void main(){float r=length(v);o=uCol*(uCol.a<0.?0.:1.);if(uCol.a>0.){float e=pow(r,9.);float sw=n2(vec2(atan(v.y,v.x)*4.+uT*2.,r*5.-uT*3.));o=vec4(uCol.rgb*(e*(1.2+1.6*sw)+.02),0.);}}`,
  ],
  pts: [
    G_COMMON +
      `in vec4 aP;in vec4 aC;uniform float uPx;out vec4 vC;void main(){vC=aC;gl_Position=uVP*vec4(aP.xyz-uCam,1);gl_PointSize=min(420.,aP.w*uPx/max(.3,gl_Position.w));}`,
    G_COMMON +
      `in vec4 vC;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;float a=(1.-r)*(1.-r);if(vC.a>0.)o=vec4(vC.rgb*vC.a*a,vC.a*a);else o=vec4(vC.rgb*(a*.35+.5*exp(-r*14.)),0.);}`,
  ],
  rain: [
    G_COMMON +
      `in vec2 aP;uniform vec3 uBox,uVel;uniform float uLen;out float vA;void main(){int i=int(aP.x);vec3 h=vec3(h1(uint(i*3+1)),h1(uint(i*3+2)),h1(uint(i*3+3)))*uBox;vec3 a=uCam-uBox*vec3(.5,.45,.12);vec3 p=a+mod(h+uVel*uT-a,uBox);vec3 q=p-uVel*uLen*aP.y-vec3(0,0,-1)*uLen*aP.y*uClip.y;vA=(1.-aP.y)*ss(.8,4.,p.z-uCam.z);gl_Position=uVP*vec4(q-uCam,1);}`,
    G_COMMON +
      `in float vA;out vec4 o;uniform vec4 uCol;void main(){o=vec4(uCol.rgb*uCol.a*vA,uCol.a*vA*.6);}`,
  ],
  bright: [
    `#version 300 es
in vec2 aP;out vec2 v;void main(){v=aP*.5+.5;gl_Position=vec4(aP,0,1);}`,
    `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uTex;uniform vec2 uD;uniform float uM;void main(){vec3 c=vec3(0);if(uM>.5){for(int i=0;i<4;i++){vec3 t=texture(uTex,v+uD*(vec2(i&1,i>>1)*2.-1.)).rgb;float m=max(t.r,max(t.g,t.b));c+=t*smoothstep(.75,1.8,m)*min(1.,5./max(m,.01));}c*=.25;}else{float w=0.;for(int i=-6;i<=6;i++){float g=exp(-float(i*i)/14.);c+=texture(uTex,v+uD*float(i)).rgb*g;w+=g;}c/=w;}o=vec4(c,1);}`,
  ],
  post: [
    `#version 300 es
in vec2 aP;out vec2 v;void main(){v=aP*.5+.5;gl_Position=vec4(aP,0,1);}`,
    `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uTex,uB1,uB2;uniform float uBl,uFade,uExp;uniform vec4 uFlash;uniform vec2 uCtr;void main(){vec2 d=v-uCtr;vec3 c=texture(uTex,v).rgb;if(uBl>.001){float a=uBl*smoothstep(.12,.7,length(d));for(int i=1;i<6;i++)c+=texture(uTex,v-d*a*float(i)*.2).rgb;c/=6.;}c+=texture(uB1,v).rgb*.55+texture(uB2,v).rgb*.55;c*=uExp;c+=uFlash.rgb*uFlash.a;vec2 q=v-.5;c*=1.-.55*smoothstep(.35,.85,length(q));c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);float l=dot(c,vec3(.21,.72,.07));c=mix(vec3(l),c,1.12);o=vec4(pow(c,vec3(1./2.2))*uFade,1);}`,
  ],
};
