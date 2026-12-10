document.getElementById('open-menu').click(); document.querySelectorAll('#game-menu details').forEach(d=>d.open=true); await new Promise(r=>setTimeout(r,800)); const m=document.getElementById('game-menu'); m.style.maxHeight='none';
return m.innerText;
