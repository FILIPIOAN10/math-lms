// KaTeX (its JS, CSS and fonts) is loaded the first time a text with a formula is shown, not with the app: the
// login page, the menus and most lists never need it. Once loaded it is kept, so later formulas render at once.
type RenderMath = typeof import('katex/contrib/auto-render').default

/** Waits before asking again for a file that did not arrive (server restarting, a second without network). */
const RETRY_DELAYS_MS = [1_000, 3_000, 8_000]
/** Formulas still missing after this long: the page says so, whether the file failed or never answered. */
export const MISSING_AFTER_MS = 15_000

const importKatex = async (): Promise<RenderMath> => {
  const [module] = await Promise.all([import('katex/contrib/auto-render'), import('katex/dist/katex.min.css')])
  return module.default
}

/** The loader, apart from the one the app uses so that tests can give it files that fail. */
export function createKatexLoader(importer: () => Promise<RenderMath> = importKatex) {
  let renderer: RenderMath | null = null
  let loading: Promise<RenderMath> | null = null
  let missing = false
  const listeners = new Set<() => void>()

  function setMissing(next: boolean) {
    if (missing === next) return
    missing = next
    listeners.forEach((listener) => listener())
  }

  /** Every formula on the page waits for the same promise, so one late success sets them all. */
  async function loadWithRetries(): Promise<RenderMath> {
    const slow = setTimeout(() => setMissing(true), MISSING_AFTER_MS)
    try {
      for (let tries = 0; ; tries++) {
        try {
          renderer = await importer()
          setMissing(false)
          return renderer
        } catch (e) {
          if (tries >= RETRY_DELAYS_MS.length) throw e
          await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[tries]))
        }
      }
    } catch (e) {
      loading = null // the next formula shown starts again
      setMissing(true)
      throw e
    } finally {
      clearTimeout(slow)
    }
  }

  return {
    /** The renderer if KaTeX is already here, else null (then call load). */
    loaded: () => renderer,
    load: () => (loading ??= loadWithRetries()),
    /** True while the page shows formulas as their source because KaTeX did not arrive. */
    isMissing: () => missing,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

const katex = createKatexLoader()
export const loadedKatex = katex.loaded
export const loadKatex = katex.load
export const formulasMissing = katex.isMissing
export const subscribeToFormulas = katex.subscribe
