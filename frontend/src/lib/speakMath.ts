/**
 * 6.4 Ascultă enunțul: a statement with $…$ formulas as Romanian sentences for the speech voice
 * ("$\frac{3}{4}$" → "trei pe patru"). A small recursive parser over the LaTeX (nested fractions and roots read right);
 * an unknown command is skipped and what it holds is read. Numbers up to 100 inside a formula become words (the voices
 * read "3/4" badly); bigger ones stay digits, which every Romanian voice reads well.
 */

const UNITS = ['zero', 'unu', 'doi', 'trei', 'patru', 'cinci', 'șase', 'șapte', 'opt', 'nouă', 'zece',
  'unsprezece', 'doisprezece', 'treisprezece', 'paisprezece', 'cincisprezece', 'șaisprezece', 'șaptesprezece',
  'optsprezece', 'nouăsprezece']
const TENS = ['', '', 'douăzeci', 'treizeci', 'patruzeci', 'cincizeci', 'șaizeci', 'șaptezeci', 'optzeci', 'nouăzeci']

export function numberWords(digits: string): string {
  const n = Number(digits)
  if (!/^\d+$/.test(digits) || n > 100 || (digits.length > 1 && digits.startsWith('0'))) return digits
  if (n === 100) return 'o sută'
  if (n < 20) return UNITS[n]
  return n % 10 === 0 ? TENS[Math.floor(n / 10)] : `${TENS[Math.floor(n / 10)]} și ${UNITS[n % 10]}`
}

type Token =
  | { t: 'cmd'; name: string }
  | { t: 'num'; text: string }
  | { t: 'ch'; ch: string }
  | { t: '{' } | { t: '}' } | { t: '[' } | { t: ']' }

function tokenize(latex: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < latex.length) {
    const c = latex[i]
    if (c === '\\') {
      const word = /^[A-Za-z]+/.exec(latex.slice(i + 1))
      if (word) {
        tokens.push({ t: 'cmd', name: word[0] })
        i += 1 + word[0].length
      } else {
        tokens.push({ t: 'cmd', name: latex[i + 1] ?? '' })
        i += 2
      }
      continue
    }
    const num = /^\d+(?:[,.]\d+)?/.exec(latex.slice(i))
    if (num) {
      tokens.push({ t: 'num', text: num[0] })
      i += num[0].length
      continue
    }
    if (c === '{' || c === '}' || c === '[' || c === ']') tokens.push({ t: c })
    else if (!/\s/.test(c)) tokens.push({ t: 'ch', ch: c })
    i++
  }
  return tokens
}

type Node =
  | { k: 'words'; words: string[]; single?: boolean }
  | { k: 'group'; nodes: Node[] }
  | { k: 'frac'; a: Node; b: Node }
  | { k: 'sqrt'; index: Node | null; x: Node }
  | { k: 'sup'; x: Node }
  | { k: 'sub'; x: Node }
  | { k: 'comma' }
  | { k: 'raw'; text: string }

const WORDS: Record<string, string> = {
  cdot: 'ori', times: 'ori', div: 'împărțit la', neq: 'diferit de', ne: 'diferit de',
  le: 'mai mic sau egal cu', leq: 'mai mic sau egal cu', ge: 'mai mare sau egal cu', geq: 'mai mare sau egal cu',
  pi: 'pi', '%': 'la sută', angle: 'unghiul', triangle: 'triunghiul', parallel: 'paralel cu', perp: 'perpendicular pe',
  in: 'aparține', notin: 'nu aparține', '{': 'mulțimea', circ: 'grade', cup: 'reunit cu', cap: 'intersectat cu',
  infty: 'infinit', subset: 'inclus în', approx: 'aproximativ', pm: 'plus minus', equiv: 'congruent cu',
  sim: 'asemenea cu', alpha: 'alfa', beta: 'beta', gamma: 'gama', Delta: 'delta', emptyset: 'mulțimea vidă',
}

const CHARS: Record<string, string> = {
  '+': 'plus', '-': 'minus', '=': 'egal', ':': 'împărțit la', '<': 'mai mic decât', '>': 'mai mare decât',
  '/': 'supra', '%': 'la sută',
}

/** Commands whose text is read as written. */
const RAW = new Set(['text', 'mathrm', 'textrm', 'mbox'])
/** Commands that are only layout. */
const SILENT = new Set(['left', 'right', ',', ';', '!', ' ', '}', 'quad', 'qquad', 'displaystyle', 'limits'])

class Parser {
  private i = 0
  private readonly tokens: Token[]

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  private peek(): Token | undefined {
    return this.tokens[this.i]
  }

  seq(stop?: '}' | ']'): Node[] {
    const nodes: Node[] = []
    while (this.i < this.tokens.length) {
      const tok = this.peek()!
      if (stop && tok.t === stop) {
        this.i++
        break
      }
      const node = this.one()
      if (node) nodes.push(node)
    }
    return nodes
  }

