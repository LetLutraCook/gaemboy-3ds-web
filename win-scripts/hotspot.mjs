// Test only: a phone's 5 GHz Wi-Fi hotspot as seen by the devices connected to it. Assumptions, not measurements of a
// particular phone: every packet between two devices crosses the air twice (device -> phone -> device), and all of
// them share one channel. Per crossing: airtime (contention overhead + bytes at the rate), a little queueing jitter,
// link-layer retries (each a short delay), a small chance the packet is lost after all retries, and now and then the
// phone stops forwarding for a while (power saving, a scan, cellular work) and delivers what queued afterwards.
// Each transmitter (a device's, the phone's) sends one packet at a time; the phone's carries what every device
// receives. A packet's second crossing is decided when it is sent, so the phone's queue is approximate.
export const PROFILES = {
  typical: { queueMs: 200, base: 1.2, jitter: 0.8, retry: 0.08, retryMs: 0.6, loss: 0.002, burst: 1.5, rateMbps: 150, overheadMs: 0.12,
    pauseEvery: 4000, pauseMs: [20, 60], stationPauseEvery: 15000, stationPauseMs: [10, 40] },
  busy: { queueMs: 200, base: 2, jitter: 2.5, retry: 0.2, retryMs: 1, loss: 0.01, burst: 3, rateMbps: 60, overheadMs: 0.25,
    pauseEvery: 1500, pauseMs: [30, 120], stationPauseEvery: 5000, stationPauseMs: [20, 80] },
};

// random: () => [0, 1). Times in ms.
export class Hotspot {
  constructor(profile, random = Math.random) {
    this.p = profile; this.random = random;
    this.phoneFree = 0; // when the phone's transmitter is next free (it sends everything to the devices)
    this.pauseUntil = 0; this.nextPause = this.#exp(profile.pauseEvery);
    this.stations = new Map(); // id -> { pauseUntil, nextPause, dropping, lastOut }
    this.stats = { crossings: 0, lost: 0 };
  }
  #exp(mean) { return -Math.log(1 - this.random()) * mean; }
  #between([a, b]) { return a + this.random() * (b - a); }
  #station(id) {
    let s = this.stations.get(id);
    if (!s) this.stations.set(id, s = { pauseUntil: 0, nextPause: this.#exp(this.p.stationPauseEvery), dropping: 0, free: 0 });
    return s;
  }
  #pauses(now, s) {
    while (now >= this.nextPause) { this.pauseUntil = Math.max(this.pauseUntil, this.nextPause + this.#between(this.p.pauseMs)); this.nextPause += this.#exp(this.p.pauseEvery); }
    while (now >= s.nextPause) { s.pauseUntil = Math.max(s.pauseUntil, s.nextPause + this.#between(this.p.stationPauseMs)); s.nextPause += this.#exp(this.p.stationPauseEvery); }
  }
  // One crossing of the air by a packet sent at `now` by or to `station`; the time it arrives, or null.
  // up: from the device to the phone, on the device's own transmitter; otherwise on the phone's.
  #cross(now, bytes, station, up) {
    const p = this.p; const s = this.#station(station);
    this.stats.crossings++;
    this.#pauses(now, s);
    if (s.dropping > 0) { s.dropping--; this.stats.lost++; return null; }
    if (this.random() < p.loss / p.burst) { s.dropping = Math.round(this.#exp(p.burst - 1)); this.stats.lost++; return null; }
    const start = Math.max(now, up ? s.free : this.phoneFree, this.pauseUntil, s.pauseUntil);
    // A full transmit queue drops what does not fit.
    if (start - now > p.queueMs) { this.stats.lost++; this.stats.full = (this.stats.full || 0) + 1; return null; }
    // Packets already waiting for the same transmitter go out together (aggregation): little overhead each.
    const queued = start > now + 0.05;
    let air = (queued ? p.overheadMs * 0.15 : p.overheadMs) + (bytes * 8) / (p.rateMbps * 1000);
    // A retry sends the packet again after a random wait.
    const once = air;
    for (let r = 0; r < 7 && this.random() < p.retry; r++) air += once + this.random() * p.retryMs;
    // The other transmitters on the channel: each one's share of the airtime, roughly.
    air *= 1 + 0.15 * (this.stations.size - 1);
    if (up) s.free = start + air; else this.phoneFree = start + air;
    const at = start + air + p.base / 2 + this.#exp(p.jitter / 2);
    return at;
  }
  // From device `from` to device `to` through the phone: two crossings.
  send(now, bytes, from, to) {
    const atPhone = this.#cross(now, bytes, from, true);
    if (atPhone === null) return null;
    return this.#cross(atPhone, bytes, to, false);
  }
}
