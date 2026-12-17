// Som, tela acesa, tamanho do texto e atalho do iPhone. Detalhes e limites do iOS em docs/IOS.md.

let ctx: AudioContext | null = null

/**
 * Como o bipe convive com a música (Spotify, Apple Music). Fica só neste aparelho, como o tamanho do texto.
 * - 'mix' (padrão): toca junto com a música, que não para. No modo silencioso o iPhone cala o bipe.
 * - 'always': toca mesmo no silencioso, mas o iPhone para a música (ela não volta sozinha).
 */
export type SoundMode = 'mix' | 'always'
export const SOUND_MODE_KEY = 'gymapp:som-modo'
export const SOUND_MODE_OPTIONS: { value: SoundMode; label: string }[] = [
  { value: 'mix', label: 'Junto com a música' },
  { value: 'always', label: 'Sempre tocar' },
]

export function readSoundMode(): SoundMode {
  try {
    return localStorage.getItem(SOUND_MODE_KEY) === 'always' ? 'always' : 'mix'
  } catch {
    return 'mix'
  }
}

export function saveSoundMode(mode: SoundMode) {
  try {
    if (mode === 'mix') localStorage.removeItem(SOUND_MODE_KEY)
    else localStorage.setItem(SOUND_MODE_KEY, mode)
  } catch {
    /* modo privado: vale só nesta abertura */
  }
  applyAudioSession(mode)
}

/**
 * Tipo de sessão de áudio do Safari 17+ (navigator.audioSession). No iPhone, 'ambient' vira a categoria
 * AVAudioSessionCategoryAmbient (mistura com outros apps, respeita o silencioso) e 'playback' vira
 * AVAudioSessionCategoryPlayback (toca no silencioso, mas interrompe a música). Ver docs/IOS.md.
 */
export function audioSessionType(mode: SoundMode) {
  return mode === 'always' ? 'playback' : 'ambient'
}

function applyAudioSession(mode: SoundMode) {
  const nav = navigator as Navigator & { audioSession?: { type: string } }
  const type = audioSessionType(mode)
  if (nav.audioSession && nav.audioSession.type !== type) nav.audioSession.type = type
}

/**
 * Libera o som. Precisa ser chamado dentro de um toque do usuário (regra do iOS).
 * Pode ser chamado a cada toque: depois de sair do app (Atalhos, ligação, tela bloqueada) o iOS
 * deixa o áudio "interrompido" e só um toque novo o religa.
 */
export function unlockAudio() {
  try {
    // Antes era sempre 'playback': a cada toque o iPhone parava a música. Agora segue a escolha em Ajustes.
    applyAudioSession(readSoundMode())
    if (!ctx) ctx = new AudioContext()
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  } catch {
    /* sem áudio */
  }
}

export function beep(freq = 880, ms = 150, volume = 0.6) {
  if (!ctx) return
  // "suspended"/"interrupted" depois de voltar ao app: tenta religar (funciona se já houve toque antes)
  if (ctx.state !== 'running') void ctx.resume().catch(() => {})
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

// ---------------------------------------------------------------------------------------------
// Tela acesa (Screen Wake Lock). O iOS solta a trava sempre que o app sai da tela; ela é pedida
// de novo ao voltar, enquanto o treino estiver aberto. Funciona no app da Tela de Início desde o iOS 18.4.

let wanted = false
let lock: WakeLockSentinel | null = null
let pending: Promise<void> | null = null
let listening = false

function acquire(): Promise<void> {
  if (!wanted || lock) return Promise.resolve()
  if (pending) return pending
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return Promise.resolve()
  // o pedido só é aceito com a página visível
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return Promise.resolve()
  pending = (async () => {
    try {
      const s = await navigator.wakeLock.request('screen')
      if (!wanted) {
        // o treino acabou enquanto o pedido estava a caminho
        await s.release().catch(() => {})
        return
      }
      lock = s
      s.addEventListener('release', () => {
        if (lock === s) lock = null
      })
    } catch {
      /* recusado (modo Pouca Energia, página oculta): tenta de novo na próxima volta ao app */
    } finally {
      pending = null
    }
  })()
  return pending
}

function onVisibility() {
  if (document.visibilityState === 'visible') void acquire()
}

/** Liga ou desliga a tela sempre acesa. Pode ser chamado várias vezes seguidas sem problema. */
export async function keepScreenOn(on: boolean) {
  wanted = on
  if (on) {
    if (!listening && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility)
      listening = true
    }
    return acquire()
  }
  if (listening) {
    document.removeEventListener('visibilitychange', onVisibility)
    listening = false
  }
  if (pending) await pending
  const s = lock
  lock = null
  if (s) await s.release().catch(() => {})
}

