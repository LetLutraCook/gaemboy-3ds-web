// Test only: sends this page's WebRTC connection through udp-proxy.mjs (PORTKEY a or b) instead of straight to the other browser.
if (window.__px) return 'already'; const P = window.__px = await (await fetch('http://127.0.0.1:8799/')).json();
const R = RTCPeerConnection.prototype, add = R.addIceCandidate, set = R.setRemoteDescription; window.__pcs = [];
const mk = (u) => ({ candidate: `candidate:1 1 udp 2113937151 ${P.ip} ${P.PORTKEY} typ host generation 0 ufrag ${u}`, sdpMid: '0', sdpMLineIndex: 0, usernameFragment: u });
R.addIceCandidate = async function () {};
R.setRemoteDescription = async function (d) { window.__pcs.push(this); const sdp = d.sdp.split('\r\n').filter(l => !l.startsWith('a=candidate:')).join('\r\n');
  await set.call(this, { type: d.type, sdp }); await add.call(this, mk(/a=ice-ufrag:(\S+)/.exec(sdp)[1])); };
return P.PORTKEY;
