import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { ExerciseCard } from '../components/ExerciseCard'
import { AddExerciseSheet } from '../components/AddExercise'
import { SupersetCard } from '../components/SupersetCard'
import { Badge, Button, Card, Fio } from '../components/ui'
import { IconCheck, IconChevron, IconClock } from '../components/icons'
import { addSet, canAddSet, canRemoveSet, removeSet } from '../domain/freeWorkout'
import { blockProgress, findPrevLog } from '../lib/progress'
import { blockFinished } from '../lib/flow'
import { useVolume } from '../lib/useVolume'
import { clock } from '../lib/format'
import { keepScreenOn } from '../lib/device'
import type { BlockLog } from '../types'
import { scrollBehavior } from '../lib/motion'

const blockTitle = (b: BlockLog) => (b.warmup && b.extra ? 'Aquecimento: ' : '') + b.exercises.map((e) => e.def.name).join(' + ')

/** Tempo de treino. Só este pedaço redesenha a cada segundo, não a tela inteira. */
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return <span role="timer" aria-label="Tempo de treino">{clock(Math.max(0, now - since) / 1000)}</span>
}

/** Exercício fora da ficha: mais ou menos séries e, se nada foi feito, tirar do treino. */
function ExtraTools({ block, bi }: { block: BlockLog; bi: number }) {
  const { update } = useStore()
  const log = block.exercises[0]
  const started = log.sets.some((s) => s.done)
  const tool = 'min-h-11 rounded-control bg-surface-2 px-3 text-footnote font-semibold active:bg-surface-3 disabled:opacity-30'
  return (
    <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
      {log.def.type === 'traditional' && (
        <>
          <button className={`${tool} text-soft`} disabled={!canAddSet(log)} onClick={() => update((d) => { const l = d.active?.blocks[bi]?.exercises[0]; if (l) addSet(l) })}>+ Série</button>
          <button className={`${tool} text-soft`} disabled={!canRemoveSet(log)} onClick={() => update((d) => { const l = d.active?.blocks[bi]?.exercises[0]; if (l) removeSet(l) })}>− Série</button>
        </>
      )}
      {!started && (
        <button
          className={`${tool} text-danger-fg`}
          onClick={() => update((d) => {
            if (!d.active) return
            d.active.blocks = d.active.blocks.filter((b) => b.blockId !== block.blockId)
            d.active.current = Math.max(0, Math.min(bi, d.active.blocks.length - 1))
          })}
        >
          Tirar do treino
        </button>
      )}
    </div>
  )
}

