// Phase 5 (CPU profiles): a light terrain shader for the main terrain and the outer ring.
// The full terrain material (MeshStandardMaterial + sand, ripple, wetness and track patches, plus cascaded shadows)
// is about 60% of a Phone-tier frame in SwiftShader. This keeps the same colour logic in cut-down form:
// 2 texture reads instead of 6+, no value noise, Lambert sun + hemisphere sky instead of PBR + PMREM,
// the per-vertex dune shadow (aShade) instead of shadow maps. Fog goes through three's fog chunks, so the
// height_fog patch still applies when that technique is on.
import { register } from './index.js';
import { SWASH_GLSL } from '../world.js';
export default register({
  id: 'lite_terrain', tech: 'P5', label: 'Light terrain shader (CPU profiles)', defaults: { low: false, high: false },
  init(ctx) {
    const { THREE, terrain, outer, skyU, shared, tex, scene } = ctx;
    const U = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uSunI: { value: 3 }, uEnv: { value: 0.6 }, uFar: { value: 0 },
    }]);
    Object.assign(U, { uSand: { value: tex.sand }, uTime: shared.uTime, uSunDir: skyU.uSunDir, uSunCol: skyU.uSunCol, uZenith: skyU.uZenith, uHorizon: skyU.uHorizon, uGroundCol: skyU.uGroundCol });
    const make = (far) => {
      const u = { ...U, uFar: { value: far ? 1 : 0 } };
      const m = new THREE.ShaderMaterial({
        uniforms: u, fog: true, lights: false,
        vertexShader: `#include <fog_pars_vertex>
          attribute float aShade; attribute float aTrack; attribute float aCurv;
          varying vec3 vWp; varying vec3 vN; varying float vShade; varying float vTrack; varying float vCurv;
          void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWp = wp.xyz; vN = normalize(mat3(modelMatrix) * normal);
            vShade = aShade; vTrack = aTrack; vCurv = aCurv;
            vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: SWASH_GLSL + `
          #include <common>
          #include <fog_pars_fragment>
          uniform sampler2D uSand; uniform float uTime, uSunI, uEnv, uFar;
          uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uGroundCol;
          varying vec3 vWp; varying vec3 vN; varying float vShade; varying float vTrack; varying float vCurv;
          void main(){
            vec3 n = normalize(vN);
            vec2 tp = vWp.xz;
            float m = texture2D(uSand, tp*0.0045).a;
            vec3 sand = mix(vec3(0.61,0.38,0.155), vec3(0.78,0.54,0.28), smoothstep(0.1, 0.9, m));
            float slope = 1.0 - n.y;
            sand = mix(sand, sand*vec3(1.05,0.86,0.66), smoothstep(0.12, 0.45, slope)*0.55);
            float crest = clamp(-vCurv, 0.0, 1.0), hollow = clamp(vCurv, 0.0, 1.0);
            sand = mix(sand, vec3(0.84,0.64,0.38), crest*0.45);
            sand *= mix(vec3(1.0), vec3(0.97,0.84,0.7), hollow*0.6);
            if (uFar < 0.5) {
              float rip = texture2D(uSand, tp*0.3).b;
              float near = 1.0 - smoothstep(30.0, 160.0, length(vWp - cameraPosition));
              sand *= mix(1.0, 0.95 + 0.1*rip, near);
              float lvl = swashLevel(vWp.x, uTime);
              float damp = smoothstep(0.95, 0.18, vWp.y);
              float soaked = smoothstep(lvl + 0.2, lvl + 0.02, vWp.y);
              sand = mix(sand, vec3(0.37,0.255,0.14), damp*0.55);
              sand = mix(sand, vec3(0.21,0.145,0.085), soaked*0.65);
              sand = mix(sand, sand*vec3(0.86,0.82,0.78), vTrack*0.55);
            }
            // analytic wind ripples (same bands as the full shader): one texture read for the warp
            float dist = length(vWp - cameraPosition);
            float midF = 1.0 - smoothstep(110.0, 420.0, dist);
            if (midF > 0.0) {
              vec2 wdir = vec2(0.94, 0.34);
              float rPh = dot(tp, wdir)*2.3 + texture2D(uSand, tp*0.011).a*7.0;
              float rS = sin(rPh) + 0.35*sin(2.0*rPh), rG = cos(rPh) + 0.7*cos(2.0*rPh);
              float ripK = (1.0 - vTrack*0.8) * smoothstep(0.3, 1.0, vWp.y) * midF;
              sand *= mix(1.0, 0.93 + 0.07*rS, ripK);
              n = normalize(n + vec3(wdir.x, 0.0, wdir.y) * (-rG*0.17*ripK));
            }
            float ndl = max(dot(n, uSunDir), 0.0) * (1.0 - vShade*0.82);
            vec3 sky = mix(uGroundCol, mix(uHorizon, uZenith, 0.35), n.y*0.5 + 0.5);
            vec3 col = sand * (uSunCol * uSunI * ndl * RECIPROCAL_PI + sky * uEnv * (1.0 - hollow*0.5));
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #include <fog_fragment>
          }`,
      });
      m.userData.liteTerrain = true;
      return m;
    };
    const makeV = (far) => {
      // vertex-lit variant: colour, sun and sky light per vertex; only the wind ripples (ALU, no texture) per pixel
      const u = { ...U, uFar: { value: far ? 1 : 0 } };
      const m = new THREE.ShaderMaterial({
        uniforms: u, fog: true, lights: false,
        vertexShader: SWASH_GLSL + `
          #include <common>
          #include <fog_pars_vertex>
          uniform sampler2D uSand; uniform float uTime, uSunI, uEnv, uFar;
          uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uGroundCol;
          attribute float aShade; attribute float aTrack; attribute float aCurv;
          varying vec3 vAlb; varying vec3 vSun; varying vec3 vAmb; varying float vNdl; varying float vWdS; varying float vRipK; varying float vWarp; varying vec2 vXZ;
          void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vec3 n = normalize(mat3(modelMatrix) * normal);
            vec2 tp = wp.xz; vXZ = tp;
            float mm = texture2D(uSand, tp*0.0045).a;
            vec3 sand = mix(vec3(0.61,0.38,0.155), vec3(0.78,0.54,0.28), smoothstep(0.1, 0.9, mm));
            sand = mix(sand, sand*vec3(1.05,0.86,0.66), smoothstep(0.12, 0.45, 1.0 - n.y)*0.55);
            float crest = clamp(-aCurv, 0.0, 1.0), hollow = clamp(aCurv, 0.0, 1.0);
            sand = mix(sand, vec3(0.84,0.64,0.38), crest*0.45);
            sand *= mix(vec3(1.0), vec3(0.97,0.84,0.7), hollow*0.6);
            if (uFar < 0.5) {
              float lvl = swashLevel(wp.x, uTime);
              sand = mix(sand, vec3(0.37,0.255,0.14), smoothstep(0.95, 0.18, wp.y)*0.55);
              sand = mix(sand, vec3(0.21,0.145,0.085), smoothstep(lvl + 0.2, lvl + 0.02, wp.y)*0.65);
              sand = mix(sand, sand*vec3(0.86,0.82,0.78), aTrack*0.55);
            }
            vAlb = sand;
            float sh = 1.0 - aShade*0.82;
            vSun = uSunCol * uSunI * RECIPROCAL_PI * sh;
            vNdl = dot(n, uSunDir);
            vWdS = dot(vec3(0.94, 0.0, 0.34), uSunDir);
            vAmb = mix(uGroundCol, mix(uHorizon, uZenith, 0.35), n.y*0.5 + 0.5) * uEnv * (1.0 - hollow*0.5);
            float dist = length(wp.xyz - cameraPosition);
            vRipK = (1.0 - aTrack*0.8) * smoothstep(0.3, 1.0, wp.y) * (1.0 - smoothstep(110.0, 420.0, dist)) * (1.0 - uFar);
            vWarp = texture2D(uSand, tp*0.011).a*7.0;
            vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: `
          #include <common>
          #include <fog_pars_fragment>
          varying vec3 vAlb; varying vec3 vSun; varying vec3 vAmb; varying float vNdl; varying float vWdS; varying float vRipK; varying float vWarp; varying vec2 vXZ;
          void main(){
            float ndl = vNdl, alb = 1.0;
            if (vRipK > 0.01) {
              float rPh = dot(vXZ, vec2(0.94, 0.34))*2.3 + vWarp;
              float rS = sin(rPh) + 0.35*sin(2.0*rPh), rG = cos(rPh) + 0.7*cos(2.0*rPh);
              alb = mix(1.0, 0.93 + 0.07*rS, vRipK);
              ndl += -rG*0.17*vRipK*vWdS;
            }
            vec3 col = vAlb * alb * (vSun * max(ndl, 0.0) + vAmb);
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #include <fog_fragment>
          }`,
      });
      m.userData.liteTerrain = true;
      return m;
    };
    const V = !!ctx.W.profile?.liteVertex;
    const mNear = V ? makeV(false) : make(false), mFar = V ? makeV(true) : make(true);
    if (!ctx.W.profile?.liteOuterOnly) { terrain.material = mNear; terrain.receiveShadow = false; }   // CPU Balanced keeps the full shader up close
    outer.material = mFar; outer.receiveShadow = false;
    this._mats = [mNear, mFar];
  },
  frame(ctx) {
    const l = ctx.csm?.lights?.[0], env = ctx.scene.environmentIntensity ?? 0.6;
    for (const m of this._mats || []) { if (l) m.uniforms.uSunI.value = l.intensity; m.uniforms.uEnv.value = env * 1.15; }
  },
});
