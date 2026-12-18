import { useState } from 'react'
import { readSoundMode, saveSoundMode, SOUND_MODE_OPTIONS, type SoundMode } from '../lib/device'
import { Segmented } from './ui'

/**
 * Ajustes › Timer › Som e música. Fica só neste aparelho (não vai para o backup): é uma preferência
 * do iPhone, não um dado de treino. Detalhes em docs/IOS.md ("Som e música").
 */
export function SoundModeSetting() {
  const [mode, setMode] = useState<SoundMode>(readSoundMode)
  return (
    <div className="space-y-2 pb-1">
      <p className="text-footnote font-medium text-muted" id="som-e-musica">Som e música</p>
      <div role="group" aria-labelledby="som-e-musica">
        <Segmented
          options={SOUND_MODE_OPTIONS}
          value={mode}
          onChange={(v) => {
            setMode(v)
            saveSoundMode(v)
          }}
        />
      </div>
      <p className="text-caption text-subtle">
        {mode === 'mix'
          ? 'A música continua tocando e o bipe toca por cima. Com o iPhone no silencioso, o bipe não toca.'
          : 'O bipe toca mesmo no silencioso, mas o iPhone para a música a cada bipe.'}
      </p>
    </div>
  )
}
