// Only one thing should be speaking at a time. Each player claims the floor
// when it starts; everyone else stops. (The full-lesson player and the
// phrase player live on the same page and would otherwise overlap.)

type Listener = (owner: object) => void

const listeners = new Set<Listener>()

/** Announce that `owner` is about to play; other players stop themselves. */
export function claimAudio(owner: object): void {
  for (const listener of listeners) listener(owner)
}

/** Calls `onOtherStarts` whenever a different owner claims the floor. */
export function onAudioClaim(self: object, onOtherStarts: () => void): () => void {
  const listener: Listener = (owner) => {
    if (owner !== self) onOtherStarts()
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
