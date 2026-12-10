return (document.getElementById('log')?.textContent||'').split(String.fromCharCode(10)).filter(l=>/slow call|Warming|warm-up|warmup/i.test(l) && !/: frame/.test(l)).slice(0,60);
