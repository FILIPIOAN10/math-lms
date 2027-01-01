import { type ReactNode } from 'react'

/** Pythagoras as drawn in a notebook: the triangle, the squares on its sides, the marker on the one that matters. */
function NotebookDrawing() {
  return (
    <svg viewBox="90 4 350 376" aria-hidden="true" className="w-full max-w-sm text-primary" fill="none" stroke="currentColor"
         strokeWidth="2.5" strokeLinejoin="round">
      <path d="M200 144 L328 240 L424 112 L296 16 Z" className="fill-warm/60" />
      <path d="M104 144 H200 V240 H104 Z M200 240 H328 V368 H200 Z" className="fill-primary/5" />
      <path d="M200 144 V240 H328 Z" className="fill-card" />
      <path d="M200 226 h14 v14" strokeWidth="1.5" />
      <g fill="currentColor" stroke="none" className="font-heading" fontSize="26" fontWeight="600" textAnchor="middle">
        <text x="152" y="201">a²</text>
        <text x="264" y="313">b²</text>
        <text x="312" y="137">c²</text>
      </g>
    </svg>
  )
}

/**
 * The frame of the pages before signing in: on a wide screen a page of the notebook says what the app is, next to the
 * card; on a phone the card comes first and only the sentence stays above it.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen paper-grid">
      <aside className="hidden flex-1 flex-col justify-center gap-8 p-12 lg:flex xl:p-20">
        <div className="max-w-lg space-y-3">
          <p className="font-heading text-6xl font-semibold tracking-tight">Math LMS</p>
          <p className="text-xl">Teste, teme și pregătire pentru <span className="marker">Evaluarea Națională</span></p>
        </div>
        <NotebookDrawing />
      </aside>
      <main className="flex flex-1 flex-col items-center justify-center gap-4 p-4">
        <p className="text-center text-muted-foreground lg:hidden">Teste, teme și pregătire pentru Evaluarea Națională</p>
        {children}
      </main>
    </div>
  )
}
