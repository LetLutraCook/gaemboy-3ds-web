// Test-only: prepended to a copy of gaemboy3ds.js. In every thread, records the source of each vertex
// shader passed to WebGL and posts it to the local test server (/__dump), one file per unique source.
(() => {
  const proto = globalThis.WebGL2RenderingContext?.prototype;
  if (!proto || proto.__hooked) return;
  proto.__hooked = true;
  const seen = new Set();
  const types = new WeakMap();
  const origCreate = proto.createShader;
  proto.createShader = function (type) { const s = origCreate.call(this, type); if (s) types.set(s, type); return s; };
  const origSource = proto.shaderSource;
  proto.shaderSource = function (shader, src) {
    const type = types.get(shader) === this.VERTEX_SHADER ? 'vs' : 'fs';
    let h = 0;
    for (let i = 0; i < src.length; i++) h = (Math.imul(h, 31) + src.charCodeAt(i)) | 0;
    const key = `${type}-${(h >>> 0).toString(16)}`;
    if (!seen.has(key)) {
      seen.add(key);
      fetch(`/__dump?name=${key}.glsl`, { method: 'POST', body: src }).catch(() => {});
    }
    return origSource.call(this, shader, src);
  };
})();
