const gl = document.createElement('canvas').getContext('webgl2');
if (!gl) return 'no webgl2';
const e = gl.getExtension('WEBGL_debug_renderer_info');
return gl.getParameter(e.UNMASKED_RENDERER_WEBGL);
