let src = await fetch('/shaders/vs-e951e40d.glsl').then((r) => r.text());
src = src.replace(/\b(\w+)\.xyzw = /g, '$1 = ');
const gl = document.createElement('canvas').getContext('webgl2');
const ext = gl.getExtension('WEBGL_debug_shaders');
const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, src); gl.compileShader(vs);
await fetch('/__dump?name=vs-e951e40d-noxyzw.hlsl', { method: 'POST', body: ext.getTranslatedShaderSource(vs) });
return 'ok';
