import axe from 'axe-core'

/**
 * The accessibility problems axe finds in `root`, one line each ("rule: what, where"). jsdom draws nothing, so the
 * rules that need a layout are off: colour contrast (checked on the theme in lib/contrast.test.ts) and "region" (a
 * piece rendered on its own sits outside the app's landmarks).
 */
export async function axeViolations(root: Element = document.body): Promise<string[]> {
  const result = await axe.run(root, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    resultTypes: ['violations'],
  })
  return result.violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${v.help} — ${n.target.join(' ')}`))
}
