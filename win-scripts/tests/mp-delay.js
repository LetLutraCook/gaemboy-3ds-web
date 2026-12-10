// Test only: delays everything this page sends to the room by DELAY ms (WebSocket and WebRTC).
if (!window.__mpReal) { window.__mpReal = [WebSocket.prototype.send, RTCDataChannel.prototype.send]; }
const d = DELAY; [WebSocket, RTCDataChannel].forEach((c, i) => { const real = window.__mpReal[i];
  c.prototype.send = d ? function (data) { const at = performance.now() + d; const t = this; setTimeout(function f() { performance.now() < at - 0.5 ? setTimeout(f, 0) : real.call(t, data); }, d - 4); } : real; });
return d;
