// Games that run in lockstep freeze for several frames whenever the other player's input is a
// little late. For the ones known here, the worker holds back the next emulated frame until the
// input it needs has arrived, so a slow or uneven connection costs milliseconds instead of frames.
//
// New Super Mario Bros. 2 sends one packet per frame with the inputs of 6 steps: entry count (6),
// entry size (6), 0x10, slot of the oldest step in an 8-step history, its number (u32), then each
// entry's slot and a flag. Offsets are in a WIFI frame (gaemboy3ds-room.js), whose data begins at 15. Each console freezes while it is
// 3 steps ahead of the last packet it received.
const u32 = (f, at) => (f[at] | (f[at + 1] << 8) | (f[at + 2] << 16) | (f[at + 3] << 24)) >>> 0;
const ALLOWED_LEAD = 2; // before a frame runs

// The newest step in a packet, or 0 for anything else.
export function lockstep(frame) {
  if (frame.length < 300 || frame[1] !== 1) return 0;
  const at = frame[58] === 4 && frame[59] === 0x0c ? 84 : frame[58] === 5 && frame[59] === 0x08 ? 80 : 0;
  if (!at || frame[at - 3] !== 6 || frame[at - 2] !== 6 || frame[at - 1] !== 0x10) return 0;
  for (let i = 0; i < 6; i++) if (frame[at + 5 + 2 * i] !== (frame[at] + i) % 8) return 0;
  return u32(frame, at + 1) + 5;
}

// The other player's step that must have arrived before the frame after this packet runs.
export const stepNeeded = (frame) => {
  const step = lockstep(frame);
  return step > ALLOWED_LEAD ? step - ALLOWED_LEAD : 0;
};
