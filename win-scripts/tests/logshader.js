return (document.getElementById('log')?.textContent||'').split(String.fromCharCode(10)).filter(l=>/shader cache|web shader|Warming|sync|salvat/i.test(l)).slice(0,15);
