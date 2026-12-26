// Diagnostics only (never on by default): ?diag_hide=sky,terrain,outer,sea,trucks,world,particles,hud hides parts of the
// frame so their real-time cost can be measured. Not a technique.
import { register } from './index.js';
const H = new Set((new URLSearchParams(location.search).get('diag_hide') || '').split(',').filter(Boolean));
export default register({
  id: 'diag', tech: 'diag', label: 'Diagnostics', defaults: { low: H.size > 0, high: H.size > 0 },
  init(ctx) {
    const { scene, cars, sky, terrain, outer, sea, fx } = ctx;
    const carRoots = new Set(cars.map(c => c.model.root));
    this._hide = [];
    if (H.has('sky')) this._hide.push(sky);
    if (H.has('terrain')) this._hide.push(terrain);
    if (H.has('outer')) this._hide.push(outer);
    if (H.has('sea')) this._hide.push(sea);
    if (H.has('trucks')) for (const r of carRoots) this._hide.push(r);
    if (H.has('particles') && fx?.points) this._hide.push(fx.points);
    if (H.has('world')) for (const c of scene.children) if (![sky, terrain, outer, sea].includes(c) && !carRoots.has(c) && (c.isMesh || c.isGroup || c.isPoints) && !(c.name || '').startsWith('truck_batch')) this._hide.push(c);
    if (H.has('hud')) for (const id of ['hud', 'mini', 'minimap']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }
  },
  frame() { for (const o of this._hide || []) o.visible = false; },
});
