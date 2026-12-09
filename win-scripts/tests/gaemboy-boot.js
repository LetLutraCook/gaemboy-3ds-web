// Loads /_roms/nsmb2.3ds into the GAEMBOY page as if picked by hand, then samples the stats panel.
// Evaluated by edge-cdp.mjs inside an async function.
const stats = () => {
  const o = {};
  document.querySelectorAll('[id^="s-"]').forEach((e) => { o[e.id] = e.textContent; });
  o.game = document.getElementById('game-status')?.textContent;
  o.log = (document.getElementById('log')?.textContent || '').split('\n').slice(-8);
  return o;
};
if (!window.__bootStarted) {
  window.__bootStarted = true;
  const blob = await fetch('/_roms/nsmb2.3ds').then((r) => r.blob());
  const dt = new DataTransfer();
  dt.items.add(new File([blob], 'nsmb2.3ds'));
  const inp = document.getElementById('file');
  inp.files = dt.files;
  inp.dispatchEvent(new Event('change', { bubbles: true }));
}
const samples = [];
for (let i = 0; i < 6; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const s = stats();
  samples.push({ t: (i + 1) * 5, status: s['s-status'], fps: s['s-fps'], speed: s['s-speed'], ms: s['s-ms'], renderer: s['s-renderer'], game: s.game });
}
return { samples, last: stats() };
