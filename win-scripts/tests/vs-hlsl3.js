const body = (await fetch('/win/tests/_v.js').then(r => r.ok ? r.text() : null));
return body ? 'n/a' : 'n/a';
