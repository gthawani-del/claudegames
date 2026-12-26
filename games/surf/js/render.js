// WebGL 2 renderer. Wave, water, sky and grading ported from surf/scene.cpp and engine/film.h.
self.Render = (() => {
  const { sin, cos, abs, max, min, exp, PI, floor, tan } = Math,
    { ss, mix, clamp } = Wave,
    { add, sub, cross, norm, dot, len, lerp } = Models;

  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec3 uCam, uSun; uniform float uT, uPost; uniform sampler2D uNoise;
const vec3 SUNC=vec3(5.,3.35,1.95), ZEN=vec3(.105,.155,.235), HOR=vec3(.52,.45,.40), GND=vec3(.03,.06,.07), FOGC=vec3(.56,.46,.38);
float ss(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
`;
  // The same wave as wave.js
  const SEA = `
uniform vec4 uG[10]; uniform vec2 uA[10]; uniform vec4 uW; uniform vec3 uBZ; uniform float uCX;
float h2(ivec2 p){uint x=(uint(p.x)*73856093u)^(uint(p.y)*19349663u);x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return float(x>>8)/16777216.;}
float n2(vec2 p){vec2 f=floor(p);ivec2 i=ivec2(f);p-=f;p=p*p*(3.-2.*p);return mix(mix(h2(i),h2(i+ivec2(1,0)),p.x),mix(h2(i+ivec2(0,1)),h2(i+ivec2(1)),p.x),p.y);}
float fbm3(vec2 p){float s=0.,a=.5;for(int i=0;i<3;i++){s+=a*n2(p);a*=.5;p=vec2(1.6*p.x+1.2*p.y+3.1,-1.2*p.x+1.6*p.y+7.7);}return s/.875;}
float crestX(float z,float cx){return cx+3.5*sin(z*.021+uW.y)+1.2*sin(z*.063+uW.z);}
float ridgeFoam(float u,float d,float rid){float br=ss(1.5,-12.,d),col=ss(-19.,-47.,d);
  return max(col*ss(24.,8.,u)*ss(-16.,-2.,u)*1.1,br*ss(.86,.985,rid)*1.05);}
float ridAt(float u){float q=u/(u>0.?8.2:17.);return exp(-q*q);}
vec4 sea(vec2 r,float gap){
  float u=r.x-crestX(r.y,uCX),d=r.y-uBZ.x,rid=ridAt(u),calm=1.-.6*exp(-u*u/900.);
  vec3 p=vec3(r.x,0.,r.y);float jx=1.,jz=1.,jc=0.;
  for(int i=0;i<10;i++){vec4 g=uG[i];float ph=g.z*dot(g.xy,r)-g.w*uT+uA[i].y,sn=sin(ph),cs=cos(ph);
    float A=uA[i].x*(i<4?calm:1.)*ss(1.,3.,6.2832/(g.z*gap*2.)),k=g.z*A*.8*cs;
    p.xz-=.8*A*g.xy*sn;p.y+=A*cs;jx-=k*g.x*g.x;jz-=k*g.y*g.y;jc-=k*g.x*g.y;}
  float br=ss(1.5,-12.,d),col=ss(-19.,-47.,d),open=br*(1.-col),cr=ss(.62,1.,rid),lip=cr*cr*uW.x/7.;
  float along=(.86+.14*sin(r.y*.045+uW.w))*mix(1.,.62,ss(26.,85.,d)),q=(u-15.)/9.;
  p.y+=uW.x*along*rid*(1.-.45*col)-.1*uW.x*exp(-q*q);
  p.x+=(1.1+4.6*open)*lip;p.y-=1.9*open*lip*ss(-1.5,3.,u);
  float tb=max(col*ss(26.,2.,u)*ss(-9.,0.,u),br*ss(.9,1.,rid)*.5);
  if(tb>0.){p.y+=tb*(fbm3(vec2(r.x*.55-uT*.8,r.y*.55))-.35)*2.8;p.x+=tb*(fbm3(vec2(r.x*.6+9.,r.y*.6+uT))-.5)*2.2;}
  float f=ridgeFoam(u,d,rid);
  // foam the crest left behind a moment ago
  for(int i=0;i<2;i++){float dt=i==0?.6:1.3,U=r.x-crestX(r.y,uCX-6.2*dt);f=max(f,ridgeFoam(U,r.y-(i==0?uBZ.y:uBZ.z),ridAt(U))*exp(-dt*.75));}
  f=max(f,.62*ss(.965,1.,rid)*(.4+.9*n2(vec2(r.y*.35,uT*.7))));
  return vec4(p,max(f,ss(.6,.2,jx*jz-jc*jc)));}
`;
  const LOOK = `
vec4 nz(vec2 p){return texture(uNoise,p);}
vec3 sky(vec3 d,bool fine){float y=max(d.y,0.),s=max(0.,dot(d,uSun));vec3 c=mix(HOR,ZEN,pow(y,.42));float hz=exp(-y*9.);
  c+=vec3(1.,.55,.24)*(.55*pow(s,7.)+.9*pow(s,60.))+vec3(.55,.27,.12)*(hz*pow(s,3.)*.8);
  vec2 q=vec2(d.x*.55,d.z*.8)/((y+.09)*16.)+vec2(uT*.0006,0.);float n=nz(q).r;
  float cv=ss(.44,.66,n),li=clamp(.42+(n-nz(q+uSun.xz*.0065).r)*4.5+.55*pow(s,5.),0.,1.);
  c=mix(c,mix(vec3(.085,.095,.125),vec3(1.25,.8,.5),li*li),cv*.86*ss(0.,.07,y));
  if(fine)c+=vec3(5.,3.4,2.)*10.*ss(.9994,.99975,s)*(1.-cv*.75);return c;}
vec3 aces(vec3 v){return clamp(v*(2.51*v+.03)/(v*(2.43*v+.59)+.14),0.,1.);}
vec3 grade(vec3 a){a=aces(a*.92);a=mix(vec3(dot(a,vec3(.2126,.7152,.0722))),a,1.1);a+=(a*a*(3.-2.*a)-a)*.22;return pow(max(a,0.),vec3(1./2.2));}
vec4 done(vec3 c,float a){c*=.92;return vec4(uPost>.5?min(c,vec3(60.)):grade(c),a);}
vec3 fog(vec3 c,float t){return mix(c,FOGC,1.-exp(-.003*t));}
float ggx(vec3 n,vec3 v,vec3 l,float a){vec3 h=normalize(v+l);float nh=max(0.,dot(n,h)),nv=max(.05,dot(n,v)),nl=max(0.,dot(n,l));a*=a;float a2=a*a,d=nh*nh*(a2-1.)+1.,k=a*.5+.05;return nl*a2/(3.14159*d*d)*.25/((nv*(1.-k)+k)*(nl*(1.-k)+k));}
`;
  const PROJ = `
uniform mat3 uView; uniform vec2 uLens;
vec4 proj(vec3 p){vec3 d=(p-uCam)*uView;return vec4(d.xy*uLens,d.z*1.00006-.30001,d.z);}
`;
  const FOAM = `
float foamTex(vec2 p){vec2 w=vec2(p.x*.8+p.y*.6,p.y*.8-p.x*.6);
  return .3*nz(p*.144).r+.16*nz(w*.061).r+.38*nz(p*.18+.4).g+.16*nz(w*1.1).a;}
`;
  const FS_TRI = `out vec2 vP;void main(){vP=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(vP,1.,1.);}`;

  const SRC = {
    sky: [
      HEAD + 'uniform mat3 uView;uniform vec2 uLens;' + FS_TRI,
      HEAD +
        LOOK +
        `in vec2 vP;out vec4 o;uniform mat3 uView;uniform vec2 uLens;
void main(){vec3 d=normalize(uView*vec3(vP/uLens,1.));vec3 c=sky(d,true);c=mix(c,FOGC,ss(.035,-.01,d.y)*.8);o=done(c,1.);}`,
    ],
    sea: [
      HEAD +
        SEA +
        PROJ +
        `layout(location=0) in vec3 aO; uniform vec2 uMid; out vec3 vP; out vec3 vN; out float vF;
void main(){vec2 r=uMid+aO.xy;float g=max(aO.z,.2),e=max(.25,g);vec4 a=sea(r,g);
  vec3 dx=sea(r+vec2(e,0.),g).xyz-a.xyz,dz=sea(r+vec2(0.,e),g).xyz-a.xyz;
  vN=normalize(cross(dz,dx));vP=a.xyz;vF=a.w;gl_Position=proj(a.xyz);}`,
      HEAD +
        LOOK +
        FOAM +
        `in vec3 vP;in vec3 vN;in float vF;out vec4 o;uniform vec4 uRider;uniform vec2 uRdir;uniform vec4 uRip[RIP];uniform float uPix;
void main(){vec3 rd=vP-uCam;float t=length(rd);rd/=t;vec3 V=-rd,N=normalize(vN);if(dot(N,V)<0.&&N.y<.2)N=-N;vec3 N0=N;
  float fw=t*uPix/max(.12,abs(dot(N,V))),lost=0.;vec2 p=vP.xz,g=vec2(0.);vec2 wp=(nz(p*.021+uT*.004).rb-.5)*2.4;float mod_=.35+1.3*nz(p*.03-uT*.006).b;
  for(int i=0;i<RIP;i++){vec4 q=uRip[i];float L=6.2832/q.z,fd=ss(L*.6,L*.18,fw);lost+=q.w*q.w*(1.-fd);if(fd<.01)continue;
    float c=cos(q.z*dot(q.xy,p+wp)-sqrt(9.81*q.z)*uT+float(i)*2.4);c=c>0.?c*c:c*.6;g+=q.xy*q.w*fd*mod_*c;}
  N=normalize(N-vec3(g.x,0.,g.y));float nv=dot(N,V);if(nv<.03)N=normalize(N+V*(.03-nv));
  float cr=ss(.6,6.8,vP.y),bk=pow(max(0.,dot(rd,normalize(vec3(uSun.x,.05,uSun.z)))),2.2),up=max(0.,1.-abs(N0.y));
  float thin=cr*(.25+.95*ss(.18,.75,up));
  vec3 al=mix(vec3(.0035,.022,.033),vec3(.01,.085,.09),cr*.7),em=vec3(.01,.26,.225)*(thin*(.18+1.25*bk))+vec3(.0015,.02,.026);
  float ro=clamp(.11+sqrt(lost)*1.15,.11,.34),refl=1.;
  float streak=ss(.60,.78,nz(vec2(p.x*.0125+p.y*.006,p.y*.106-p.x*.031)).r)*.30,am=max(vF,streak);
  float tx=foamTex(p),cv=max(ss(1.-am*.93,1.16-am*.8,tx+.1),ss(.93,1.1,vF)*.92);
  if(cv>.01){float e=.06+fw;vec3 fn=normalize(N+vec3(tx-foamTex(p+vec2(e,0.)),0.,tx-foamTex(p+vec2(0.,e)))*(.13/e));N=normalize(mix(N,fn,cv));
    al=mix(al,vec3(.8,.84,.86)*(.72+.45*tx),cv);em=em*(1.-cv*.85)+vec3(.16,.17,.15)*(cv*bk*.45);refl=1.-cv*.94;ro=mix(ro,.8,cv);}
  // contact shadow under the board
  vec2 rp=p-uRider.xz;vec2 b=vec2(dot(rp,vec2(uRdir.y,-uRdir.x)),dot(rp,uRdir));float sh=uRider.w*exp(-dot(b*b,vec2(5.,.9)));
  vec3 c=em+al*mix(GND,mix(HOR,ZEN,.55),.5+.5*N.y)*(1.-.6*sh);float nl=max(0.,dot(N,uSun));
  c+=SUNC*(al*nl+.022*2.4*min(18.,ggx(N,V,uSun,ro)))*(1.-.8*sh);
  float fr=(.022+.978*pow(1.-max(0.,dot(N,V)),5.)*.85)*refl;vec3 R=reflect(rd,N);R.y=abs(R.y);
  c+=fr*sky(normalize(R),false)*(1.-.75*sh);o=done(fog(c,t),1.);}`,
    ],
    solid: [
      HEAD +
        PROJ +
        `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in uvec4 aI;layout(location=3) in vec4 aW;layout(location=4) in float aM;
uniform mat4 uB[BONES];uniform mat4 uM;uniform float uSkin,uFlip;out vec3 vP,vN,vL;flat out float vS;out float vM;
void main(){vec3 p=aP,n=aN;if(uSkin>.5){mat4 b=uB[aI.x]*aW.x+uB[aI.y]*aW.y+uB[aI.z]*aW.z+uB[aI.w]*aW.w;p=(b*vec4(p,1.)).xyz;n=mat3(b)*n;p.x*=uFlip;n.x*=uFlip;}
  vL=aP;vM=aM;vS=uSkin;vec4 q=uM*vec4(p,1.);vP=q.xyz;vN=mat3(uM)*n;gl_Position=proj(vP);}`,
      HEAD +
        LOOK +
        `in vec3 vP,vN,vL;flat in float vS;in float vM;out vec4 o;
void main(){vec3 rd=vP-uCam;float t=length(rd);rd/=t;vec3 V=-rd,N=normalize(vN);if(dot(N,V)<0.)N=-N;vec3 al;float ro=.45,rf=.35;
  if(vS>.5){int m=int(vM+.5);al=m==2?vec3(.10,.30,.33):m==3?vec3(.36,.19,.115):m==4?vec3(.035,.018,.01):vec3(.013,.016,.021);rf=m==1?.35:.15;}
  else{bool top=vL.y>.0;float x=vL.x,z=vL.z;al=vec3(.82,.82,.78);rf=.8;ro=.25;
    if(top&&z<-.42){al=vec3(.05,.055,.06);rf=.12;}else if(abs(x+.1*(z-.3))<.035)al=vec3(.8,.115,.045);
    else if(z>.62&&z<.8)al=vec3(.012,.03,.075);if(vL.y<-.045)al=vec3(.02);}
  vec3 c=al*mix(GND*2.2,mix(HOR,ZEN,.4)*1.25,.5+.5*N.y)+SUNC*(al*max(0.,dot(N,uSun))+.096*min(12.,ggx(N,V,uSun,ro)));
  float f=1.-max(0.,dot(N,V));vec3 R=reflect(rd,N);c+=(.04+.8*pow(f,5.))*rf*(R.y>0.?sky(R,false):GND*2.);
  c+=vec3(1.,.62,.36)*pow(f,3.)*.22*max(0.,dot(rd,uSun));o=done(fog(c,t),1.);}`,
    ],
    wake: [
      HEAD +
        SEA +
        PROJ +
        `layout(location=0) in vec4 aR;layout(location=1) in float aA;out vec3 vP;out vec2 vS;out float vA;
void main(){vec3 p=sea(aR.xy,.2).xyz;p.y+=.05;vP=p;vS=aR.zw;vA=aA;vec4 q=proj(p);q.z-=.012*q.w/(q.w+1.)+.004;gl_Position=q;}`,
      HEAD +
        LOOK +
        FOAM +
        `in vec3 vP;in vec2 vS;in float vA;out vec4 o;
void main(){float x=abs(vS.x+(nz(vP.xz*.07).r-.5)*.5),core=exp(-x*x*9.),edge=exp(-pow((x-.66)/.2,2.)),am=(.8*core+.5*edge)*vA;
  float tx=foamTex(vP.xz*1.6),a=ss(1.-am*.93,1.16-am*.8,tx+.12)*ss(1.,.75,abs(vS.x))*.85;vec3 rd=normalize(vP-uCam);float bk=pow(max(0.,dot(rd,uSun)),2.);
  vec3 c=vec3(.8,.84,.86)*(.7+.45*tx)*(mix(HOR,ZEN,.55)+SUNC*.18)+vec3(.2,.19,.16)*bk;o=done(fog(c,length(vP-uCam)),a);}`,
    ],
    puff: [
      HEAD +
        PROJ +
        `layout(location=0) in vec4 aP;layout(location=1) in vec4 aQ;out vec2 vU;out vec4 vQ;out float vD;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vU=c;vQ=aQ;vec3 r=uView[0],u=uView[1];float s=sin(aQ.y),k=cos(aQ.y);
  vec3 p=aP.xyz+(r*(c.x*k-c.y*s)+u*(c.x*s+c.y*k))*aP.w;vD=length(aP.xyz-uCam);gl_Position=proj(p);
  // sit the whole sprite in front of the water it rises from, or the surface slices it
  float w=max(gl_Position.w-aP.w*1.3-.3,.35);gl_Position.z=(w*1.00006-.30001)/w*gl_Position.w;}`,
      HEAD +
        LOOK +
        `in vec2 vU;in vec4 vQ;in float vD;out vec4 o;uniform vec3 uFwd;
void main(){float r=length(vU);if(r>1.)discard;float n=nz(vU*.17+vQ.z).r,a;
  if(vQ.w>.5)a=ss(1.,.3,r);else{float m=nz(vU*.09-vQ.z*3.).g;a=ss(.95,.1,r+1.5*(n-.45)+.5*(m-.6))*ss(1.,.7,r)*(.35+1.1*n);}
  float bk=pow(max(0.,dot(uFwd,uSun)),2.);vec3 c=(vec3(.40,.43,.46)+vec3(.95,.68,.44)*(.35+.95*bk))*(.86+.22*vU.y);
  o=done(fog(c,vD),clamp(a*vQ.x*ss(.6,2.4,vD)*1.4,0.,1.));}`,
    ],
    down: [
      HEAD + FS_TRI,
      HEAD +
        `in vec2 vP;out vec4 o;uniform sampler2D uTex;uniform vec4 uK;
void main(){vec2 u=vP*.5+.5;vec3 s=vec3(0.);for(int i=0;i<4;i++){vec3 c=texture(uTex,u+uK.xy*(vec2(i&1,i>>1)*2.-1.)).rgb;
  float m=max(c.x,max(c.y,c.z));s+=uK.z>.5?c*ss(.85,2.6,m)*min(1.,9./max(m,1e-3)):c;}o=vec4(s*.25,1.);}`,
    ],
    blur: [
      HEAD + FS_TRI,
      HEAD +
        `in vec2 vP;out vec4 o;uniform sampler2D uTex;uniform vec4 uK;
void main(){vec2 u=vP*.5+.5;vec3 s=texture(uTex,u).rgb*.2;float w=.2;for(int i=1;i<7;i++){float k=.2*exp(-float(i*i)*.09);s+=(texture(uTex,u+uK.xy*float(i)*1.5).rgb+texture(uTex,u-uK.xy*float(i)*1.5).rgb)*k;w+=2.*k;}o=vec4(s/w,1.);}`,
    ],
    post: [
      HEAD + FS_TRI,
      HEAD +
        LOOK +
        `in vec2 vP;out vec4 o;uniform sampler2D uTex,uB1,uB2;
void main(){vec2 u=vP*.5+.5,q=vP*.5,ca=q*dot(q,q)*.0064;vec3 a=vec3(texture(uTex,u+ca).r,texture(uTex,u).g,texture(uTex,u-ca).b);
  a+=texture(uB1,u).rgb*.26+texture(uB2,u).rgb*.3;a*=1.-.5*ss(.34,.85,length(q*vec2(.9,1.)));a=grade(a);
  a+=(fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.018;o=vec4(a,1.);}`,
    ],
  };

  const TIERS = {
    low: { dpr: 1, ring: 66, grow: 1.075, gap: 0.3, rip: 6, puffs: 260, post: false },
    high: { dpr: 2, ring: 112, grow: 1.041, gap: 0.2, rip: 12, puffs: 800, post: true },
  };
  const WAKE = 44,
    ACROSS = 5;

  function create(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;
    const mdl = Models.build(),
      BONES = mdl.rider.n;
    const hdr =
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    let tier = TIERS.low,
      name = '',
      P = {},
      grid,
      targets = null,
      W = 0,
      H = 0;

    const compile = (key) => {
      const p = gl.createProgram();
      SRC[key].forEach((s, i) => {
        const sh = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
        gl.shaderSource(sh, s.replace(/\bRIP\b/g, tier.rip).replace(/\bBONES\b/g, BONES));
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost())
          throw Error(key + (i ? ' fragment: ' : ' vertex: ') + gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      });
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
        throw Error(key + ' link: ' + gl.getProgramInfoLog(p));
      const u = {};
      for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
        const n = gl.getActiveUniform(p, i).name;
        u[n.replace('[0]', '')] = gl.getUniformLocation(p, n);
      }
      return { p, u };
    };
    const buf = (d, type = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => {
      const b = gl.createBuffer();
      gl.bindBuffer(type, b);
      gl.bufferData(type, d, use);
      return b;
    };
    const attr = (i, n, d, use) => {
      const b = buf(d, gl.ARRAY_BUFFER, use);
      gl.enableVertexAttribArray(i);
      if (d instanceof Uint8Array) gl.vertexAttribIPointer(i, n, gl.UNSIGNED_BYTE, 0, 0);
      else gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0);
      return b;
    };
    const vao = (f) => {
      const v = gl.createVertexArray();
      gl.bindVertexArray(v);
      const r = f() || {};
      gl.bindVertexArray(null);
      return { v, ...r };
    };

    // Tiling noise: r clouds and foam, g foam ridges, b soft, a fine
    const noise = gl.createTexture();
    {
      const S = 256,
        d = new Uint8Array(S * S * 4);
      const n = (x, y, p, s) => {
        const i = floor(x),
          j = floor(y),
          h = (a, b) =>
            Wave.h1((((a % p) + p) % p) * 7919 + (((b % p) + p) % p) * 104729 + s * 611953);
        x -= i;
        y -= j;
        x = x * x * (3 - 2 * x);
        y = y * y * (3 - 2 * y);
        return mix(mix(h(i, j), h(i + 1, j), x), mix(h(i, j + 1), h(i + 1, j + 1), x), y);
      };
      const f = (x, y, p, o, s) => {
        let v = 0,
          a = 0.5,
          t = 0;
        for (let i = 0; i < o; i++, a /= 2, p *= 2) {
          v += a * n(x * p, y * p, p, s + i);
          t += a;
        }
        return v / t;
      };
      for (let j = 0; j < S; j++)
        for (let i = 0; i < S; i++) {
          const x = i / S,
            y = j / S,
            k = (j * S + i) * 4;
          d[k] = 255 * f(x, y, 8, 5, 1);
          d[k + 1] = 255 * (1 - abs(2 * f(x, y, 12, 4, 9) - 1));
          d[k + 2] = 255 * f(x, y, 6, 2, 20);
          d[k + 3] = 255 * f(x, y, 24, 3, 30);
        }
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }

    const empty = vao(() => {}),
      board = vao(() => {
        attr(0, 3, new Float32Array(mdl.board.P));
        attr(1, 3, new Float32Array(mdl.board.N));
        buf(new Uint32Array(mdl.board.T), gl.ELEMENT_ARRAY_BUFFER);
        return { n: mdl.board.T.length };
      }),
      rider = vao(() => {
        attr(0, 3, new Float32Array(mdl.rider.P));
        attr(1, 3, new Float32Array(mdl.rider.N));
        attr(2, 4, mdl.rider.ids);
        attr(3, 4, mdl.rider.wts);
        attr(4, 1, mdl.rider.mat);
        buf(new Uint32Array(mdl.rider.T), gl.ELEMENT_ARRAY_BUFFER);
        return { n: mdl.rider.T.length };
      });
    const wakeP = new Float32Array(WAKE * ACROSS * 4),
      wakeA = new Float32Array(WAKE * ACROSS),
      wake = vao(() => {
        const a = attr(0, 4, wakeP, gl.DYNAMIC_DRAW),
          b = attr(1, 1, wakeA, gl.DYNAMIC_DRAW),
          t = [];
        for (let i = 0; i < WAKE - 1; i++)
          for (let j = 0; j < ACROSS - 1; j++) {
            const k = i * ACROSS + j;
            t.push(k, k + 1, k + ACROSS, k + 1, k + ACROSS + 1, k + ACROSS);
          }
        buf(new Uint16Array(t), gl.ELEMENT_ARRAY_BUFFER);
        return { a, b };
      });
    const MAXP = TIERS.high.puffs,
      puffP = new Float32Array(MAXP * 4),
      puffQ = new Float32Array(MAXP * 4),
      puff = vao(() => {
        const a = attr(0, 4, puffP, gl.DYNAMIC_DRAW);
        gl.vertexAttribDivisor(0, 1);
        const b = attr(1, 4, puffQ, gl.DYNAMIC_DRAW);
        gl.vertexAttribDivisor(1, 1);
        return { a, b };
      });
    gl.vertexAttribI4ui(2, 0, 0, 0, 0); // the board has no bones; the shader still needs an integer here
    const skin = new Float32Array(16 * BONES);

    function makeGrid() {
      if (grid) {
        gl.deleteVertexArray(grid.v);
        grid.bufs.forEach((b) => gl.deleteBuffer(b));
      }
      const m = tier.ring,
        N = 2 * m + 1,
        o = new Float32Array(N),
        s = new Float32Array(N);
      let x = 0,
        d = tier.gap;
      s[m] = d;
      for (let i = 1; i <= m; i++) {
        x += d;
        if (i > m - 4) x += 700; // the last rings run out to the horizon
        o[m + i] = x;
        o[m - i] = -x;
        s[m + i] = s[m - i] = i > m - 4 ? 900 : d;
        d *= tier.grow;
      }
      const v = new Float32Array(N * N * 3),
        t = new Uint32Array((N - 1) * (N - 1) * 6);
      let k = 0;
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          v[k++] = o[i];
          v[k++] = o[j];
          v[k++] = max(s[i], s[j]);
        }
      k = 0;
      for (let j = 0; j < N - 1; j++)
        for (let i = 0; i < N - 1; i++) {
          const a = j * N + i;
          t.set([a, a + N, a + N + 1, a, a + N + 1, a + 1], k);
          k += 6;
        }
      grid = vao(() => {
        const a = attr(0, 3, v),
          b = buf(t, gl.ELEMENT_ARRAY_BUFFER);
        return { bufs: [a, b], n: t.length };
      });
    }

    const tex = (w, h) => {
      const t = gl.createTexture(),
        f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w, h };
    };
    function freeTargets() {
      if (!targets) return;
      for (const q of targets.all) {
        gl.deleteTexture(q.t);
        gl.deleteFramebuffer(q.f);
      }
      gl.deleteFramebuffer(targets.ms);
      targets.rb.forEach((r) => gl.deleteRenderbuffer(r));
      targets = null;
    }
    function makeTargets() {
      freeTargets();
      if (!tier.post || !hdr) return;
      const n = min(4, gl.getParameter(gl.MAX_SAMPLES)),
        ms = gl.createFramebuffer(),
        rb = [gl.RGBA16F, gl.DEPTH_COMPONENT24].map((fmt, i) => {
          const r = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, r);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, W, H);
          gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
          gl.framebufferRenderbuffer(
            gl.FRAMEBUFFER,
            i ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0,
            gl.RENDERBUFFER,
            r,
          );
          return r;
        });
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
        q = (k) => [max(1, W >> k), max(1, H >> k)],
        all = [tex(W, H), tex(...q(2)), tex(...q(2)), tex(...q(4)), tex(...q(4))];
      targets = { ms, rb, all };
      if (!ok) freeTargets(); // no float targets here: draw straight to the screen instead
    }

    const R = { gl, canvas };
    R.setTier = (n) => {
      if (n === name) return;
      name = n;
      tier = TIERS[n];
      for (const k in P) gl.deleteProgram(P[k].p);
      P = {};
      for (const k in SRC) P[k] = compile(k);
      makeGrid();
      W = 0;
      R.resize();
    };
    R.tier = () => name;
    R.dpr = () => min(tier.dpr, devicePixelRatio || 1);
    R.resize = () => {
      const w = max(1, Math.round(canvas.clientWidth * R.dpr())),
        h = max(1, Math.round(canvas.clientHeight * R.dpr()));
      if (w === W && h === H) return;
      canvas.width = W = w;
      canvas.height = H = h;
      makeTargets();
    };
    // Ripples: direction, wave number, slope
    const rip = new Float32Array(TIERS.high.rip * 4);

    // ---- moving picture state, all derived from the simulation
    let S = null,
      rnd,
      trail,
      parts,
      cam,
      upv,
      lean,
      emit;
    R.start = (sim) => {
      S = sim;
      rnd = Wave.rng(sim.seed + 77); // spray has its own seeded stream and never touches the score
      trail = [];
      parts = [];
      cam = null;
      upv = [0, 1, 0];
      lean = 0;
      emit = 0;
      const q = Wave.rng(sim.seed + 5);
      for (let i = 0; i < TIERS.high.rip; i++) {
        const L = 2.9 * 0.73 ** i,
          a = (q() - 0.5) * 2.9 + 0.2;
        rip.set([cos(a), sin(a), (2 * PI) / L, 0.07 * (0.75 + 0.5 * q())], i * 4);
      }
    };

    const at = (x, z, t) => S.wave.sea(x, z, t).slice(0, 3);
    const spawn = (p, v, life, r0, r1, a, drop, g) => {
      if (parts.length >= tier.puffs) parts.shift();
      parts.push({ p, v, life, r0, r1, a, drop, g, age: 0, rot: rnd() * 6, k: rnd() });
    };

    // st: interpolated state {t,u,z,h,hop,v,st,air,...}; dt: seconds since the last picture
    R.draw = (st, dt, opt) => {
      const { wave } = S,
        { t } = st,
        x = wave.crestX(st.z, t) + st.u,
        z = st.z;
      const d = [sin(st.h), cos(st.h)],
        r = [d[1], -d[0]];
      // ---- board on the water
      const c0 = at(x, z, t),
        pf = at(x + d[0] * 0.95, z + d[1] * 0.95, t),
        pb = at(x - d[0] * 0.95, z - d[1] * 0.95, t),
        pr = at(x + r[0] * 0.35, z + r[1] * 0.35, t),
        pl = at(x - r[0] * 0.35, z - r[1] * 0.35, t);
      const pos = [c0[0], (c0[1] * 2 + pf[1] + pb[1]) / 4 + 0.05 + st.hop, c0[2]];
      const air = clamp(st.hop / 0.8),
        k = 1 - exp(-dt * 14);
      let f = norm(sub(pf, pb));
      if (air) f = norm(lerp(f, norm([d[0], clamp(st.vy * 0.09, -0.6, 0.6), d[1]]), air));
      upv = norm(lerp(upv, norm(lerp(cross(f, sub(pr, pl)), [0, 1, 0], air * 0.8)), k));
      lean += (st.st - lean) * k;
      let right = norm(cross(upv, f)),
        up = cross(f, right);
      const roll = lean * (st.air ? 0.35 : 0.55);
      up = norm(add(up, right, Math.tan(roll)));
      right = cross(up, f);
      const M = new Float32Array([...right, 0, ...up, 0, ...f, 0, ...pos, 1]);
      const fall = st.over && !st.win ? ss(0, 0.5, st.after) : 0;

      // ---- camera: behind and shoreward, looking up into the face
      const tall = canvas.width / canvas.height,
        wide = clamp((tall - 0.46) / 1.3),
        far = mix(1.28, 1, wide);
      let want, look;
      // when the break closes in, swing side-on so it can be seen coming
      const near = opt.menu ? 0 : 0.85 * ss(17, 4, S.gap());
      const smooth = at(wave.crestX(z, t) + mix(6.5, st.u, mix(0.55, 1, near)), z, t);
      if (opt.menu) {
        const a = opt.time * 0.07;
        want = add(smooth, [5.5 + sin(a), 1.6, 5.2 + 1.5 * cos(a * 1.3)]);
        look = add(smooth, [mix(-0.3, 2.1, wide), mix(-0.9, 0.9, wide), mix(0, -1.4, wide)]);
      } else {
        want = add(smooth, [mix(3.7, 8.5, near) * far, 2 * far, mix(-5.4, 0.6, near) * far]);
        look = add(lerp(smooth, pos, mix(mix(0.85, 0.45, wide), 1, near)), [
          mix(-0.3, -1, wide) * (1 - near),
          1.25,
          mix(2.6, mix(-1.1, -1.8, wide), near),
        ]);
      }
      if (!cam) cam = { p: want, g: look, sh: 0 };
      const ck = 1 - exp(-dt * 5.5);
      // follow the wave exactly and smooth only what is left, so speed never drags the camera behind
      const base = [wave.crestX(z, t), 0, z];
      cam.rp = cam.rp ? lerp(cam.rp, sub(want, base), ck) : sub(want, base);
      cam.rg = cam.rg ? lerp(cam.rg, sub(look, base), ck * 1.0) : sub(look, base);
      const cp = add(base, cam.rp),
        cg = add(base, cam.rg);
      const floorY = wave.heightAt(cp[0], cp[2], t) + 0.75;
      cp[1] = max(cp[1], floorY);
      const close = opt.menu ? 0 : clamp(1 - (S.gap() - 4) / 12);
      const sh = 0.02 + 0.07 * close + (st.over && !st.win ? 0.2 * exp(-st.after * 3) : 0);
      cp[0] += (Wave.n2(t * 5, 3) - 0.5) * sh;
      cp[1] += (Wave.n2(t * 6, 9) - 0.5) * sh * 1.4;
      const F = norm(sub(cg, cp)),
        rr = norm(cross([0.02 * sin(t * 0.7) + lean * 0.035, 1, 0], F)),
        uu = cross(F, rr);
      const fov = mix(68, opt.menu ? 46 : 56, wide) + clamp(st.v - 11, 0, 8) * 0.7,
        th = tan((fov * PI) / 360);

      // ---- spray and wake
      const bp = (a, b, c) => add(add(add(pos, right, a), up, b), f, c);
      if (dt > 0) {
        if (!st.over && !st.air) {
          const last = trail[trail.length - 1];
          if (!last || Math.hypot(last.x - x, last.z - z) > 0.32)
            trail.push({ x: x - d[0] * 0.7, z: z - d[1] * 0.7, r, t, w: 0.16 + 0.22 * abs(lean) });
          emit += dt * (tier.puffs / 6) * (0.35 + 1.5 * abs(lean)) * clamp(st.v / 11);
          const vx = wave.c + d[0] * st.v * 0.6,
            vz = d[1] * st.v;
          while (emit > 1) {
            emit--;
            // water leaves from the rail that is dug in, away from the turn
            const side = abs(lean) > 0.2 ? Math.sign(lean) : rnd() < 0.5 ? -1 : 1,
              pw = 0.5 + abs(lean) * 1.1,
              drop = rnd() < 0.45,
              s = -side * rnd.range(1, 4.4) * pw;
            spawn(
              bp(side * 0.2, 0, rnd.range(-1, 0.1)),
              [vx * 0.55 + r[0] * s, rnd.range(1, 4.2) * pw + 0.4, vz * 0.5 + r[1] * s],
              drop ? 0.8 : 1.05,
              drop ? rnd.range(0.014, 0.035) : 0.08,
              drop ? 0.02 : rnd.range(0.35, 0.75),
              drop ? 0.75 : 0.3,
              drop,
              8.5,
            );
          }
        }
        while (trail.length && (t - trail[0].t > 3.2 || trail.length > WAKE - 1)) trail.shift();
        // spindrift off the crest, thick where it is breaking
        const nS = tier.puffs * 0.2 * dt;
        for (let i = 0; i < floor(nS + rnd()); i++) {
          const zz = z + rnd.range(-26, 60),
            b = wave.broken(zz, t);
          if (rnd() > 0.2 + 0.8 * b) continue;
          const p = at(wave.crestX(zz, t) + rnd.range(-1.5, 1.5), zz, t);
          spawn(
            p,
            [
              wave.c * 0.6 + rnd.range(-1, 2) * (1 + 2 * b),
              rnd.range(0.8, 2.6) * (1 + 1.5 * b),
              rnd.range(-3, -0.6),
            ],
            rnd.range(0.9, 1.7),
            0.35,
            2.2 * (1 + 0.8 * b),
            0.13 + 0.18 * b,
            false,
            3.4,
          );
        }
        for (const e of opt.events) {
          const n =
            { jump: 14, land: 34 * clamp(e.big || 0, 0.4, 1.6), wipe: 90, pump: 5 }[e.k] || 0;
          for (let i = 0; i < n * (tier.post ? 1.6 : 0.8); i++) {
            const a = rnd() * 6.28,
              v = rnd.range(1, e.k === 'wipe' ? 6.5 : 4.5),
              drop = i % 3 === 0;
            spawn(
              add(pos, [0, -st.hop, 0]),
              [
                wave.c * 0.7 + cos(a) * v,
                rnd.range(1.5, e.k === 'wipe' ? 8 : 5.5),
                d[1] * st.v * 0.5 + sin(a) * v,
              ],
              1.4,
              drop ? 0.03 : 0.15,
              drop ? 0.03 : 1.1,
              drop ? 0.7 : 0.28,
              drop,
              8.5,
            );
          }
        }
        for (const q of parts) {
          q.age += dt;
          const g = exp(-dt * 0.9);
          q.v[0] *= g;
          q.v[2] *= g;
          q.v[1] -= q.g * dt;
          q.p = add(q.p, q.v, dt);
        }
        parts = parts.filter((q) => q.age < q.life);
      }

      // ---- upload
      const fwd = (p) => dot(sub(p, cp), F);
      parts.forEach((q) => (q.d = fwd(q.p)));
      const vis = parts.filter((q) => q.d > 0.4).sort((a, b) => b.d - a.d);
      vis.forEach((q, i) => {
        const a = q.age / q.life;
        puffP.set([...q.p, mix(q.r0, q.r1, a)], i * 4);
        puffQ.set(
          [
            q.a * ss(0, 0.08, a) * (1 - a) ** 1.3,
            q.rot + (q.drop ? 0 : q.age * 0.6),
            q.k,
            q.drop ? 1 : 0,
          ],
          i * 4,
        );
      });
      // the newest trail point is the board itself
      const live =
          trail.length && !st.air && !st.over
            ? [...trail, { x: x - d[0] * 0.5, z: z - d[1] * 0.5, r, t, w: 0.18 }]
            : trail,
        nW = min(WAKE, live.length);
      for (let i = 0; i < nW; i++) {
        const q = live[i],
          age = t - q.t,
          w = q.w + 0.5 * age,
          cut = i && Math.hypot(live[i - 1].x - q.x, live[i - 1].z - q.z) > 2.5;
        for (let j = 0; j < ACROSS; j++) {
          const s = (j / (ACROSS - 1)) * 2 - 1,
            k = i * ACROSS + j;
          wakeP.set([q.x + q.r[0] * s * w, q.z + q.r[1] * s * w, s, i], k * 4);
          wakeA[k] = cut || i === 0 ? 0 : 1.2 * exp(-age / 0.9) * ss(3.2, 2.2, age);
        }
      }
      Models.pose(
        {
          crouch: clamp(0.35 + 0.35 * st.pump + 0.35 * abs(lean) - 0.15 * air + (st.land || 0)),
          lean: lean * (opt.goofy ? -1 : 1),
          air,
          fall,
          t,
        },
        mdl.rider.F,
        skin,
      );
      const RM = M.slice();
      if (fall) {
        // thrown off the board and under
        const a = st.after * 5,
          c = cos(a),
          s = sin(a),
          ax = add([0, 0, 0], up, c),
          u2 = add(ax, f, s),
          f2 = add(add([0, 0, 0], f, c), up, -s);
        RM.set([...u2, 0], 4);
        RM.set([...f2, 0], 8);
        const p2 = add(pos, [
          1.2 * st.after,
          0.9 * sin(min(PI, st.after * 3)) - 1.5 * ss(0.5, 1.6, st.after),
          -1.2 * st.after,
        ]);
        RM.set(p2, 12);
      }

      // ---- passes
      const bz = [wave.breakZ(t), wave.breakZ(t - 0.6), wave.breakZ(t - 1.3)],
        post = !!targets;
      const view = new Float32Array([...rr, ...uu, ...F]),
        lens = [H / W / th, 1 / th];
      const use = (key) => {
        const { p, u } = P[key];
        gl.useProgram(p);
        gl.uniform3fv(u.uCam, cp);
        gl.uniform3fv(u.uSun, SUN);
        gl.uniform1f(u.uT, t);
        gl.uniform1f(u.uPost, post ? 1 : 0);
        gl.uniform1i(u.uNoise, 0);
        if (u.uView) gl.uniformMatrix3fv(u.uView, false, view);
        if (u.uLens) gl.uniform2fv(u.uLens, lens);
        if (u.uG) {
          gl.uniform4fv(
            u.uG,
            wave.g.flatMap((g) => [g.dx, g.dz, g.k, g.w]),
          );
          gl.uniform2fv(
            u.uA,
            wave.g.flatMap((g) => [g.A, g.ph]),
          );
          gl.uniform4f(u.uW, wave.H, wave.p1, wave.p2, wave.pE);
          gl.uniform3fv(u.uBZ, bz);
          gl.uniform1f(u.uCX, wave.c * t);
        }
        return u;
      };
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.bindFramebuffer(gl.FRAMEBUFFER, post ? targets.ms : null);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);

      let u = use('solid');
      gl.uniformMatrix4fv(u.uM, false, M);
      gl.uniform1f(u.uSkin, 0);
      gl.uniform1f(u.uFlip, 1);
      gl.bindVertexArray(board.v);
      gl.drawElements(gl.TRIANGLES, board.n, gl.UNSIGNED_INT, 0);
      gl.uniformMatrix4fv(u.uM, false, RM);
      gl.uniformMatrix4fv(u.uB, false, skin);
      gl.uniform1f(u.uSkin, 1);
      gl.uniform1f(u.uFlip, opt.goofy ? -1 : 1);
      gl.bindVertexArray(rider.v);
      gl.drawElements(gl.TRIANGLES, rider.n, gl.UNSIGNED_INT, 0);

      u = use('sea');
      gl.uniform2f(u.uMid, x, z);
      gl.uniform4f(u.uRider, c0[0], 0, c0[2], fall ? 0 : 0.95 * exp(-st.hop * 0.55));
      gl.uniform1f(u.uPix, (2 * th) / H);
      gl.uniform2fv(u.uRdir, d);
      gl.uniform4fv(u.uRip, rip.subarray(0, tier.rip * 4));
      gl.bindVertexArray(grid.v);
      gl.drawElements(gl.TRIANGLES, grid.n, gl.UNSIGNED_INT, 0);

      use('sky');
      gl.bindVertexArray(empty.v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      if (nW > 1) {
        use('wake');
        gl.bindVertexArray(wake.v);
        gl.bindBuffer(gl.ARRAY_BUFFER, wake.a);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, wakeP.subarray(0, nW * ACROSS * 4));
        gl.bindBuffer(gl.ARRAY_BUFFER, wake.b);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, wakeA.subarray(0, nW * ACROSS));
        gl.drawElements(gl.TRIANGLES, (nW - 1) * (ACROSS - 1) * 6, gl.UNSIGNED_SHORT, 0);
      }
      if (vis.length) {
        u = use('puff');
        gl.uniform3fv(u.uFwd, F);
        gl.bindVertexArray(puff.v);
        gl.bindBuffer(gl.ARRAY_BUFFER, puff.a);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, puffP.subarray(0, vis.length * 4));
        gl.bindBuffer(gl.ARRAY_BUFFER, puff.b);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, puffQ.subarray(0, vis.length * 4));
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, vis.length);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      if (post) {
        const [full, a1, a2, b1, b2] = targets.all;
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.ms);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, full.f);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindVertexArray(empty.v);
        gl.activeTexture(gl.TEXTURE1);
        const pass = (key, from, to, kx, ky, kz) => {
          const u = use(key);
          gl.uniform1i(u.uTex, 1);
          gl.bindTexture(gl.TEXTURE_2D, from.t);
          gl.uniform4f(u.uK, kx, ky, kz, 0);
          gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
          gl.viewport(0, 0, to.w, to.h);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        pass('down', full, a1, 1 / W, 1 / H, 1);
        pass('blur', a1, a2, 1 / a1.w, 0, 0);
        pass('blur', a2, a1, 0, 1 / a1.h, 0);
        pass('down', a1, b1, 1 / a1.w, 1 / a1.h, 0);
        pass('blur', b1, b2, 1 / b1.w, 0, 0);
        pass('blur', b2, b1, 0, 1 / b1.h, 0);
        u = use('post');
        gl.uniform1i(u.uTex, 1);
        gl.uniform1i(u.uB1, 2);
        gl.uniform1i(u.uB2, 3);
        gl.bindTexture(gl.TEXTURE_2D, full.t);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, a1.t);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, b1.t);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, W, H);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
    return R;
  }
  const SUN = norm([-0.3, 0.21, 0.93]);
  return { create, len };
})();
