return { lost: (document.getElementById('log')?.textContent||'').split(String.fromCharCode(10)).filter(l=>/lost|perso|restor|ripristin/i.test(l)).slice(0,8) };
