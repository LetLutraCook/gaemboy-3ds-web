const lines = (document.getElementById('log')?.textContent || '').split('\n');
return lines.filter(l => !/SetSemaphore|STUBBED\) called command=0X00000004/.test(l)).slice(-45);
