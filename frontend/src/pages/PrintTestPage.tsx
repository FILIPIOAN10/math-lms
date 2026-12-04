import { useEffect, useState } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { useParams, useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { MathContent } from '@/components/MathContent'
import { getPaperPrint, getPrintVariant, questionImageUrl, type PrintVariant, type PrintVariantItem } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { paperUrl, sectionHeadings, SPACE_MM } from '@/lib/paperPrint'
import { usePageTitle } from '@/lib/usePageTitle'

function formatDate(iso: string | null) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return d && m && y ? `${d}.${m}.${y}` : iso
}

/**
 * 7.3: the printed test (or, with `barem=1`, its barem), every variant one after the other on its own page, as A4,
 * then the print dialog. Outside the app's frame so nothing but the paper prints.
 */
export function PrintTestPage() {
  const { printId } = useParams()
  const [params] = useSearchParams()
  const barem = params.get('barem') === '1'
  const space = SPACE_MM[params.get('spatiu') ?? 'm'] ?? SPACE_MM.m
  const withQr = params.get('qr') !== '0'
  const school = params.get('scoala') ?? ''
  const date = formatDate(params.get('data'))
  const [variants, setVariants] = useState<PrintVariant[] | null>(null)
  const [qrs, setQrs] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  usePageTitle(barem ? 'Barem' : 'Tipărește testul')

  useEffect(() => {
    const id = Number(printId)
    let cancelled = false
    getPaperPrint(id)
      .then((info) => Promise.all(info.letters.map((letter) => getPrintVariant(id, letter))))
      .then(async (list) => {
        if (cancelled) return
        if (withQr && !barem) {
          const codes: Record<string, string> = {}
          for (const v of list) {
            codes[v.letter] = await QRCode.toDataURL(paperUrl(window.location.origin, v.token, v.letter), { margin: 1, width: 160 })
          }
          if (!cancelled) setQrs(codes)
        }
        if (!cancelled) setVariants(list)
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [printId, withQr, barem])

  useEffect(() => {
    if (!variants) return
    const timer = window.setTimeout(() => window.print(), 600) // let the formulas and pictures settle first
    return () => window.clearTimeout(timer)
  }, [variants])

  if (error) return <p className="p-6">{error}</p>
  if (!variants) return <div className="p-6"><LoadingRows rows={4} label="Se pregătesc foile…" /></div>

  return (
    <div className="mx-auto max-w-[210mm] bg-white p-6 text-black print:max-w-none print:p-0" data-testid="print-test">
      <style>{'@page { size: A4; margin: 15mm; @bottom-right { content: counter(page); } } @media print { body { background: white; } }'}</style>
      {variants.map((variant, index) => (
        <section key={variant.letter} className={index > 0 ? 'break-before-page pt-6 print:pt-0' : undefined}
          data-testid={`variant-${variant.letter}`}>
          <header className="mb-4 flex items-start justify-between gap-4 border-b pb-2 text-sm">
            <div className="space-y-0.5">
              {school && <p className="font-medium">{school}</p>}
              <p>
                {variant.className && <>Clasa: {variant.className} · </>}
                {date && <>Data: {date}</>}
              </p>
              {!barem && <p className="pt-2">Nume și prenume: ______________________________</p>}
              <h1 className="pt-2 text-base font-semibold">
                {barem ? 'Barem — ' : ''}{variant.quizTitle}
                {variant.variants > 1 && <> · Varianta {variant.letter}</>}
              </h1>
            </div>
            {!barem && qrs[variant.letter] && (
              <figure className="shrink-0 text-center text-xs">
                <img src={qrs[variant.letter]} alt={`Cod QR pentru varianta ${variant.letter}`} className="size-24" />
                <figcaption>{variant.variants > 1 ? `Varianta ${variant.letter}` : 'Scanează după test'}</figcaption>
              </figure>
            )}
          </header>
          {barem ? <BaremTable variant={variant} /> : <Sheet items={variant.items} spaceMm={space} />}
        </section>
      ))}
    </div>
  )
}

function Sheet({ items, spaceMm }: { items: PrintVariantItem[]; spaceMm: number }) {
  const headings = sectionHeadings(items)
  return (
    <ol className="space-y-4 text-sm">
      {items.map((item, index) => {
        const heading = headings[index]
        return (
          <li key={item.id} className="break-inside-avoid" data-testid="print-item">
            {heading && <h2 className="mb-2 font-semibold">{heading}</h2>}
            <div className="flex gap-2">
              <span className="font-semibold">{item.number}.</span>
              <div className="min-w-0 flex-1 space-y-1">
                <MathContent>{item.statement}</MathContent>
                {item.image && <img src={questionImageUrl(item.id, item.image)} alt="" className="mx-auto max-h-60" />}
                {item.options.length > 0 && (
                  <ul className="grid grid-cols-2 gap-x-6 gap-y-1">
                    {item.options.map((o) => (
                      <li key={o.letter} className="flex gap-1"><span className="font-medium">{o.letter})</span><MathContent inline>{o.text}</MathContent></li>
                    ))}
                  </ul>
                )}
                {item.parts.map((p) => (
                  <div key={p.label} className="flex gap-1">
                    <span className="font-medium">{p.label}</span>
                    <MathContent inline>{p.statement}</MathContent>
                    <span className="text-neutral-600">({p.points}p)</span>
                  </div>
                ))}
                {item.type === 'NUMERIC' && <p>Răspuns: ____________</p>}
                {item.type === 'OPEN' && (
                  <div data-testid="answer-space" className="mt-1 rounded border border-neutral-300"
                    style={{
                      height: `${spaceMm}mm`,
                      backgroundImage: 'linear-gradient(#e5e5e5 1px, transparent 1px), linear-gradient(90deg, #e5e5e5 1px, transparent 1px)',
                      backgroundSize: '5mm 5mm',
                    }} />
                )}
              </div>
              <span className="shrink-0 text-neutral-600">{item.points}p</span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function BaremTable({ variant }: { variant: PrintVariant }) {
  return (
    <table className="w-full border-collapse text-sm" data-testid="barem">
      <thead>
        <tr className="border-b text-left"><th className="w-10 py-1">Nr.</th><th>Răspuns / rezolvare</th><th className="w-14 text-right">Puncte</th></tr>
      </thead>
      <tbody>
        {variant.items.map((item) => (
          <tr key={item.id} className="break-inside-avoid border-b align-top">
            <td className="py-1 font-semibold">{item.number}.</td>
            <td className="space-y-1 py-1">
              {item.correctLetter && <p data-testid="barem-letter">Varianta corectă: <b>{item.correctLetter})</b></p>}
              {item.answer && <p>Răspuns: <MathContent inline>{item.answer}</MathContent></p>}
              {item.solution && <MathContent>{item.solution}</MathContent>}
              {item.parts.map((p) => (
                <p key={p.label}><b>{p.label}</b> ({p.points}p) {p.solution && <MathContent inline>{p.solution}</MathContent>}</p>
              ))}
            </td>
            <td className="py-1 text-right">{item.points}</td>
          </tr>
        ))}
        <tr><td /><td className="py-1 text-right font-semibold">Total</td><td className="py-1 text-right font-semibold">{variant.maxScore}</td></tr>
      </tbody>
    </table>
  )
}
