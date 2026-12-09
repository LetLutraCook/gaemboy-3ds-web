const gl = document.createElement('canvas').getContext('webgl2');
const ext = gl.getExtension('WEBGL_debug_shaders');
const src = await fetch('/shaders/vs-e951e40d.glsl').then((r) => r.text());
const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, src); gl.compileShader(vs);
const hlsl = ext.getTranslatedShaderSource(vs);
await fetch('/__dump?name=vs-e951e40d.hlsl', { method: 'POST', body: hlsl });
return hlsl.split('\n').length;
