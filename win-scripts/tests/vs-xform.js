// Runs vs-time on the big VS with each transform variant (string ops only).
const NL = String.fromCharCode(10);
const replaceFn = (src, sig, body) => { const a = src.indexOf(sig); if (a < 0) throw new Error('nf ' + sig); const b = src.indexOf(NL + '}' + NL, a); return src.slice(0, a) + sig + NL + body + src.slice(b); };
const variants = {
  base: (s) => s,
  plainmul: (s) => replaceFn(s, 'vec4 sanitize_mul(vec4 lhs, vec4 rhs) {', '    return lhs * rhs;'),
  clampmul: (s) => replaceFn(s, 'vec4 sanitize_mul(vec4 lhs, vec4 rhs) {', '    const float M = 3.4028235e38;' + NL + '    return clamp(lhs, -M, M) * clamp(rhs, -M, M);'),
};
const out = {};
for (const [k, f] of Object.entries(variants)) {
  const times = [];
  for (const name of ['vs-ca9a87e8.glsl', 'vs-10af751.glsl']) {
    let src = (await fetch('/shaders/' + name).then((r) => r.text())).split(String.fromCharCode(13)).join('');
    src = f(src) + NL + '// nonce ' + Math.random();
    const t0 = performance.now();
    const r = await window.testVs(name, src);
    times.push(r.result + ' ' + Math.round(performance.now() - t0 - 300));
  }
  out[k] = times.join(' | ');
}
return out;
