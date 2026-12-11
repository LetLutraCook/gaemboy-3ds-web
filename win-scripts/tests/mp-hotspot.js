// Test only: this page's WebRTC connections go through hotspot-proxy.mjs as device STATION, and the page reports each
// game frame its emulator sends and receives (time, sender's address, hash, size) to the proxy once a second.
if (window.__hs) return 'already'; window.__hs = 1; const station = 'STATION', proxy = 'http://127.0.0.1:8799';
const R = RTCPeerConnection.prototype, add = R.addIceCandidate, set = R.setRemoteDescription;
const ufrag = (sdp) => /a=ice-ufrag:(\S+)/.exec(sdp)[1];
R.addIceCandidate = async function () {};
R.setRemoteDescription = async function (d) {
  const sdp = d.sdp.split('\r\n').filter((l) => !l.startsWith('a=candidate:')).join('\r\n');
  await set.call(this, { type: d.type, sdp });
  (async () => {
    while (!this.localDescription) await new Promise((r) => setTimeout(r, 20));
    const p = await (await fetch(`${proxy}/pair?me=${ufrag(this.localDescription.sdp)}&other=${ufrag(sdp)}&station=${station}`)).json();
    await add.call(this, { candidate: `candidate:1 1 udp 2113937151 ${p.ip} ${p.port} typ host generation 0`, sdpMid: '0', sdpMLineIndex: 0, usernameFragment: ufrag(sdp) });
  })();
};
const hash = (f) => { let h = 2166136261; for (let i = 0; i < f.length; i++) h = Math.imul(h ^ f[i], 16777619); return h >>> 0; };
const mac = (f, at) => [...f.subarray(at, at + 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
const rows = []; const now = () => Math.round((performance.timeOrigin + performance.now()) * 10) / 10;
const M = window.__gb3ds.multiplayer, out = M.fromEmulator;
const capture = CAPTURE; // also the bytes of what this emulator sends, for replaying it
const b64 = (f) => btoa(String.fromCharCode(...f));
M.fromEmulator = function (f) { if (f[0] === 2 && f.length > 15) rows.push([now(), station, 's', mac(f, 3), mac(f, 9), hash(f), f.length, ...(capture ? [b64(f)] : [])]); return out.call(this, f); };
const { RepeatLink } = await import('./gaemboy3ds-repeat.js?v=37'); const rec = RepeatLink.prototype.receive;
RepeatLink.prototype.receive = function (b) {
  const d = this.deliver; this.deliver = (f) => { if (f[0] === 2 && f.length > 15) rows.push([now(), station, 'r', mac(f, 3), mac(f, 9), hash(f), f.length]); d(f); };
  try { rec.call(this, b); } finally { this.deliver = d; }
};
setInterval(() => { if (rows.length) fetch(`${proxy}/log`, { method: 'POST', body: JSON.stringify(rows.splice(0)) }).catch(() => {}); }, 1000);
return station;
