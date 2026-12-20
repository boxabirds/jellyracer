// Shared with the offline capture so engine transients and bass hits have
// the same headroom in the recording as they do in the game.
export const limiter = { threshold: -3, knee: 3, ratio: 15, attack: 0.002, release: 0.14 }
