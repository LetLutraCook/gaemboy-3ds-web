const t = (document.querySelector('info-view')?.shadowRoot?.textContent || '');
const i = t.indexOf('Log Messages');
const lines = t.slice(i).split(/(?=\[\d+:\d+:\d+\/)|(?=GpuProcessHost)/).filter((l) => l.trim());
const errs = lines.filter((l) => /dynamic (vertex|pixel) executable|GPU process crashed|error X\d+|Error X\d+/i.test(l));
return [errs.length, errs.slice(-6).map((l) => l.replace(/\s+/g, ' ').slice(0, 700))];
