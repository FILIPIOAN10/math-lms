// KaTeX (its JS, CSS and fonts) is loaded the first time a text with a formula is shown, not with the app: the
// login page, the menus and most lists never need it. Once loaded it is kept, so later formulas render at once.
type RenderMath = typeof import('katex/contrib/auto-render').default

let renderer: RenderMath | null = null
let loading: Promise<RenderMath> | null = null

/** The renderer if KaTeX is already here, else null (then call loadKatex). */
export function loadedKatex(): RenderMath | null {
  return renderer
}

export function loadKatex(): Promise<RenderMath> {
  loading ??= Promise.all([import('katex/contrib/auto-render'), import('katex/dist/katex.min.css')])
    .then(([module]) => (renderer = module.default))
    .catch((e) => {
      loading = null // a failed chunk (offline, new deploy) is tried again by the next formula
      throw e
    })
  return loading
}
