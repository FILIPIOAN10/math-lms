import { useLayoutEffect, useRef } from 'react'
import { SpeakButton } from '@/components/SpeakButton'
import { cn } from '@/lib/utils'
import { loadedKatex, loadKatex } from '@/lib/katex'
import { splitTables } from '@/lib/textTables'

const MATH_DELIMITER = /\$|\\\(|\\\[/

const KATEX_OPTIONS = {
  delimiters: [
    { left: '$$', right: '$$', display: true },
    { left: '$', right: '$', display: false },
    { left: '\\[', right: '\\]', display: true },
    { left: '\\(', right: '\\)', display: false },
  ],
  throwOnError: false,
}

const BARE_MATH_COMMANDS = new Set([
  'frac', 'dfrac', 'tfrac', 'sqrt', 'pi', 'cdot', 'times', 'le', 'ge', 'left', 'right', 'text', 'mathrm', 'mathbf',
  'operatorname', 'sin', 'cos', 'tan', 'log', 'ln', 'exp', 'sum', 'int', 'pm', 'mp', 'neq', 'approx', 'infty',
  'div', 'to', 'mapsto', 'angle', 'overline', 'underline', 'vec',
])

/** MathLive values (and some hand-entered statements) are bare TeX, while MathContent's usual format is `$…$`. */
function delimitBareLatex(text: string): string {
  // Explicit delimiters already identify their math; keep mixed Markdown/LaTeX text on the established path.
  if (text.includes('$') || /\\[([]/.test(text)) return text

  const firstCommand = /\\([a-zA-Z]+)/.exec(text)
  if (!firstCommand || !BARE_MATH_COMMANDS.has(firstCommand[1])) return text

  let start = firstCommand.index
  // Include a directly adjoining number/operator (e.g. `3\cdot 4`) in the formula.
  while (start > 0 && /[0-9+\-−=<>/·×⋅()[\]^_%]/.test(text[start - 1])) start--

  let end = firstCommand.index
  let braceDepth = 0
  while (end < text.length) {
    const character = text[end]
    if (braceDepth > 0) {
      if (character === '{') braceDepth++
      else if (character === '}') braceDepth--
      end++
      continue
    }
    if (character === '{') {
      braceDepth = 1
      end++
      continue
    }
    if (character === '\\') {
      const command = /^\\([a-zA-Z]+|[,;! ])/.exec(text.slice(end))
      if (!command) break
      const name = command[1]
      if (name.length > 1 && !BARE_MATH_COMMANDS.has(name)) break
      end += command[0].length
      continue
    }
    if (/[0-9+\-−=<>/·×⋅()[\]^_%]/.test(character)) {
      end++
      continue
    }
    if (character === ',' || character === '.') {
      if (/\d/.test(text[end - 1] ?? '') && /\d/.test(text[end + 1] ?? '')) {
        end++
        continue
      }
      break
    }
    if (/\s/.test(character)) {
      let next = end
      while (/\s/.test(text[next] ?? '')) next++
      if (/[+\-−=<>/·×⋅]/.test(text[next] ?? '') || text[next] === '\\' || /\d/.test(text[next] ?? '')) {
        end = next
        continue
      }
      break
    }
    // Keep an immediately adjoining variable with the expression, but stop before prose after a space.
    if (/[a-zA-Z]/.test(character) && end > firstCommand.index && !/\s/.test(text[end - 1])
        && /[0-9+\-−=<>/·×⋅^_]/.test(text[end + 1] ?? '')) {
      end++
      continue
    }
    break
  }

  const expression = text.slice(start, end).trim()
  if (!expression) return text
  return `${text.slice(0, start)}\\(${expression}\\)${text.slice(end)}`
}

/**
 * Renders plain text that may contain LaTeX math (KaTeX). Delimited math uses $…$ / $$…$$
 * (or \(…\) / \[…\]); recognized bare MathLive commands such as \frac are auto-wrapped.
 * Everything else stays literal text. The text is
 * set as a text node (never innerHTML), so untrusted content cannot inject markup —
 * KaTeX only replaces the recognised math spans.
 *
 * {@code inline} renders a <span> instead of a <div>, for math inside running text (a <p>, a
 * <label>, a list item's sentence), where a <div> is not valid HTML.
 *
 * {@code large} sets the math at full size even inside a line: KaTeX shrinks a fraction in running text, which leaves
 * its digits at 70% - too small for an answer the student has to tell apart on a phone.
 *
 * The text goes in before the browser paints (a layout effect): with a plain effect the element was briefly empty -
 * a blank flash on screen, and tests looking for the text right after a render found nothing under load.
 */
export function MathContent({ speakable = false, options, ...props }: {
  children: string
  className?: string
  inline?: boolean
  large?: boolean
  /** 6.4: a 🔊 next to the text reads it with the formulas in words (and then `options`, „Varianta A: …”). */
  speakable?: boolean
  options?: string[]
}) {
  if (!speakable || props.inline) return <MathContentBody {...props} />
  return (
    <div className="flex items-start gap-2">
      <MathContentBody {...props} className={cn('min-w-0 flex-1', props.className)} />
      <SpeakButton text={props.children} options={options} />
    </div>
  )
}

function MathContentBody({ children, className, inline = false, large = false }: {
  children: string
  className?: string
  inline?: boolean
  large?: boolean
}) {
  const blocks = splitTables(children)
  if (blocks.length === 1 && blocks[0].kind === 'text') {
    return <MathText className={className} inline={inline} large={large}>{children}</MathText>
  }
  // A statement with a table (an imported LaTeX tabular or a Markdown one): the text around it as before, the
  // table as a real table, formulas in its cells typeset too.
  const Wrapper = inline ? 'span' : 'div'
  return (
    <Wrapper className={className}>
      {blocks.map((block, i) =>
        block.kind === 'text' ? (
          <MathText key={i} large={large}>{block.text}</MathText>
        ) : (
          <span key={i} className="my-2 block overflow-x-auto">
            <table data-testid="statement-table" className="border-collapse text-sm">
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, c) => {
                      const Cell = block.header && r === 0 ? 'th' : 'td'
                      return (
                        <Cell
                          key={c}
                          className={`border border-border px-2.5 py-1 text-center ${Cell === 'th' || (!block.header && c === 0) ? 'bg-muted/60 font-medium' : ''}`}
                        >
                          <MathText inline>{cell}</MathText>
                        </Cell>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </span>
        ),
      )}
    </Wrapper>
  )
}

/** Text with formulas, no tables: set as a text node, then KaTeX replaces the math spans. */
function MathText({ children, className, inline = false, large = false }: {
  children: string
  className?: string
  inline?: boolean
  large?: boolean
}) {
  const ref = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) {
      return
    }
    const text = delimitBareLatex(children)
    el.textContent = text
    if (!MATH_DELIMITER.test(text)) return // no formula: KaTeX is not needed (nor loaded) for this text
    const options = { ...KATEX_OPTIONS, preProcess: large ? (math: string) => `\\displaystyle ${math}` : undefined }
    const render = loadedKatex()
    if (render) {
      render(el, options)
      return
    }
    // First formula of the visit: the text shows as typed until KaTeX arrives, then the formulas are set.
    let current = true
    loadKatex()
      .then((load) => {
        if (current) load(el, options)
      })
      .catch(() => undefined) // the formula stays readable as its $…$ text; FormulasNotice says why
    return () => {
      current = false
    }
  }, [children, large])

  const attach = (el: HTMLElement | null) => {
    ref.current = el
  }
  return inline
    ? <span ref={attach} className={className} style={{ whiteSpace: 'pre-wrap' }} />
    : <div ref={attach} className={className} style={{ whiteSpace: 'pre-wrap' }} />
}
