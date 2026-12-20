import { Sound } from '../audio/sound.ts'

export const preferencesKey = 'jellyracer.v1.preferences'

export function preferences() {
  try {
    return JSON.parse(localStorage.getItem(preferencesKey) || '{}') ?? {}
  } catch {
    return {}
  }
}

// The first gesture can arrive while the GPU is still building the city.
// Mouse down and touch release are different activation events on phones.
export function prepareSound() {
  const sound = new Sound()
  const { radio } = sound
  const prefs = preferences()
  sound.enabled = prefs.muted !== true
  if (typeof prefs.volume === 'number' && prefs.volume >= 0 && prefs.volume <= 1) sound.volume = prefs.volume
  radio.enabled = prefs.music !== false
  if (typeof prefs.musicVolume === 'number' && prefs.musicVolume >= 0 && prefs.musicVolume <= 1)
    radio.volume = prefs.musicVolume
  radio.start(!sound.enabled)
  // A tap on the loading screen can precede this module on cold loads.
  if (navigator.userActivation?.hasBeenActive) void sound.unlock()
  const activate = (event: Event) => {
    if (event.target instanceof Element && event.target.closest('#radio,#audio')) return
    if (
      event instanceof KeyboardEvent &&
      (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.code === 'KeyM')
    )
      return
    void sound.unlock()
  }
  for (const name of ['pointerdown', 'touchend', 'click', 'keydown']) {
    window.addEventListener(name, activate, { capture: true, passive: true })
  }
  return sound
}
