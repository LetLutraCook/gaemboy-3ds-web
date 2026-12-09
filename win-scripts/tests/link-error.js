const text = document.getElementById('log')?.textContent || '';
const i = text.indexOf('Error linking shader');
if (i < 0) return 'no link error in log';
const chunk = text.slice(i, i + 6000).split('\n');
// keep error lines and anything mentioning ERROR / error / limit / exceed, plus first lines
return chunk.filter((l, k) => k < 6 || /error|ERROR|exceed|limit|too many|varying|uniform|register|maximum/i.test(l)).slice(0, 40);
