// The 48-byte vendor constant the handshake digest needs is not distributed with this repository.
// Without it no digest is computed and Frame B is never offered for a novel challenge.
export const t0: Uint8Array | null = null;