export function ActiveWorkout({ onFinished }: { onFinished: (id: string) => void }) {
  const { state, update, checkpoint } = useStore()
  const session = state.active!
  const volume = useVolume()
  const [confirm, setConfirm] = useState<null | 'finish' | 'discard'>(null)
  const [adding, setAdding] = useState(false)
  // treino livre recém-começado: nenhum bloco ainda
  const none = session.blocks.length === 0
  const current = Math.max(0, Math.min(session.current ?? 0, session.blocks.length - 1))
  const progress = session.blocks.map((b) => blockProgress(b.exercises))
  const allDone = !none && progress.every((p) => p.done === p.total)
  // Terminado = séries feitas + RIR anotado (o RIR não some antes de você escolher)
  const finished = session.blocks.map(blockFinished)

  const setCurrent = (i: number) => {
    update((d) => { if (d.active) d.active.current = i })
    requestAnimationFrame(() => document.getElementById(`block-${i}`)?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }))
  }

  // Quando o bloco atual termina (com o RIR), abre o próximo pendente
  // Só avança quando o MESMO bloco acabou de terminar. Abrir um bloco já concluído (para corrigir
  // carga, reps ou RIR) nunca pode puxar você de volta para o próximo.
  const prev = useRef({ i: current, done: !!finished[current] })
  const advance = useRef<number | undefined>(undefined)
  useEffect(() => {
    const isDone = !!finished[current]
    const was = prev.current
    if (was.i !== current) clearTimeout(advance.current) // você trocou de bloco: cancela um avanço pendente
    else if (isDone && !was.done) {
      const next = finished.findIndex((x, i) => i > current && !x)
      const fallback = finished.findIndex((x) => !x)
      const target = next !== -1 ? next : fallback
      if (target !== -1) advance.current = window.setTimeout(() => setCurrent(target), 600)
    }
    prev.current = { i: current, done: isDone }
  })
  useEffect(() => () => clearTimeout(advance.current), [])

  // Mantém a tela acesa durante o treino
  useEffect(() => {
    void keepScreenOn(true)
    const onVis = () => document.visibilityState === 'visible' && keepScreenOn(true)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      void keepScreenOn(false)
    }
  }, [])

  const finish = () => {
    const id = session.id
    update((d) => {
      if (!d.active) return
      d.active.finishedAt = Date.now()
      delete d.active.current
      d.sessions.push(d.active)
      d.active = null
      d.timer = null
    })
    setTimeout(() => void checkpoint(`Treino finalizado: ${session.workoutName}`), 300)
    onFinished(id)
  }

  // Nada feito (nenhuma série nem bloco de Cluster): não há o que salvar (não conta como treino)
  const empty = !session.blocks.some((b) => b.exercises.some((l) => l.sets.some((x) => x.done || x.blocks?.some(Boolean))))

  const discard = () =>
    update((d) => {
      d.active = null
      d.timer = null
    })

  const letters = session.blocks.map((_, i) =>
    String.fromCharCode(65 + session.blocks.slice(0, i).filter((x) => x.exercises.length > 1).length),
  )

  return (
    <div className="space-y-3 pb-56">
      {/* Cabeçalho opaco (a lista rola por baixo: desfoque aqui recalcularia a cada quadro) */}
      <div className="sticky top-0 z-30 -mx-4 space-y-3 border-b border-line bg-sheet px-4 pb-3 pt-[calc(env(safe-area-inset-top)+12px)]">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-title-3 font-extrabold">{session.workoutName}</h1>
            <p className="flex items-center gap-1 text-footnote text-muted tabular-nums">
              <IconClock size={14} /> <Elapsed since={session.startedAt} /> · {volume(session)} kg
            </p>
          </div>
          <button
            onClick={() => setConfirm('finish')}
            className={`h-11 rounded-control px-4 text-footnote font-bold transition-colors ${
              allDone ? 'bg-accent text-on-accent active:bg-accent-press' : 'bg-surface-2 text-soft ring-1 ring-line-strong active:bg-surface-3'
            }`}
          >
            Finalizar
          </button>
        </div>
        {/* Passos com fio: cada bloco mostra quanto já foi feito; o atual é a chapa erguida com contorno lima */}
        {/* Com muitos blocos (treino livre com aquecimentos) a fila rola de lado, sem encolher o alvo de toque */}
        <div className={`flex gap-1.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] ${none ? 'hidden' : ''}`}>
          {session.blocks.map((b, i) => {
            const p = progress[i]
            const done = p.done === p.total
            const on = i === current
            return (
              <button
                key={b.blockId}
                onClick={() => setCurrent(i)}
                aria-current={on ? 'step' : undefined}
                className={`relative flex h-11 min-w-12 flex-1 items-center justify-center gap-1 overflow-hidden rounded-control px-2 pb-1 text-footnote font-bold ring-inset ${
                  on ? 'bg-surface-2 text-fg ring-[1.5px] ring-accent' : done ? 'bg-surface text-accent-fg' : 'bg-surface text-subtle active:bg-surface-2'
                }`}
              >
                {done && <IconCheck size={14} className="shrink-0" />}
                {/* O nome lido pelo VoiceOver é o próprio texto: "2/3: Supino… + Puxada…, concluído". Tudo inline numa
                    linha só (filhos de flex ganham espaço no nome); o ":" fica sem tamanho na tela. Com mais de 4 blocos
                    o nome não cabe e fica só para o VoiceOver. */}
                <span className="min-w-0 truncate">
                  {i + 1}/{session.blocks.length}<span className="text-[0px]">:</span>{' '}
                  <span className={session.blocks.length <= 4 ? `font-semibold ${on ? 'text-soft' : 'text-subtle'}` : 'sr-only'}>
                    {blockTitle(b)}
                  </span>
                  {done && <span className="sr-only">, concluído</span>}
                </span>
                <Fio value={p.total ? p.done / p.total : 0} className="absolute inset-x-2 bottom-1" />
              </button>
            )
          })}
        </div>
      </div>

      {session.blocks.map((b, bi) => {
        const superset = b.exercises.length > 1
        const letter = letters[bi]
        const p = progress[bi]
        const done = p.done === p.total
        // aquecimento do mesmo exercício: a "última vez" é a das séries valendo, não serve de referência
        const side = !!b.warmup && !!b.extra
        const prevs = b.exercises.map((l) => (side ? null : findPrevLog(state.sessions, l.exerciseId, session.id)))

        if (bi !== current) {
          return (
            <button
              id={`block-${bi}`}
              key={b.blockId}
              onClick={() => setCurrent(bi)}
              className="relative flex min-h-14 w-full scroll-mt-36 items-center gap-3 overflow-hidden rounded-card bg-surface px-4 py-3 text-left ring-1 ring-line active:bg-surface-2"
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${done ? 'bg-accent text-on-accent' : 'ring-1 ring-line-strong text-transparent'}`}>
                <IconCheck size={14} />
              </span>
              {superset ? (
                // Supersérie: um exercício por linha, para o nome não sumir em "… + …"
                <span className={`min-w-0 flex-1 space-y-0.5 font-semibold ${done ? 'text-muted' : ''}`}>
                  {b.exercises.map((e, ei) => (
                    <span key={ei} className="flex min-w-0 items-baseline gap-1.5">
                      <span className="shrink-0 text-caption font-black text-soft">{letter}{ei + 1}</span>
                      <span className="truncate">{e.def.name}</span>
                    </span>
                  ))}
                </span>
              ) : (
                <span className={`min-w-0 flex-1 truncate font-semibold ${done ? 'text-muted' : ''}`}>{blockTitle(b)}</span>
              )}
              <span className="text-footnote tabular-nums text-subtle">{p.done}/{p.total}</span>
              <IconChevron size={16} className="text-faint" />
              {/* o fio na base da linha: quanto do bloco já foi feito */}
              {p.done > 0 && !done && <Fio value={p.done / p.total} className="absolute inset-x-4 bottom-1" />}
            </button>
          )
        }

        const roundBased = superset && b.exercises.length === 2 && b.exercises.every((e) => e.def.type === 'traditional')
        return (
          // Bloco aberto: chapa com contorno lima e o fio na borda de cima (a assinatura do app)
          <Card key={b.blockId} className="relative overflow-hidden ring-accent/35">
            <Fio value={p.total ? p.done / p.total : 0} className="absolute inset-x-0 top-0 !rounded-none" />
            <div id={`block-${bi}`} className="scroll-mt-36" />
            {(superset || b.warmup) && (
              <div className="mb-3 flex gap-2">
                {superset && <Badge tone="gray">Supersérie · descanso {b.rest}s após {letter}2</Badge>}
                {b.warmup && <Badge tone="gray">Aquecimento</Badge>}
              </div>
            )}
            {roundBased ? (
              <SupersetCard block={b} bi={bi} letter={letter} prevs={prevs} />
            ) : (
              <div className="space-y-6">
                {b.exercises.map((log, ei) => (
                  <ExerciseCard key={log.exerciseId + ei} block={b} log={log} bi={bi} ei={ei} prev={prevs[ei]} />
                ))}
              </div>
            )}
            {b.extra && <ExtraTools block={b} bi={bi} />}
          </Card>
        )
      })}

      {none && (
        <Card className="space-y-1">
          <p className="font-semibold">Monte na hora</p>
          <p className="text-footnote text-muted">Acrescente cada exercício quando for fazer. Conta para a semana, o volume e os recordes; a ordem das fichas e as cargas delas não mudam.</p>
        </Card>
      )}
      <Button variant={none ? 'primary' : 'ghost'} className="w-full" onClick={() => setAdding(true)}>+ Exercício</Button>
      {adding && <AddExerciseSheet onClose={() => setAdding(false)} onAdded={setCurrent} />}

      {!none && finished.every(Boolean) && !empty && (
        // Tudo feito: salvar direto daqui, sem subir até o topo nem confirmar
        <Card className="space-y-3 text-center ring-accent/40">
          <p className="font-display text-lg font-extrabold">Tudo feito <span aria-hidden>💪</span></p>
          <Button variant="primary" className="h-14 w-full text-lg" onClick={finish}>
            Salvar treino
          </Button>
        </Card>
      )}

      <button onClick={() => setConfirm('discard')} className="min-h-11 w-full py-3 text-footnote text-subtle">
        Descartar treino
      </button>

      {confirm && (
        // Confirmação embaixo, onde o polegar já está (mesmos 2 botões; tocar fora volta)
        <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-field/75 px-3 pb-[calc(env(safe-area-inset-bottom)+12px)]" onClick={() => setConfirm(null)}>
          <section className="w-full max-w-lg animate-sheet-in space-y-4 rounded-sheet bg-sheet p-5 ring-1 ring-line-strong" onClick={(e) => e.stopPropagation()}>
            <p id="confirm-title" className="text-lg font-semibold">
              {confirm === 'discard'
                ? 'Descartar este treino? Nada será salvo.'
                : empty
                  ? 'Nenhuma série concluída. Não há o que salvar: descartar este treino?'
                  : allDone
                  ? 'Finalizar e salvar este treino?'
                  : 'Ainda há séries não concluídas. Finalizar mesmo assim?'}
            </p>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setConfirm(null)}>Voltar</Button>
              <Button
                className="flex-1"
                variant={confirm === 'finish' && !empty ? 'primary' : 'danger'}
                onClick={(e) => { e.stopPropagation(); if (confirm === 'finish' && !empty) finish(); else discard(); setConfirm(null) }}
              >
                {confirm === 'finish' && !empty ? 'Salvar' : 'Descartar'}
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
