const t = (document.querySelector('info-view')?.shadowRoot?.textContent || '');
const m = t.match(/Error compiling dynamic vertex executable:[\s\S]{0,1500}/);
return m ? m[0].replace(/\s+/g, ' ') : 'no fxc error found';
