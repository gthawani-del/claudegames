/* One uber shader. Every technique is a compile-time define, so switching it off removes its cost entirely. */
(function () {
  'use strict';
  const DC = self.DC;

  const COMMON = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2DShadow;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
uniform float uTime;
uniform vec4 uBend;      // road curve: x and y shift per square metre ahead, z where it starts
// Geometry, light and rules live on a straight road; only the picture bends. Everything drawn must go through here.
vec3 bend(vec3 p){ float d = max(uBend.z - p.z, 0.); return p + vec3(uBend.xy*d*d, 0.); }
`;

  const WIND = /* glsl */ `
vec3 wind(vec3 p, float w){
  float a = uTime*1.7 + p.x*.55 + p.z*.42;
  return p + w*vec3(sin(a)*.055 + sin(a*2.7+p.y)*.022, sin(a*1.9+p.x*2.)*.02, cos(a*.83)*.045 + sin(uTime*5.1+p.x*3.+p.y*4.)*.012);
}
`;

  DC.VERT =
    COMMON +
    WIND +
    /* glsl */ `
uniform mat4 modelMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec3 normal;
in vec2 uv;
in vec4 color;
out vec3 vP;
out vec3 vN;
out vec2 vUv;
out vec4 vC;
#ifdef K_PAINT
out vec3 vO;
#endif
#ifdef STRETCH
uniform vec3 uVel;
out float vA;
#endif
void main(){
  vec4 w = modelMatrix * vec4(position, 1.);
  vec3 n = mat3(modelMatrix) * normal;
  float il = inversesqrt(max(dot(n,n), 1e-12));
  vN = n * il;
#ifdef K_LEAF
  w.xyz = wind(w.xyz, 1.);
#endif
#ifdef STRETCH
  // faces that trail the motion are pulled back along it; the body fades out over the pull
  float t = max(0., -dot(vN, normalize(uVel)));
  w.xyz -= uVel * t;
  vA = 1. - .85*t;
#endif
  vP = w.xyz;
  vUv = uv;
  vC = vec4(color.rgb*color.rgb*2., color.a);
#ifdef K_PAINT
  vO = position / il;
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.);
}
`;

  DC.FRAG =
    COMMON +
    /* glsl */ `
in vec3 vP;
in vec3 vN;
in vec2 vUv;
in vec4 vC;
#ifdef K_PAINT
in vec3 vO;
#endif
#ifdef STRETCH
in float vA;
#endif
out vec4 o;

uniform sampler2D tA, tN, tE, tMap;
uniform samplerCube tEnv;
uniform sampler2D tPlanar;
uniform sampler2DShadow tS0, tS1;
uniform mat4 uS0, uS1;
uniform vec3 uSunDir, uSun, uSkyAmb, uGndAmb, uFog, uFogSun, uTint, uFlat;
uniform float uFogDen, uWet, uEmit, uGlow, uLamp, uLinear, uPlanar;
uniform vec3 uProbe;
uniform vec2 uRes;
uniform float uEnd;
uniform vec4 uImp[8];
uniform vec4 uHead;      // hero headlamp x, y, z, power
uniform vec4 uPole;      // street lamps: distance from the middle, height, power | width of the street against a main road

const float PI = 3.14159265;

vec3 aces(vec3 v){          // THREE.ACESFilmicToneMapping at toneMappingExposure 1.0
  v = mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777) * (v / .6);
  v = (v*(v+.0245786)-.000090537) / (v*(.983729*v+.4329510)+.238081);
  return clamp(mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602) * v, 0., 1.);
}

float hash(vec2 p){ p = fract(p*vec2(.1031,.1030)); p += dot(p, p.yx+33.33); return fract((p.x+p.y)*p.x); }
vec3 hash3(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }

#ifdef CSM
float tap(sampler2DShadow s, vec3 q){
#if TAPS > 1
  const float e = .75/1024.;
  return .25*(texture(s, q+vec3(-e,-e*.4,0.)) + texture(s, q+vec3(e*.4,-e,0.)) + texture(s, q+vec3(e,e*.4,0.)) + texture(s, q+vec3(-e*.4,e,0.)));
#else
  return texture(s, q);
#endif
}
float shadow(vec3 P, vec3 N, float d){
  vec3 p = P + N*(.03 + d*.0012);
  float near = 1.;
#ifdef SPLIT
  if (d < 14. && P.y < 3.5){
#else
  if (d < 21.){
#endif
    vec3 q = (uS0*vec4(p,1.)).xyz;
    if (all(greaterThan(q.xy, vec2(.002))) && all(lessThan(q.xy, vec2(.998)))) {
      near = tap(tS0, q);
#ifndef SPLIT
      return near;
#endif
      if (near < .01) return 0.;
    }
  }
  vec3 q = (uS1*vec4(p + N*.05,1.)).xyz;
  if (any(lessThan(q.xy, vec2(.002))) || any(greaterThan(q.xy, vec2(.998)))) return 1.;
  return min(near, texture(tS1, q));
}
#endif

#ifdef REFL
// The probe is captured in the street; the canyon-shaped box turns it into local reflections.
vec3 env(vec3 P, vec3 R, float lod){
  vec3 o_ = vec3(P.x, P.y, 0.);
  vec3 k = (sign(R)*vec3(10.3*uPole.w, 26., 46.) + vec3(0., R.y>0. ? 0. : 25.9, 0.) - o_) / (R + sign(R)*1e-4 + 1e-5);
  float t = min(k.x, min(k.y, k.z));
  return textureLod(tEnv, o_ + R*t - vec3(0., uProbe.y, 0.), lod).rgb;
}
#else
vec3 env(vec3 P, vec3 R, float lod){ return mix(uGndAmb, uSkyAmb, smoothstep(-.2,.5,R.y)); }
#endif

#ifdef K_ROAD
vec2 ringSlope(vec2 p){
  vec2 s = vec2(0.);
#ifdef RIPPLE
  for (int i=0;i<8;i++){                       // eight wheel impacts, each an expanding damped wave train
    vec4 m = uImp[i];
    float age = uTime - m.z;
    if (m.w <= 0. || age > 1.6) continue;
    vec2 d = p - m.xy;
    float r = length(d) + 1e-4, front = age*1.5;
    float x = r - front;
    float a = m.w * exp(-age*2.4) * exp(-x*x*22.) * smoothstep(0., .1, r);
    s += d/r * cos(x*42.) * a;
  }
#endif
  return s;
}
vec2 rainSlope(vec2 p){
  vec2 s = vec2(0.);
#ifdef RIPPLE
  for (int k=0;k<2;k++){                       // tiled raindrop rings, two staggered layers
    vec2 q = p*(k==0 ? 3.1 : 4.7) + float(k)*17.3;
    vec2 c = floor(q);
    float h = hash(c), age = fract(uTime*(1.1+.5*h) + h*7.);
    vec2 d = fract(q) - .5 - (vec2(hash(c+3.1), hash(c+9.7))-.5)*.5;
    float r = length(d) + 1e-4, x = r - age*.42;
    s += d/r * sin(x*52.) * exp(-x*x*260.) * (1.-age)*(1.-age);
  }
#endif
  return s;
}
#endif

void main(){
  vec3 V = cameraPosition - vP;
  float dist = length(V);
  V /= dist;
  vec3 N = normalize(vN);
  vec3 P = vP;
  vec3 alb = vC.rgb, glow = vec3(0.);
  float ao = vC.a, rough = .8, metal = 0., spec = 1.;


// ---------------------------------------------------------------- textured surfaces
#ifdef TEXTURED
  vec2 uv = vUv;
  #ifdef K_ROAD
  uv = P.xz / 3.;
  #endif
  vec3 T, B;
  #ifdef FACEUV
    T = normalize(cross(vec3(0.,1.,0.), N) + vec3(1e-4,0.,0.));   // wall and floor UVs are world-aligned
    if (abs(N.y) > .7) { T = vec3(1.,0.,0.); }
    B = cross(N, T);
  #else
    vec3 dp1 = dFdx(P), dp2 = dFdy(P);
    vec2 du1 = dFdx(uv), du2 = dFdy(uv);
    T = normalize(dp1*du2.y - dp2*du1.y + 1e-9);
    B = -normalize(dp2*du1.x - dp1*du2.x + 1e-9);
    if (dot(cross(T,B),N) < 0.) { T = -T; B = -B; }
  #endif

  float hgt = .5;
  #ifdef POMABLE
    float lod = max(0., log2(dist*TEXEL/uRes.y) + .3);
    #if defined(POM) && !defined(LITE)
    float fade = 1. - smoothstep(POMFAR*.5, POMFAR, dist);
    if (fade > 0.) {
      vec3 vt = vec3(dot(V,T), dot(V,B), max(dot(V,N), .12));
      #ifdef K_ROAD
      vt.y = V.z;
      #else
      vt.y = -vt.y;                                  // texture v runs down the wall
      #endif
      vec2 st = -vt.xy/vt.z * (POMDEPTH*fade) / float(STEPS);
      float layer = 1., dl = 1./float(STEPS), prev = 1., h = 1.;
      vec2 q = uv;
      for (int i=0;i<STEPS;i++){
        h = textureLod(tA, q, lod).a;
        if (h >= layer) break;
        prev = layer - h;
        q += st;
        layer -= dl;
      }
      float after = max(h - layer, 0.), k = after/(after + max(prev, 1e-3));
      uv = q - st*k*step(layer, .999);
    }
    #endif
  #endif

  #ifdef SCAN
    vec4 a = texture(tA, uv);
    vec3 nm = texture(tN, uv).xyz;
    hgt = a.a;
    alb *= a.rgb*a.rgb;
    rough = nm.z;
    vec2 nxy = nm.xy*2.-1.;
  #else
    alb *= uFlat;
    vec2 nxy = vec2(0.);
    rough = .75;
  #endif
  #ifdef K_LEAF
    float al = texture(tA, uv).a;
    if (al < mix(.5, .26, smoothstep(5., 45., dist))) discard;
    #ifndef SCAN
    alb = vC.rgb*vec3(.055,.11,.024);
    #endif
    if (abs(dot(N,V)) < .13) discard;                  // a card seen edge-on is a line, not a leaf
    N = gl_FrontFacing ? N : -N;
    rough = .55;
  #endif

  #ifdef K_WALL
    // monsoon staining: streaks run down from sills and parapets, damp rises from the ground
    #ifdef SCAN
    vec2 fw = abs(N.x) > .5 ? P.zy : P.xy;
    float st = texture(tN, vec2(fw.x*.31, fw.y*.021)).z, mc = texture(tA, fw*.057).g;
    float grime = smoothstep(.46,.78, st*.55 + (1.-mc)*.75 + .16*smoothstep(1.6, .1, P.y));
    alb *= mix(vec3(1.), vec3(.40,.37,.32), grime*.85);
    #endif
  #endif

  #ifdef K_ROAD
    vec2 mu = vec2(P.x/15.+.5, -P.z/100.);
    vec4 m = texture(tMap, mu);
    #ifdef SCAN
      vec3 a2 = texture(tA, P.zx*.083+.37).rgb;                  // second scale hides the tiling
      alb *= .62 + a2.g*1.35;
      alb *= mix(1., .50, m.g) * mix(1., .70, smoothstep(.3,.5,m.b)) * (1. + .25*m.b);
      rough = clamp(rough - m.g*.18, .3, 1.);
    #endif
    // markings: 3.5 m lanes, 3 m dashes every 10 m, edge lines, one zebra crossing
    float ax = abs(P.x), pz = mod(-P.z, 100.), aa = dist*.0016 + .004;
    float lane = 1.-smoothstep(.055, .055+aa, min(abs(ax-3.5), ax));
    lane *= smoothstep(0., aa*6., 1.5 - abs(mod(pz,10.)-5.));
    lane = max(lane, 1.-smoothstep(.06, .06+aa, abs(ax-7.1)));
    float zb = smoothstep(0.,aa, .25-abs(fract(P.x)-.5)) * smoothstep(0.,aa*8., 1.7-abs(pz-67.)) * step(ax, 6.8);
    float sl = smoothstep(0.,aa*8., .16-abs(pz-64.2))*step(ax,6.9);
    lane = max(lane, max(zb, sl));
    lane *= step(.9, uPole.w);                               // galis have no markings
    float worn = smoothstep(.30, .62, hgt + .30 - m.g*.45 - .22*m.b);
    alb = mix(alb, vec3(.50,.49,.44)*(.7+.5*hgt), lane*worn*.86);
    ao *= 1. - .35*smoothstep(6.9,7.5,ax/uPole.w);
  #endif

  N = normalize(T*nxy.x + B*nxy.y*FLIPB + N*max(.35, 1.-dot(nxy,nxy)));

  #ifdef K_ATLAS
    #ifdef SCAN
    vec3 ge = texture(tE, uv).rgb;
    glow = ge*ge*uGlow*(.2+.8*uPole.w);                     // shopfronts are an arm's length away in a gali
    #endif
  #endif
  #ifdef K_LABEL
    glow = alb*uGlow*.10;                                   // lettering stays readable at night
  #endif
  #ifdef K_TINT
    alb *= uTint;
  #endif
#endif

// ---------------------------------------------------------------- untextured parts: roughness and metalness in UV
#ifdef PLAIN
  rough = vUv.x; metal = 1.-vUv.y;                      // glTF flips v
  metal = clamp(metal, 0., 1.);
  #ifdef K_TINT
  alb *= uTint;
  #endif
  #ifdef K_CLOTH2
  N = faceforward(N, -V, N);
  #endif
#endif
#ifdef K_EMIT
  vec3 e = vC.rgb * uEmit * (.55 + .45*max(dot(N,V),0.));
  o = vec4(uLinear > .5 ? e : pow(aces(e*3.), vec3(1./2.2)), 1.);
  return;
#endif

#ifdef K_SEA
  {
    // swell and chop from the straight-road position; the horizon colour does most of the work at this angle
    vec2 q = P.xz; float t = uTime, f = 1./(1.+dist*.05);
    vec2 g = vec2(sin(q.x*.35+t*1.1+sin(q.y*.13)*1.5), .4*sin(q.y*.31-t*.8+q.x*.1))*.09
           + vec2(sin(q.x*1.7+q.y*.6+t*2.1), sin(q.y*2.3-q.x*.7+t*1.7))*.10*f + vec2(sin(q.x*4.9-t*3.1+q.y*2.), cos(q.y*5.7+t*2.7))*.07*f;
    vec3 n = normalize(vec3(-g.x, 1., -g.y)), r = reflect(-V, n);
    float fr = .03 + .72*pow(1.-max(dot(n,V),0.), 5.), up = clamp(r.y,0.,1.);
    vec3 sky = mix(mix(uFog, uFogSun, pow(max(dot(r,uSunDir),0.),4.)), uSkyAmb*1.15, smoothstep(0.,.45,up));
    vec3 col = mix(vec3(.020,.115,.135)*(uSkyAmb+uSun*.25), sky, fr);
    col += uSun*pow(max(dot(r,uSunDir),0.), 180.)*2.2;
    col += (uSkyAmb*.8+uSun*.3)*smoothstep(.62,.95, sin(q.x*.35+t*1.1+sin(q.y*.13)*1.5)*.5+.5)*smoothstep(26.,13.,abs(q.x))*.35*hash(floor(q*3.)+floor(t*2.));   // foam at the rocks
    if (uLamp > .5) col += vec3(1.,.60,.27)*smoothstep(70.,14.,abs(q.x))*(.5+.5*sin(q.x*1.9+g.x*20.))*pow(max(0.,sin(q.y*.2513)),8.)*.30;   // lamps in the swell
    float fg = max(1.-exp(-dist*uFogDen*.4), smoothstep(.72,1.,dist/uEnd));
    float ms = max(dot(-V,uSunDir),0.); ms *= ms; ms *= ms;
    col = mix(col, mix(uFog,uFogSun,ms), fg);
    o = uLinear > 1.5 ? vec4(sqrt(clamp(col*.25,0.,1.)),1.) : uLinear > .5 ? vec4(min(col,vec3(24.)),1.) : vec4(pow(aces(col),vec3(1./2.2)),1.);
    return;
  }
#endif

  // ------------------------------------------------------------ water
  float film = 0., pud = 0.;
  vec3 Nw = N;
#ifdef K_ROAD
  film = uWet;
  float lvl = m.r - mix(.40, .14, uWet) - (hgt-.45)*.34;
  pud = smoothstep(.0, .075, lvl);
  float damp = max(film*.85, smoothstep(-.16, .05, lvl));
  alb *= mix(1., .48, damp);
  rough = mix(rough, .34, damp*.8);
  if (pud > 0.) {
    alb = mix(alb, alb*.55 + uGndAmb*.012, pud);
    vec2 sl2 = ringSlope(P.xz)*.55;
    if (uWet > .9 && dist < 26.) sl2 += rainSlope(P.xz)*.30*(1.-smoothstep(14.,26.,dist));
    sl2 += vec2(sin(P.x*2.1+uTime*1.3)+sin(P.z*3.7-uTime*1.7), sin(P.z*2.6+uTime*1.1))*.0035;
    Nw = normalize(vec3(-sl2.x, 1., -sl2.y));
    N = normalize(mix(N, Nw, pud*.96));
  }
#else
  if (uWet > .9 && N.y > .5) { film = .6; alb *= .62; rough = mix(rough, .3, .6); }
#endif

  // ------------------------------------------------------------ light
  float ndl = dot(N, uSunDir), ndv = max(dot(N,V), 1e-3);
  float sh = 1.;
#ifdef CSM
  if (ndl > -.2 || uLamp < .5) sh = shadow(P, normalize(vN), dist);
#endif
  vec3 amb = mix(uGndAmb, uSkyAmb, N.y*.5+.5) * ao;
  // sky seen from inside the street canyon is a slot overhead: walls get less of it lower down
  amb *= .62 + .38*smoothstep(0., 14., P.y + 9.*max(N.y,0.));
  amb *= .5 + .5*uPole.w;
  vec3 dif = amb + uSun * (max(ndl,0.)*sh);
  vec3 sp = vec3(0.);
  vec3 H = normalize(uSunDir + V);
  float a2r = max(rough*rough, .02);
  float ndh = max(dot(N,H),0.);
  float D = a2r*a2r; { float q = ndh*ndh*(D-1.)+1.; D = D/(PI*q*q); }
  float F0 = mix(.04, 1., metal);
  float fr = pow(1.-ndv, 5.);
#ifndef LITE
  sp += uSun * (sh*step(0.,ndl)*min(D,60.)*.25*(F0 + .6*pow(1.-max(dot(H,V),0.),5.)));
#endif

  if (uLamp > .5) {
    // sodium lamps at x = +-5.9, y 8.25, every 25 m on alternating sides: the two nearest, solved analytically
    float zi = (-P.z - 12.5)/25., z0 = floor(zi);
    for (int i=0;i<2;i++){
      float k = z0 + float(i);
      vec3 L = vec3(mod(k,2.) < .5 ? uPole.x : -uPole.x, uPole.y, -(12.5 + 25.*k)) - P;
      float d2 = dot(L,L);
      L *= inversesqrt(d2);
      float cone = smoothstep(.12, .75, L.y);
      vec3 lc = vec3(1.,.60,.27) * (uPole.z*cone/(d2+14.));
      float nl = max(dot(N,L),0.);
      dif += lc*nl;
#ifndef LITE
      vec3 h2 = normalize(L+V);
      float q = max(dot(N,h2),0.); q = q*q*(a2r*a2r-1.)+1.;
      sp += lc*nl*(F0+.25*fr)*min(a2r*a2r/(PI*q*q), 40.)*.25;
#endif
    }
#ifdef K_ROAD
    dif += vec3(1.,.74,.46) * (uPole.w < .9 ? smoothstep(.2,2.6,ax)*1.5 : m.a*5.);                                       // light spilling out of the shops
#else
    dif += vec3(1.,.74,.46) * (1.7*smoothstep(4.6,.3,P.y)*smoothstep(5.5*uPole.w,10.*uPole.w,abs(P.x))*ao);
#endif
    vec3 L = P - uHead.xyz;                                                       // hero headlamp
    float dl = length(L); L /= dl;
    float beam = smoothstep(.90,.985, dot(L, normalize(vec3(0.,-.10,-1.)))) * uHead.w/(1.+dl*dl*.02);
    dif += vec3(1.,.90,.74)*beam*max(dot(N,-L),0.)*2.2;
  }

#if defined(K_CLOTH2) && defined(CLOTHT)
  {                                                                                // technique 13: light through thin cloth
    float shb = 1.;
    #ifdef CSM
    if (ndl < 0. && uLamp < .5) shb = shadow(P + uSunDir*.3, uSunDir, dist);       // step past the sheet, which shades itself
    #endif
    vec3 through = uSun * (max(-ndl,0.)*.75 + .10*pow(max(dot(V,-uSunDir),0.),4.)) * shb;
    if (uLamp > .5) {
      float zi = (-P.z - 12.5)/25., k = floor(zi+.5);
      vec3 L = vec3(mod(k,2.) < .5 ? uPole.x : -uPole.x, uPole.y, -(12.5 + 25.*k)) - P;
      float d2 = dot(L,L);
      through += vec3(1.,.60,.27) * (uPole.z*max(dot(-N,L)*inversesqrt(d2),0.)/(d2+14.)) * .6;
      through += vec3(1.,.74,.46) * 1.5*max(N.y,0.);                               // the lit stall underneath
    }
    dif += through * (.35 + alb*1.3);                                              // dye filters it a second time: warmer, deeper
  }
#endif
#ifdef K_LEAF
  {
    #ifdef SCAN
    float thick = texture(tN, uv).z;
    #else
    float thick = .8;
    #endif
    #ifdef TRANS
    float back = max(dot(V, -normalize(uSunDir + N*.35)), 0.);                     // dot(viewDir, -lightDir) * thickness
    float t = (back*back*back*.9 + .34*max(-ndl,0.)) * thick;
    dif += uSun * t * (.35+.65*sh) * vec3(.85,1.0,.30);
    if (uLamp > .5) dif += vec3(1.,.62,.28)*.22*smoothstep(9.,4.,P.y)*thick;
    #endif
    sp *= .5;
  }
#endif

  vec3 col = alb*(1.-metal)*dif;

  // ------------------------------------------------------------ reflections
#ifndef LITE
  vec3 R = reflect(-V, N);
  #if defined(K_ROAD)
    float w = clamp(max(pud, film*.55*(1.-smoothstep(.45,.85,hgt)*.5)), 0., 1.);
    if (w > .02) {
      R.y = abs(R.y);
      vec3 e = env(P, R, mix(4.2, .4, pud));
      #ifdef REFL
      if (uPlanar > .5 && dist < 60.) {
        vec2 su = gl_FragCoord.xy/uRes;
        su.x = 1.-su.x;                                  // the mirrored camera is flipped left to right
        vec4 q = texture(tPlanar, su + N.xz*vec2(-.09,.16)*min(1., 9./dist));
        e = mix(e, q.rgb*q.rgb*4., .92*max(pud,.35)*smoothstep(60.,40.,dist));
      }
      #endif
      float f = .02 + .98*fr;
      col = col*(1.-f*w) + e*f*w*(pud > .5 ? 1. : .8);
    }
  #elif defined(K_PAINT)
    vec3 e = env(P, R, 3.2);
    col += e*(.04+.3*fr)*.35;
    #ifdef CLEAR
    {
      // metallic flakes: every cell (2 mm close up) of the painted surface holds one tilted mirror
      vec3 cid = floor(vO*exp2(floor(log2(clamp(uRes.y/dist*.55, 60., 520.)))));   // a flake never gets smaller than a pixel
      vec3 rnd = hash3(cid)*2.-1.;
      vec3 Nf = normalize(N + rnd*.42);
      float near = smoothstep(14., 3., dist);
      float gl = pow(max(dot(Nf,H),0.), 90.)*sh;
      col += (alb*.75+.06) * uSun * gl * .7 * near;
      col += alb * env(P, reflect(-V,Nf), 2.5) * (.55*ndv)*(.5+.5*near);
      float Fc = .04 + .96*fr;                       // clear lacquer over it, clearcoatRoughness .08
      vec3 Rc = env(P, reflect(-V, normalize(vN)), .6);
      col = col*(1.-Fc) + Rc*Fc*ao*1.15;
      float hc = max(dot(normalize(vN),H),0.);
      float dq = hc*hc*(.00004-1.)+1.;
      sp += uSun*sh*step(0.,ndl)*min(.00004/(PI*dq*dq),90.)*(.04+.5*pow(1.-max(dot(H,V),0.),5.))*.25;
    }
    #endif
  #elif defined(K_GLASS)
    vec3 e = env(P, R, .3);
    float f = metal > .5 ? .9 : .05 + .95*fr;
    col = col*(1.-f) + e*f;
  #elif defined(K_ATLAS)
    if (rough < .3) { float f = .05+.75*fr; col = mix(col, env(P,R,.8), f*.8); }
  #elif defined(PLAIN)
    if (metal > .3 || rough < .45) {
      vec3 e = env(P, R, rough*7.);
      col += e*mix(vec3(.04+.5*fr), alb, metal)*(1.-rough*.6)*ao;
    }
  #else
    if (film > .3) col += env(P, R, 3.5)*(.03+.5*fr)*film*ao;
  #endif
#endif
  col += sp*mix(vec3(1.), alb, metal)*spec*mix(1., ao, .6);
  col += glow;

  // ------------------------------------------------------------ air
  float fg = 1.-exp(-dist*uFogDen*(1.25-.75*smoothstep(0.,30.,P.y)));
  fg = max(fg, smoothstep(.72, 1., dist/uEnd));
  float ms = max(dot(-V, uSunDir), 0.);
  vec3 fc = mix(uFog, uFogSun, ms*ms*ms*ms*ms*ms);
  col = mix(col, fc, fg);

  if (uLinear > 1.5) o = vec4(sqrt(clamp(col*.25,0.,1.)), 1.);
  else if (uLinear > .5) o = vec4(min(col, vec3(24.)), 1.);
  else o = vec4(pow(aces(col), vec3(1./2.2)), 1.);
#ifdef STRETCH
  o.a = vA*.5;
#endif
}
`;

  /* depth only, for the shadow cascades */
  DC.DVERT =
    COMMON +
    WIND +
    /* glsl */ `
uniform mat4 modelMatrix, projectionMatrix;
in vec3 position; in vec2 uv; out vec2 vUv;
void main(){
  vec4 w = modelMatrix*vec4(position,1.);
#ifdef K_LEAF
  w.xyz = wind(w.xyz, 1.); vUv = uv;
#endif
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
  DC.DFRAG = /* glsl */ `precision highp float; in vec2 vUv; uniform sampler2D tA; out vec4 o;
void main(){
#ifdef K_LEAF
  if (textureLod(tA, vUv, 1.).a < .45) discard;
#endif
  o = vec4(1.);
}`;

  const FLAT_OUT = /* glsl */ `
vec3 aces(vec3 v){
  v = mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777) * (v / .6);
  v = (v*(v+.0245786)-.000090537) / (v*(.983729*v+.4329510)+.238081);
  return clamp(mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602) * v, 0., 1.);
}
vec3 show(vec3 c){ return pow(aces(c), vec3(1./2.2)); }
`;

  DC.SKY = {
    vert:
      COMMON +
      /* glsl */ `
uniform mat4 projectionMatrix; in vec3 position; out vec3 vD;
void main(){ vD = position; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position, 1.); gl_Position = p.xyww; }`,
    frag:
      COMMON +
      FLAT_OUT +
      /* glsl */ `
in vec3 vD; out vec4 o;
uniform sampler2D tSky; uniform float uSkyGain, uLinear; uniform vec3 uFog, uFogSun, uSunDir;
void main(){
  vec3 d = normalize(vD);
  float el = degrees(asin(clamp(d.y,-1.,1.)));
  vec3 c = textureLod(tSky, vec2(atan(d.x,-d.z)/6.2831853, 1.-(max(el,.5)+10.)/100.), 0.).rgb;
  c = c*c*4.*uSkyGain;
  float ms = max(dot(d,uSunDir),0.);
  vec3 fc = mix(uFog, uFogSun, ms*ms*ms*ms*ms*ms);
  c = mix(fc, c, smoothstep(-1., 13., el));
  o = vec4(uLinear > 1.5 ? sqrt(clamp(c*.25,0.,1.)) : uLinear > .5 ? min(c, vec3(24.)) : show(c), 1.);
}`,
  };

  /* technique 8: lit puffs. The soft edge against ground and facades is analytic, so no depth texture is read. */
  DC.SMOKE = {
    vert:
      COMMON +
      /* glsl */ `
uniform mat4 projectionMatrix;
in vec3 position; in vec4 aPos; in vec4 aData;      // xyz + size | alpha, spin, shade, warm
out vec2 vQ; out vec3 vP; out vec4 vD;
void main(){
  float s = sin(aData.y), c = cos(aData.y);
  vQ = position.xy;
  vec2 q = mat2(c,s,-s,c)*position.xy*aPos.w;
  vec4 v = viewMatrix*vec4(bend(aPos.xyz),1.);
  v.xy += q;
  vP = aPos.xyz + (transpose(mat3(viewMatrix))*vec3(q,0.));
  vD = aData;
  gl_Position = projectionMatrix*v;
}`,
    frag:
      COMMON +
      FLAT_OUT +
      /* glsl */ `
in vec2 vQ; in vec3 vP; in vec4 vD; out vec4 o;
uniform sampler2D tPuff; uniform vec3 uSunDir, uSun, uSkyAmb, uSmoke; uniform float uLamp;
void main(){
  vec4 t = texture(tPuff, vQ*.5+.5);                 // normal.xy, density
  float a = min(1., t.z*vD.x*2.1);
  a *= smoothstep(0.,.45, vP.y) * smoothstep(0.,.7, 10.25-abs(vP.x));
  a *= smoothstep(.5, 1.8, length(cameraPosition-vP));
  if (a < .004) discard;
  vec3 n = vec3(t.xy*2.-1., 0.); n.z = sqrt(max(0.,1.-dot(n.xy,n.xy)));
  float s = sin(vD.y), c = cos(vD.y);
  n.xy = mat2(c,s,-s,c)*n.xy;
  vec3 L = mat3(viewMatrix)*uSunDir;
  float w = max(0., (dot(n,L)+.6)/1.6);              // wrap light
  float hg = pow(max(dot(normalize(vP-cameraPosition), uSunDir),0.), 6.)*.8;   // forward scatter
  vec3 l = uSkyAmb*.9 + uSun*(w*.45 + hg);
  if (uLamp > .5) l += vec3(1.,.62,.30)*(.25+.5*max(0.,n.y*.5+.5)) + vec3(1.,.74,.46)*.5*smoothstep(5.,9.,abs(vP.x));
  o = vec4(show(uSmoke*l*vD.z), a);
}`,
  };

  /* technique 10: additive cards that turn about the light axis */
  DC.RAYS = {
    vert:
      COMMON +
      /* glsl */ `
uniform mat4 projectionMatrix;
in vec3 position; in vec4 aPos; in vec4 aAxis;      // origin + width | axis + length
out vec2 vQ; out float vF; out float vS;
void main(){
  vec3 C = aPos.xyz, A = aAxis.xyz, V = normalize(cameraPosition - C - A*aAxis.w*.5);
  float t = position.y*.5+.5, len = aAxis.w;
  vec3 p; vF = 1.;
  if (len < .01) {                                   // halo around a lamp
    p = (viewMatrix*vec4(bend(C),1.)).xyz + position*aPos.w;
    vS = 2.;
  } else {
    vec3 side = normalize(cross(A, V));
    float w = aPos.w*mix(.55, 1.35, t);
    vec3 q = C + A*len*t + side*position.x*w;
    float d = abs(dot(A, V));
    vF = 1.-pow(d, 12.);                                   // Fresnel-style fade: no card is ever seen end-on
    vF *= smoothstep(1.5, 6., length(cameraPosition-q));
    p = (viewMatrix*vec4(bend(q),1.)).xyz;
    vS = fract(aPos.x*.37+aPos.z*.61);
  }
  vQ = vec2(position.x, t);
  gl_Position = projectionMatrix*vec4(p,1.);
}`,
    frag:
      COMMON +
      /* glsl */ `
in vec2 vQ; in float vF; in float vS; out vec4 o;
uniform vec3 uRay; uniform float uEnd;
void main(){
  float a;
  if (vS > 1.5) { float r = length(vec2(vQ.x, vQ.y*2.-1.)); a = exp(-r*r*7.)*.55 + exp(-r*r*70.)*.7; a *= smoothstep(1.,.7,r); }
  else {
    float x = vQ.x;
    a = exp(-x*x*3.6)*(1.-x*x);
    a *= .62 + .38*sin(x*7.+vS*20.+uTime*.21)*sin(x*13.-vS*9.-uTime*.13);
    a *= smoothstep(0.,.10,vQ.y)*pow(1.-vQ.y, 1.15)*1.3;
  }
  o = vec4(uRay*a*vF, 1.);
}`,
  };

  /* technique 12: a halo around each light, drawn as a capsule from A to B so that sign boards glow along their length */
  DC.GLOW = {
    vert:
      COMMON +
      /* glsl */ `
uniform mat4 projectionMatrix; uniform vec2 uGlowK; uniform float uFogDen;
in vec3 position; in vec4 aA; in vec4 aB; in vec4 aC; in vec3 aD;    // A + radius | B + sign? | colour + gain | facing
out vec2 vQ; out float vL; out vec3 vG;
void main(){
  vec3 M = (aA.xyz+aB.xyz)*.5, T = cameraPosition - M;
  float d = length(T), g = aC.a * mix(uGlowK.x, uGlowK.y, aB.w);
  g *= smoothstep(-.05,.22, dot(T/d, aD)) * exp(-d*uFogDen*.8) * smoothstep(75.,55.,d) * smoothstep(.6,1.6,d);
  vG = aC.rgb*g;
  vec3 a = (viewMatrix*vec4(bend(aA.xyz),1.)).xyz, b = (viewMatrix*vec4(bend(aB.xyz),1.)).xyz;
  if (g < .004 || max(a.z,b.z) > -.4) { gl_Position = vec4(2.,2.,2.,1.); vQ = vec2(0.); vL = 0.; return; }
  vec2 s = b.xy/-b.z - a.xy/-a.z;
  s = length(s) < 1e-4 ? vec2(1.,0.) : normalize(s);
  float r = max(aA.w, d*.028);                         // glare lives in the eye: it stops shrinking with distance
  vL = distance(a,b)/r;
  vec3 p = position.x > 0. ? b : a;
  p.xy += (s*position.x + vec2(-s.y,s.x)*position.y)*r;
  p *= 1. - min(.35, .3*r+.1)/d;                       // a little towards the eye, so the lamp body does not cut the halo
  vQ = vec2(position.x > 0. ? vL+1. : -1., position.y);
  gl_Position = projectionMatrix*vec4(p,1.);
}`,
    frag:
      COMMON +
      /* glsl */ `
in vec2 vQ; in float vL; in vec3 vG; out vec4 o;
void main(){
  float q = length(vec2(max(max(-vQ.x, vQ.x-vL), 0.), vQ.y));
  if (q > 1.) discard;
  float a = (exp(-q*q*5.)*.42 + exp(-q*q*45.)*.75) * smoothstep(1.,.6,q);
  o = vec4(vG*a, 1.);
}`,
  };

  /* technique 14: a headlight cone in wet air. The ray's path inside the cone is solved exactly and sampled three times. */
  DC.BEAM = {
    vert:
      COMMON +
      /* glsl */ `
uniform mat4 projectionMatrix;
in vec3 position; in vec4 aO; in vec4 aX;                           // lamp + length | axis + end radius
in float aGain; out vec3 vW; flat out vec4 vO; flat out vec4 vX; flat out float vGain;
void main(){
  vec3 A = aX.xyz, S = normalize(cross(A, vec3(0.,1.,0.))), U = cross(S, A);
  vW = aO.xyz + A*(position.z*aO.w) + (S*position.x + U*position.y)*mix(.06, aX.w, position.z);
  vO = aO; vX = aX; vGain = aGain;
  gl_Position = projectionMatrix*viewMatrix*vec4(bend(vW),1.);
}`,
    frag:
      COMMON +
      /* glsl */ `
in vec3 vW; flat in vec4 vO; flat in vec4 vX; flat in float vGain; out vec4 o;
uniform float uFogDen;
void main(){
  vec3 A = vX.xyz, D = normalize(vW-cameraPosition);
  float k = (vX.w-.06)/vO.w, h0 = .06/k, k2 = 1.+k*k, H = h0+vO.w;
  vec3 w = vW - (vO.xyz - A*h0);
  float da = dot(D,A), wa = dot(w,A), a = 1.-k2*da*da, b = dot(w,D)-k2*wa*da, c = dot(w,w)-k2*wa*wa;
  float t = da > 0. ? (H-wa)/da : (h0-wa)/min(da,-1e-4);
  if (a > 1e-4) t = min(t, (-b+sqrt(max(b*b-a*c,0.)))/a);
  if (D.y < 0.) t = min(t, -vW.y/D.y);                            // the road ends it
  t = clamp(t, 0., vO.w*1.2);
  float s = 0.;
  for (int i=0;i<3;i++) {
    vec3 p = w + D*(t*(float(i)+.5)/3.);
    float h = dot(p,A), q = max(dot(p,p)-h*h,0.)/(k*k*h*h+1e-4);
    float e = max(1.-q,0.);
    s += e*e*(1.-smoothstep(.35*H,H,h))/(1.+h*h*.10);
  }
  float g = s/3.*t*vGain*2.4*exp(-distance(cameraPosition,vW)*uFogDen);
  g *= smoothstep(.3,1.5,distance(cameraPosition,vW));
  o = vec4(vec3(1.,.90,.72)*(.42*g/(.7+g)), 1.);
}`,
  };

  /* technique 9: the finished opaque picture, copied from the frame buffer and read back with a small offset */
  DC.HAZE = {
    vert:
      COMMON +
      /* glsl */ `
uniform mat4 projectionMatrix, modelMatrix; in vec3 position; in vec2 uv; out vec2 vQ;
void main(){ vQ = uv; gl_Position = projectionMatrix*viewMatrix*vec4(bend((modelMatrix*vec4(position,1.)).xyz),1.); }`,
    frag:
      COMMON +
      /* glsl */ `
in vec2 vQ; out vec4 o;
uniform sampler2D tCopy; uniform vec4 uRect; uniform vec2 uView; uniform float uAmp;
void main(){
  float m = smoothstep(0.,.18,vQ.x)*smoothstep(1.,.82,vQ.x)*smoothstep(0.,.12,vQ.y)*smoothstep(1.,.5,vQ.y);
  vec2 d = vec2(sin(vQ.y*31.-uTime*9.)+sin(vQ.y*17.+vQ.x*11.-uTime*6.), .6*sin(vQ.x*23.+uTime*5.)+.6*cos(vQ.y*26.-uTime*8.))*.5;
  vec2 p = gl_FragCoord.xy + d*uAmp*uView*m;
  p = clamp(p, uRect.xy+.5, uRect.xy+uRect.zw-.5) - uRect.xy;
  o = vec4(texture(tCopy, p/vec2(textureSize(tCopy,0))).rgb, 1.);
}`,
  };

  /* technique 11: a spinning wheel seen through an open shutter */
  DC.WHEEL = {
    vert: DC.HAZE.vert,
    frag:
      COMMON +
      FLAT_OUT +
      /* glsl */ `
in vec2 vQ; out vec4 o;
uniform float uSpin; uniform vec3 uSkyAmb, uSun;
void main(){
  vec2 q = vQ*2.-1.; float r = length(q);
  if (r > 1.) discard;
  float cover = mix(.85, .34, smoothstep(.22,.55,r)) + .5*smoothstep(.86,.94,r);     // time-averaged spoke coverage by radius
  float arc = .5+.5*cos(atan(q.y,q.x)*5.+uTime*3.);
  cover *= 1. + (arc-.5)*.22*(1.-uSpin*.7);
  vec3 c = vec3(.34,.35,.37)*(uSkyAmb*1.1+uSun*.14)*(.75+.5*exp(-pow((r-.9)*14.,2.)));
  o = vec4(show(c), clamp(cover,0.,1.)*uSpin);
}`,
  };

  /* contact shadow under vehicles */
  DC.BLOB = {
    vert: DC.HAZE.vert,
    frag:
      COMMON +
      /* glsl */ `
in vec2 vQ; out vec4 o; uniform float uDark;
void main(){ vec2 q = abs(vQ*2.-1.); vec2 e = smoothstep(vec2(1.), vec2(.25,.45), q); o = vec4(0.,0.,0., uDark*e.x*e.y); }`,
  };

  DC.RAIN = {
    vert:
      COMMON +
      /* glsl */ `
uniform mat4 projectionMatrix; in vec3 position; in float aEnd; out float vA;   // position = random seed 0..1
uniform vec3 uCamVel;
void main(){
  vec3 vel = vec3(.7, -9.5, .4);
  vec3 box = vec3(9., 7., 13.);
  vec3 p = position*box + vel*uTime*(.85+.3*position.x);
  vec3 o_ = cameraPosition - box*vec3(.5,.45,.92);
  p = o_ + mod(p - o_, box);
  p -= (vel - uCamVel)*aEnd*.021;
  vA = (1.-aEnd)*.8*smoothstep(.4,2.,length(p-cameraPosition));
  gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
}`,
    frag: /* glsl */ `precision highp float; in float vA; out vec4 o; void main(){ o = vec4(vec3(.62,.60,.58), vA*.42); }`,
  };
})();
