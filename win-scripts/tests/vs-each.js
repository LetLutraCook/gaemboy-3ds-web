// Runs window.testVs on every captured vertex shader (names passed in window.__vsNames or the default list),
// stopping at the first context loss.
const names = window.__vsNames || ['vs-17f0fd6c.glsl', 'vs-1f67346f.glsl', 'vs-371cf060.glsl', 'vs-3781a1ce.glsl',
  'vs-41d58475.glsl', 'vs-630770a.glsl', 'vs-e951e40d.glsl', 'vs-ea73f5e0.glsl'];
const out = [];
for (const n of names) {
  const r = await window.testVs(n);
  out.push(r);
  if (r.result === 'CONTEXT LOST') break;
}
return out;
