// FEATURES: every Phase 3 technique is a module in js/tech/ that can be switched on or off on its own.
//   ?fx=a,b       force these on            ?nofx=a,b   force these off
//   ?fxall=0      all Phase 3 techniques off (the Phase 2 build)     ?fxall=1  all on
//   localStorage safina.fx = {"id": true|false}  remembered per device
// Otherwise each module's own default for the tier (low = Phone, high = PC high) applies.
const q = new URLSearchParams(location.search);
const list = k => new Set((q.get(k) || '').split(',').map(s => s.trim()).filter(Boolean));
const ON = list('fx'), OFF = list('nofx'), ALL = q.get('fxall');
import { PROFILE } from './profiles.js';
let stored = {}; try { stored = JSON.parse(localStorage.getItem('safina.fx') || '{}') || {}; } catch { stored = {}; }
export function enabled(mod, high) {
  const id = mod.id;
  if (OFF.has(id)) return false;
  if (ON.has(id)) return true;
  if (ALL === '0') return false;
  if (ALL === '1') return true;
  if (PROFILE && id in PROFILE.fx) return PROFILE.fx[id];
  if (id in stored) return !!stored[id];
  return !!(high ? mod.defaults.high : mod.defaults.low);
}
