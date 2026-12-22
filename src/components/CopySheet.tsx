import { Sheet } from './ui'
import { copyCheck } from '../domain/routine'
import type { Block, Workout } from '../types'

/**
 * "Copiar para qual treino?": lista as fichas de destino. Uma ficha que já tem o exercício fica desativada
 * (o mesmo exercício duas vezes no mesmo treino confundiria a "última vez").
 */
export function CopySheet({ block, targets, onPick, onClose }: { block: Block; targets: Workout[]; onPick: (w: Workout) => void; onClose: () => void }) {
  const what = block.exercises.map((e) => e.name || 'Sem nome').join(' + ')
  return (
    <Sheet title="Copiar para qual treino?" onClose={onClose}>
      <p className="-mt-2 mb-4 text-footnote text-muted">
        {what}: vai para o fim da ficha escolhida, com as mesmas séries, método e descanso. O histórico do exercício vale nas duas.
      </p>
      {targets.length === 0 ? (
        <p className="text-footnote text-soft">Não há outra ficha. Crie uma em Rotina › Fichas.</p>
      ) : (
        <div className="space-y-2">
          {targets.map((w) => {
            const check = copyCheck(block, w)
            return (
              <button
                key={w.id}
                disabled={!check.ok}
                onClick={() => onPick(w)}
                className="flex min-h-14 w-full flex-col justify-center rounded-control bg-surface px-4 py-2 text-left ring-1 ring-line active:bg-surface-2 disabled:opacity-60"
              >
                <span className="font-semibold">{w.name}</span>
                {!check.ok && <span className="text-caption text-muted">já tem {check.names.join(' e ')}</span>}
              </button>
            )
          })}
        </div>
      )}
    </Sheet>
  )
}