  /** One argument: a {group} or the next single token. */
  private arg(): Node {
    const tok = this.peek()
    if (!tok) return { k: 'words', words: [] }
    if (tok.t === '{') {
      this.i++
      return { k: 'group', nodes: this.seq('}') }
    }
    return this.one() ?? { k: 'words', words: [] }
  }

  private rawArg(): string {
    if (this.peek()?.t !== '{') return ''
    this.i++
    let text = ''
    while (this.i < this.tokens.length && this.peek()!.t !== '}') {
      const tok = this.tokens[this.i++]
      text += tok.t === 'num' ? ` ${tok.text} ` : tok.t === 'ch' ? tok.ch : tok.t === 'cmd' ? ' ' : ''
    }
    this.i++
    return text.replace(/\s+/g, ' ').trim()
  }

  private one(): Node | null {
    const tok = this.tokens[this.i++]
    switch (tok.t) {
      case '{':
        return { k: 'group', nodes: this.seq('}') }
      case '}': case '[': case ']':
        return null
      case 'num': {
        const [whole, fraction] = tok.text.split(/[,.]/)
        return { k: 'words', single: fraction === undefined,
          words: fraction === undefined ? [numberWords(whole)] : [numberWords(whole), 'virgulă', numberWords(fraction)] }
      }
      case 'ch': {
        if (tok.ch === '^') return { k: 'sup', x: this.arg() }
        if (tok.ch === '_') return { k: 'sub', x: this.arg() }
        if (tok.ch === ',') return { k: 'comma' }
        if (CHARS[tok.ch]) return { k: 'words', words: [CHARS[tok.ch]] }
        if (/[A-Za-zĂÂÎȘȚăâîșț]/.test(tok.ch)) return { k: 'words', words: [tok.ch], single: true }
        return null // brackets, bars, dots: not read
      }
      case 'cmd': {
        const name = tok.name
        if (name === 'frac' || name === 'dfrac' || name === 'tfrac') return { k: 'frac', a: this.arg(), b: this.arg() }
        if (name === 'sqrt') {
          let index: Node | null = null
          if (this.peek()?.t === '[') {
            this.i++
            index = { k: 'group', nodes: this.seq(']') }
          }
          return { k: 'sqrt', index, x: this.arg() }
        }
        if (RAW.has(name)) return { k: 'raw', text: this.rawArg() }
        if (WORDS[name]) return { k: 'words', words: [WORDS[name]] }
        if (SILENT.has(name)) return null
        // unknown (\overline, \mathbb, \vec, …): read what it holds
        return this.peek()?.t === '{' ? this.arg() : null
      }
    }
  }
}

function words(node: Node): string[] {
  switch (node.k) {
    case 'words': return node.words
    case 'raw': return node.text ? [node.text] : []
    case 'comma': return [',']
    case 'group': return seqWords(node.nodes)
    case 'sub': return words(node.x)
    case 'sup': {
      const x = words(node.x)
      if (x.length === 1 && x[0] === 'doi') return ['la pătrat']
      if (x.length === 1 && x[0] === 'trei') return ['la cub']
      if (x.length === 1 && x[0] === 'grade') return ['grade']
      return ['la puterea', ...x]
    }
    case 'frac': {
      const a = words(node.a)
      const b = words(node.b)
      return a.length === 1 && b.length === 1 ? [...a, 'pe', ...b] : ['fracția', ...a, ',', 'supra', ...b]
    }
    case 'sqrt':
      return node.index ? ['radical de ordinul', ...words(node.index), 'din', ...words(node.x)] : ['radical din', ...words(node.x)]
  }
}

function seqWords(nodes: Node[]): string[] {
  return nodes.flatMap(words)
}

function join(parts: string[]): string {
  return parts.join(' ').replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim()
}

/** One formula (without the $) as words. */
export function speakLatex(latex: string): string {
  return join(seqWords(new Parser(tokenize(latex)).seq()))
}

/** A statement (Markdown + $…$ / $$…$$) as text for the voice. */
export function speakMath(text: string): string {
  const spoken = text
    .replace(/\$\$([\s\S]+?)\$\$|\$([^$]+)\$/g, (_, block: string | undefined, inline: string | undefined) =>
      ` ${speakLatex(block ?? inline ?? '')} `)
    .replace(/\*\*|__|`/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  return spoken.replace(/[ \t]+/g, ' ').replace(/ ([.,;:!?])/g, '$1').replace(/\n{2,}/g, '\n').trim()
}

/** The options of a grila: "Varianta A: trei pe patru. Varianta B: …". */
export function speakOptions(options: string[]): string {
  return options
    .map((o, i) => `Varianta ${String.fromCharCode(65 + i)}: ${speakMath(o).replace(/[.\s]+$/, '')}.`)
    .join(' ')
}
