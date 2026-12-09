return (document.getElementById('log')?.textContent||'').split(String.fromCharCode(10)).filter(l=>/stream buffer|ANGLE|renderer|GL_RENDERER/i.test(l)).slice(0,6);
