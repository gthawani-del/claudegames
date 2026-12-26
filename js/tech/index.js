// Phase 3 technique registry. Each module: { id, tech, label, defaults:{low,high},
//   early?(ctx)            before the world is built (ShaderChunk patches, loading baked data)
//   post?: { uniforms, decl, uv, color, pre(post, ctx) }   snippets spliced into the final post shader
//   init?(ctx)             after world, trucks and lights exist
//   frame?(ctx, dt)        every simulation step, after the cameras and shadows update }
// Post GLSL: `uv` code may change vec2 uv (d = depth, z = linear depth are known);
// `color` code may change vec3 col (linear HDR, before vignette and tone mapping).
import { enabled } from '../features.js';
const MODS = [];
const reg = (m) => { MODS.push(m); return m; };
export const register = reg;
export function selectTech(high) { return MODS.filter(m => enabled(m, high)); }
export function postExt(active) {
  const ext = { uniforms: {}, decl: '', uv: '', color: '', pre: [] };
  for (const m of active) {
    if (!m.post) continue;
    Object.assign(ext.uniforms, m.post.uniforms || {});
    if (m.post.decl) ext.decl += `\n// ${m.id}\n${m.post.decl}\n`;
    if (m.post.uv) ext.uv += `\n{ // ${m.id}\n${m.post.uv}\n}\n`;
    if (m.post.color) ext.color += `\n{ // ${m.id}\n${m.post.color}\n}\n`;
    if (m.post.pre) ext.pre.push(m.post.pre);
  }
  return ext;
}
export function allTech() { return MODS.slice(); }
