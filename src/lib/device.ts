// Som, tela acesa e atalho do iPhone.

let ctx: AudioContext | null = null

/** Precisa ser chamado dentro de um toque do usuário (regra do iOS). */
export function unlockAudio() {
  try {
    // Toca mesmo com o iPhone no modo silencioso (Safari 17+)
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    if (nav.audioSession) nav.audioSession.type = 'playback'
    if (!ctx) ctx = new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    /* sem áudio */
  }
}

export function beep(freq = 880, ms = 150, volume = 0.6) {
  if (!ctx) return
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'square'
  osc.frequency.value = freq
  gain.gain.value = volume
  osc.connect(gain).connect(ctx.destination)
  const t = ctx.currentTime
  gain.gain.setValueAtTime(volume, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000)
  osc.start(t)
  osc.stop(t + ms / 1000 + 0.02)
}

export function finishAlarm() {
  beep(1046, 220)
  setTimeout(() => beep(1318, 220), 260)
  setTimeout(() => beep(1568, 400), 520)
  navigator.vibrate?.([200, 100, 200]) // ignorado no iPhone, útil em outros aparelhos
}

let lock: WakeLockSentinel | null = null

export async function keepScreenOn(on: boolean) {
  try {
    if (on && !lock && 'wakeLock' in navigator) {
      lock = await navigator.wakeLock.request('screen')
      lock.addEventListener('release', () => (lock = null))
    } else if (!on && lock) {
      await lock.release()
      lock = null
    }
  } catch {
    lock = null
  }
}

export function shortcutUrl(name: string, seconds: number) {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${seconds}`
}

export function openShortcut(name: string, seconds: number) {
  window.location.href = shortcutUrl(name, seconds)
}
