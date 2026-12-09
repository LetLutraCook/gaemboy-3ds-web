// Bisect helper: loads the failing vertex shader, applies the transformations named in VARIANT
// (comma separated, substituted by the runner) and runs the standalone D3D11 draw test.
const VARIANT = 'outsetter'.split(',');
let src = await fetch('/shaders/vs-e951e40d.glsl').then((r) => r.text());
const replaceFn = (name, body) => {
  const re = new RegExp(`(vec4 ${name}\\([^)]*\\) \\{)[\\s\\S]*?\\n\\}`);
  if (!re.test(src)) throw new Error('function not found: ' + name);
  src = src.replace(re, `$1\n${body}\n}`);
};
for (const v of VARIANT) {
  if (v === 'nosan') replaceFn('sanitize_mul', '    return lhs * rhs;');
  if (v === 'noisnan') replaceFn('sanitize_mul', '    vec4 product = lhs * rhs;\n    return mix(product, vec4(0.0), equal(lhs * 0.0, lhs * 0.0) == bvec4(false));');
  if (v === 'nooffset') replaceFn('get_offset_register', '    return uniforms.f[0];');
  if (v === 'noxyzw') src = src.replace(/\b(\w+)\.xyzw = /g, '$1 = ');
  if (v === 'outsetter') {
    // vs_out_attrN.<mask> = expr;  ->  set_vs_out_attrN(<full vec4 with mask applied>)
    const decl = [];
    src = src.replace(/^vec4 (vs_out_attr\d+);$/gm, (m, n) => { decl.push(n); return m; });
    src = src.replace(/\b(vs_out_attr\d+)(?:\.(xyzw|[xyzw]{1,4}))? = ([^;]+);/g, (m, n, mask, expr) => {
      if (!mask || mask === 'xyzw') return `set_${n}(vec4(${expr}));`;
      return `{ vec4 _t = ${n}; _t.${mask} = ${expr}; set_${n}(_t); }`;
    });
    const helpers = decl.map((n) => `void set_${n}(vec4 v) { ${n} = v; }`).join('\n');
    src = src.replace(/(vec4 GetVertexQuaternion\(\))/, `${helpers}\n$1`);
  }
  if (v === 'offsetclamp') replaceFn('get_offset_register', '    int idx = clamp(base_index + offset, 0, 95);\n    return uniforms.f[idx];');
}
const gl = document.createElement('canvas').getContext('webgl2'); const ext = gl.getExtension('WEBGL_debug_shaders'); const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, src); gl.compileShader(vs); await fetch('/__dump?name=v-outsetter.hlsl', { method: 'POST', body: ext.getTranslatedShaderSource(vs) }); const r = 'dumped';
return r;
