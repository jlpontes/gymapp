import { useState } from 'react'
import { readTextSizePref, saveTextSizePref, TEXT_SIZE_OPTIONS, type TextSizePref } from '../lib/device'
import { Segmented } from './ui'

/**
 * Ajustes › Tamanho do texto. "iPhone" segue Ajustes › Tela e Brilho › Tamanho do Texto.
 * Fica só neste aparelho (não vai para o backup): é uma preferência de tela, não um dado de treino.
 */
export function TextSizeSetting() {
  const [pref, setPref] = useState<TextSizePref>(readTextSizePref)
  const [scale, setScale] = useState<number | null>(null)
  return (
    <div className="space-y-2">
      <p className="text-footnote font-medium text-muted" id="tamanho-texto">Tamanho do texto</p>
      <div role="group" aria-labelledby="tamanho-texto">
        <Segmented
          options={TEXT_SIZE_OPTIONS}
          value={pref}
          onChange={(v) => {
            setPref(v)
            setScale(saveTextSizePref(v))
          }}
        />
      </div>
      <p className="text-caption text-subtle">
        {pref === 'auto'
          ? 'Acompanha o Tamanho do Texto do iPhone (Ajustes › Tela e Brilho), de 90% a 130%.'
          : 'Tamanho fixo neste iPhone.'}
        {scale != null && ` Agora: ${Math.round(scale * 100)}%.`}
      </p>
    </div>
  )
}
