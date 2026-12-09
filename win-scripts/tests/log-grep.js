const lines = (document.getElementById('log')?.textContent || '').split('\n');
return lines.filter(l => /context|lost|perso|restor|GL_|webgl|shader cache|async|parallel/i.test(l) && !/Error linking shader/.test(l)).slice(-30);
