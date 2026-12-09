const t = (document.querySelector('info-view')?.shadowRoot?.textContent || '');
const errs = [...t.matchAll(/\((\d+),(\d+)(?:-(\d+))?\): (?:internal )?error[^\n(]{0,160}/g)].map((m) => m[0].replace(/\s+/g, ' '));
return [...new Set(errs)].slice(0, 20);
