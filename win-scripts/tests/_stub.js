// Stubs the named bool functions (comma list in STUBS) of the failing VS to "return false;" and runs the D3D11 draw test.
const STUBS = 'sub_239_315'.split(',').filter(Boolean);
const NL = String.fromCharCode(10);
let src = (await fetch('/shaders/vs-e951e40d.glsl').then((r) => r.text())).split(String.fromCharCode(13)).join('');
for (const name of STUBS) {
  const head = NL + 'bool ' + name + '() {';
  const a = src.indexOf(head);
  if (a < 0) return 'not found ' + name;
  const b = src.indexOf(NL + '}' + NL, a);
  src = src.slice(0, a) + head + NL + '    return false;' + src.slice(b);
}
window.__lastSrc = src;
return await window.testVs('stub:' + STUBS.join('+'), src);