/** Para testes e diagnóstico: se a tela acesa foi pedida e se o iPhone concedeu. */
export function screenOnState() {
  return { wanted, held: !!lock && !lock.released }
}

// ---------------------------------------------------------------------------------------------
// Tamanho do texto (Dynamic Type). O WebKit do iPhone entende a fonte "-apple-system-body", cujo
// tamanho segue Ajustes › Tela e Brilho › Tamanho do Texto (17 px no tamanho padrão). A escala vira a
// variável --font-scale, que multiplica os tamanhos de texto do Tailwind (src/index.css).

export const TEXT_SIZE_KEY = 'gymapp:text-size'
export const TEXT_SCALE_MIN = 0.9
export const TEXT_SCALE_MAX = 1.3
/** Tamanho de "-apple-system-body" no tamanho padrão do iPhone (Grande). */
const IOS_BODY_DEFAULT_PX = 17

/** 'auto' segue o iPhone; os números são escalas fixas escolhidas em Ajustes. */
export type TextSizePref = 'auto' | '1' | '1.15' | '1.3'
export const TEXT_SIZE_OPTIONS: { value: TextSizePref; label: string }[] = [
  { value: 'auto', label: 'iPhone' },
  { value: '1', label: '100%' },
  { value: '1.15', label: '115%' },
  { value: '1.3', label: '130%' },
]

/** Limita a escala para o treino continuar cabendo numa linha (440 pt de largura). */
export function clampTextScale(scale: number) {
  if (!Number.isFinite(scale) || scale <= 0) return 1
  return Math.round(Math.min(TEXT_SCALE_MAX, Math.max(TEXT_SCALE_MIN, scale)) * 100) / 100
}

/** Escala a usar, dada a preferência e o tamanho do texto do sistema em px (null = navegador sem Dynamic Type). */
export function textScaleFor(pref: TextSizePref, systemBodyPx: number | null) {
  if (pref !== 'auto') return clampTextScale(Number(pref))
  if (systemBodyPx == null) return 1
  return clampTextScale(systemBodyPx / IOS_BODY_DEFAULT_PX)
}

export function readTextSizePref(): TextSizePref {
  try {
    const v = localStorage.getItem(TEXT_SIZE_KEY)
    return TEXT_SIZE_OPTIONS.some((o) => o.value === v) ? (v as TextSizePref) : 'auto'
  } catch {
    return 'auto'
  }
}

/** Tamanho do texto do iPhone em px, ou null se o navegador não segue o Dynamic Type (computador, Chrome). */
export function systemBodyPx(): number | null {
  if (typeof document === 'undefined' || !globalThis.CSS?.supports?.('font', '-apple-system-body')) return null
  const probe = document.createElement('span')
  probe.style.font = '-apple-system-body'
  probe.style.position = 'absolute'
  probe.style.visibility = 'hidden'
  document.body?.appendChild(probe)
  const px = parseFloat(getComputedStyle(probe).fontSize)
  probe.remove()
  return Number.isFinite(px) && px > 0 ? px : null
}

/** Aplica a escala do texto na página. Chame ao abrir e ao voltar ao app (o tamanho pode ter mudado). */
export function applyTextScale(pref: TextSizePref = readTextSizePref()) {
  const scale = textScaleFor(pref, systemBodyPx())
  document.documentElement.style.setProperty('--font-scale', String(scale))
  return scale
}

export function saveTextSizePref(pref: TextSizePref) {
  try {
    if (pref === 'auto') localStorage.removeItem(TEXT_SIZE_KEY)
    else localStorage.setItem(TEXT_SIZE_KEY, pref)
  } catch {
    /* modo privado: vale só nesta abertura */
  }
  return applyTextScale(pref)
}

// ---------------------------------------------------------------------------------------------

export function shortcutUrl(name: string, seconds: number) {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${seconds}`
}

export function openShortcut(name: string, seconds: number) {
  window.location.href = shortcutUrl(name, seconds)
}
