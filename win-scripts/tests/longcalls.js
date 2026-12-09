return (document.getElementById('log')?.textContent||'').split(String.fromCharCode(10)).filter(l=>/chiamata lenta|Warming|warm-up|warmup/i.test(l) && !/: frame/.test(l)).slice(0,60);
