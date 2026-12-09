// Frame-gap totals since the last resetHitch() plus the long-frame attributions from the log.
const b = window.__gb3ds;
const h = b.hitch;
const lines = (document.getElementById('log')?.textContent || '').split(String.fromCharCode(10));
const frames = lines.filter((l) => l.includes('chiamata lenta: frame')).map((l) => l.replace(/^.*chiamata lenta: /, ''));
return {
  s: h.seconds, ticks: h.ticks, avgTick: +(h.tickMs / Math.max(1, h.ticks)).toFixed(2),
  gaps25_50_100_250_1000: h.gaps, lostMs: h.lostMs, glCallsPerTick: Math.round(h.glCalls / Math.max(1, h.ticks)),
  vsync0_1_2: b.vsync, loop: b.perfHistory?.at(-1)?.loop,
  contextLost: b.contextLost || 0, audio: b.audio, modes: b.perfHistory.slice(-15).map((p) => (p.loop || "").split(" ")[0][0]).join(""),
  longFrames: frames.length, worst: frames.sort((a, c) => (+c.match(/(\d+)ms$/)?.[1] || 0) - (+a.match(/(\d+)ms$/)?.[1] || 0)).slice(0, 12),
};
