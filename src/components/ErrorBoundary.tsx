import { Component, type ReactNode } from 'react'

/** Se uma tela quebrar, mostra o erro e um botão de recarregar em vez de tela preta. Os dados ficam intactos. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto max-w-lg space-y-4 p-6 pt-[calc(env(safe-area-inset-top)+32px)]">
        <h1 className="text-2xl font-black">Algo deu errado nesta tela</h1>
        <p className="text-soft">Seus dados estão salvos. Recarregue para continuar de onde parou.</p>
        <pre className="overflow-x-auto rounded-control bg-surface p-3 text-caption text-danger-fg">{this.state.error.message}</pre>
        <button className="h-12 w-full rounded-control bg-accent font-bold text-on-accent active:bg-accent-press" onClick={() => location.reload()}>
          Recarregar
        </button>
      </div>
    )
  }
}
