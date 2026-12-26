(() => {
  const realNow = performance.now.bind(performance), realRAF = window.requestAnimationFrame.bind(window);
  let manual = false, vt = 0, q = [];
  window.__vt = {
    enable() { manual = true; vt = realNow(); },
    step(ms) { vt += ms; const cbs = q; q = []; for (const f of cbs) f(vt); return cbs.length; },
  };
  performance.now = () => (manual ? vt : realNow());
  window.requestAnimationFrame = (f) => (manual ? (q.push(f), 1) : realRAF((t) => (manual ? q.push(f) : f(t))));
})();
