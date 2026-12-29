import { Page } from '@/components/Page'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cacheGeneration, readStored, writeStored } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { ArrowLeft, ImagePlus, MessageCircle, Send, X } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { MathContent } from '@/components/MathContent'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import {
  deleteConversation,
  deleteConversationMessage,
  getConversation,
  getConversationMessages,
  listConversations,
  listMessageContacts,
  markConversationRead,
  resolveConversation,
  sendConversationMessage,
  startConversation,
  type ConversationSummary,
  type MessageContact,
  type ThreadMessage,
} from '@/lib/api'
import { useCommentSnippets } from '@/lib/useCommentSnippets'
import { usePageTitle } from '@/lib/usePageTitle'
import { isStaff, NAV_COUNTS_CHANGED } from '@/lib/roles'
import { errorMessage } from '@/lib/errors'
import { formatDate, roCount } from '@/lib/format'
import { useConfirm } from '@/components/useConfirm'
import { LoadingRows } from '@/components/LoadingCards'
import { PhotoViewer } from '@/components/PhotoViewer'

const FILTERS = [
  { value: 'all', label: 'Toate' },
  { value: 'unread', label: 'Necitite' },
  { value: 'attempts', label: 'Despre lucrări' },
] as const

function QuickReplies({ onPick }: { onPick: (text: string) => void }) {
  const bank = useCommentSnippets()
  if (!bank.snippets.length) return null
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Comentarii din banca de comentarii">
      {bank.snippets.map((snippet) => (
        <button key={snippet.id} type="button" className="rounded-full border px-2 py-1 text-xs hover:bg-muted"
          onClick={() => { onPick(snippet.text); bank.markUsed(snippet.id) }}>
          {snippet.text}
        </button>
      ))}
    </div>
  )
}

function messageImageUrl(url: string) { return url }

const listKey = queryKeys.messages.conversations

export function MessagesPage() {
  usePageTitle('Mesaje')
  const { user } = useAuth()
  const { id } = useParams()
  const navigate = useNavigate()
  const conversationId = id ? Number(id) : null
  const staff = isStaff(user?.role)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value'] | 'students' | 'parents'>('all')
  // The conversation list is kept between visits, per filter (lib/queryClient readStored); the messages of a conversation are not:
  // those always come from the server.
  const [conversations, setConversations] = useState<ConversationSummary[]>(() => readStored(listKey('all')) ?? [])
  const [conversation, setConversation] = useState<ConversationSummary | null>(null)
  const [messages, setMessages] = useState<ThreadMessage[]>([])
  const [contacts, setContacts] = useState<MessageContact[]>([])
  const [showContacts, setShowContacts] = useState(false)
  const [draft, setDraft] = useState('')
  const [images, setImages] = useState<File[]>([])
  // The pictures of one message, shown large; null = closed.
  const [viewer, setViewer] = useState<{ urls: string[]; index: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(() => readStored(listKey('all')) === undefined)
  const [error, setError] = useState<string | null>(null)
  // Conversations ticked for one delete of several (teachers only).
  const [ticked, setTicked] = useState<Set<number>>(() => new Set())
  const { confirm, dialog: confirmDialog } = useConfirm()
  const threadEnd = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const draftKey = conversationId ? `mathlms.message-draft.${user?.email ?? 'user'}.${conversationId}` : null

  // what is on screen now: an answer for a filter or conversation left meanwhile is dropped
  const shown = useRef({ filter, conversationId })
  useLayoutEffect(() => {
    shown.current = { filter, conversationId }
  }, [filter, conversationId])

  const reloadList = useCallback(async () => {
    const since = cacheGeneration()
    const result = await listConversations(filter)
    writeStored(listKey(filter), result, since)
    if (shown.current.filter !== filter) return
    setConversations(result)
  }, [filter])

  const lastMarked = useRef<string | null>(null)
  const reloadThread = useCallback(async () => {
    if (!conversationId) return
    const [thread, details] = await Promise.all([getConversationMessages(conversationId), getConversation(conversationId)])
    if (shown.current.conversationId !== conversationId) return
    setMessages(thread)
    setConversation(details)
    // „citit” only when something new arrived since the last mark (not on every 5-second poll)
    const newest = thread.length === 0 ? 0 : Math.max(...thread.map((m) => m.id))
    const key = `${conversationId}:${newest}`
    if (lastMarked.current === key) return
    lastMarked.current = key
    // the menu's unread number drops now, not at the next page
    await markConversationRead(conversationId)
      .then(() => window.dispatchEvent(new Event(NAV_COUNTS_CHANGED)))
      .catch(() => { lastMarked.current = null })
  }, [conversationId])

  useEffect(() => {
    let cancelled = false
    // what this filter showed last time, at once; else an empty list while it loads (never the other filter's rows)
    const kept = readStored<ConversationSummary[]>(listKey(filter))
    setConversations(kept ?? [])
    setLoading(kept === undefined)
    reloadList().catch((e) => !cancelled && setError(errorMessage(e))).finally(() => !cancelled && setLoading(false))
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reloadList().catch(() => undefined)
    }, 30_000)
    const visible = () => { if (document.visibilityState === 'visible') reloadList().catch(() => undefined) }
    document.addEventListener('visibilitychange', visible)
    return () => { cancelled = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', visible) }
  }, [filter, reloadList])

  useEffect(() => {
    // another conversation: never show the previous one's messages while this one loads
    setConversation(null)
    setMessages([])
    if (!conversationId) return
    let cancelled = false
    const load = () => reloadThread().catch((e) => !cancelled && setError(errorMessage(e)))
    void load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 5000)
    const visible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', visible)
    return () => { cancelled = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', visible) }
  }, [conversationId, reloadThread])

  useEffect(() => {
    if (!draftKey) { setDraft(''); return }
    try { setDraft(localStorage.getItem(draftKey) ?? '') } catch { setDraft('') }
  }, [draftKey])

  useEffect(() => {
    threadEnd.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages.length])

  const shownFilters = useMemo(() => staff ? [...FILTERS, { value: 'students' as const, label: 'Elevi' }, { value: 'parents' as const, label: 'Părinți' }] : FILTERS, [staff])

  async function beginConversation(contact: MessageContact) {
    setError(null)
    setBusy(true)
    try {
      const request = staff
        ? { otherId: contact.id, studentId: contact.studentId ?? undefined }
        : { teacherId: contact.id, studentId: contact.studentId ?? undefined }
      const created = await startConversation(request)
      setShowContacts(false)
      await reloadList()
      navigate(`/mesaje/${created.id}`)
    } catch (e) {
      setError(errorMessage(e))
    } finally { setBusy(false) }
  }

  async function openContactPicker() {
    setError(null)
    setShowContacts((value) => !value)
    if (contacts.length) return
    try { setContacts(await listMessageContacts()) } catch (e) { setError(errorMessage(e)) }
  }

  async function submitMessage(event?: React.FormEvent) {
    event?.preventDefault()
    if (!conversationId || !draft.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await sendConversationMessage(conversationId, draft, images)
      if (draftKey) { try { localStorage.removeItem(draftKey) } catch { /* optional draft */ } }
      setDraft('')
      setImages([])
      if (fileInput.current) fileInput.current.value = ''
      await Promise.all([reloadThread(), reloadList()])
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }

  async function markResolved() {
    if (!conversationId) return
    setBusy(true)
    try { await resolveConversation(conversationId); await reloadThread(); await reloadList() }
    catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }

  const listed = conversation && conversation.id === conversationId && !conversations.some((c) => c.id === conversation.id)
    ? [conversation, ...conversations] : conversations
  const tickedShown = listed.filter((c) => ticked.has(c.id))
  const allTicked = listed.length > 0 && tickedShown.length === listed.length

  function toggle(id: number) {
    setTicked((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function removeTicked() {
    const chosen = tickedShown
    if (chosen.length === 0) return
    const yes = await confirm({
      title: `Ștergi ${roCount(chosen.length, 'conversație', 'conversații')}?`,
      body: (
        <>
          <ul className="mb-2 list-disc pl-5">{chosen.map((c) => <li key={c.id}>{c.otherName}{c.subject ? ` · ${c.subject}` : ''}</li>)}</ul>
          Se șterg pentru amândoi: toate mesajele și pozele din ele dispar și pentru elev sau părinte. Nu se poate anula.
        </>
      ),
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!yes) return
    setError(null)
    const failures: string[] = []
    const gone = new Set<number>()
    for (const c of chosen) {
      try {
        await deleteConversation(c.id)
        gone.add(c.id)
      } catch (e) {
        failures.push(`${c.otherName}: ${errorMessage(e)}`)
      }
    }
    setTicked(new Set())
    setConversations((old) => old.filter((c) => !gone.has(c.id)))
    if (conversationId !== null && gone.has(conversationId)) navigate('/mesaje')
    if (failures.length > 0) setError(failures.join(' · '))
    await reloadList().catch(() => undefined)
  }

  async function deleteOwnMessage(messageId: number) {
    try { await deleteConversationMessage(messageId); await reloadThread() }
    catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Page width="wide">
      {confirmDialog}
      <PageHeader title="Mesaje" description="Conversații private cu profesorii, elevii și părinții." />
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <div className="grid min-h-[65vh] gap-3 md:grid-cols-[18rem_minmax(0,1fr)]">
        <Card className={conversationId ? 'hidden md:block' : 'block'}>
          <CardContent className="space-y-3 p-3">
            <Button className="w-full" size="sm" onClick={() => void openContactPicker()}>Mesaj nou</Button>
            {showContacts && (
              <div className="space-y-1 rounded-md border p-2" role="group" aria-label="Alege destinatarul">
                <p className="px-2 py-1 text-xs font-medium text-muted-foreground">Alege persoana</p>
                {contacts.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">Nu ai încă persoane disponibile pentru mesaje.</p>}
                {contacts.map((contact, index) => (
                  <button key={`${contact.id}:${contact.studentId}:${index}`} type="button" disabled={busy}
                    onClick={() => void beginConversation(contact)} className="block w-full rounded px-2 py-2 text-left text-sm hover:bg-muted">
                    <span className="block font-medium">{contact.fullName}</span>
                    <span className="block text-xs text-muted-foreground">{contact.role === 'TEACHER' || contact.role === 'ADMIN' ? 'Profesor' : contact.role === 'PARENT' ? 'Părinte' : 'Elev'}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filtre conversații">
              {shownFilters.map((entry) => (
                <button key={entry.value} type="button" aria-pressed={filter === entry.value} onClick={() => setFilter(entry.value)}
                  className={`rounded-full border px-2 py-1 text-xs ${filter === entry.value ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground'}`}>
                  {entry.label}
                </button>
              ))}
            </div>
            {loading && conversations.length === 0 && <div className="p-3"><LoadingRows rows={3} label="Se încarcă…" /></div>}
            {!loading && conversations.length === 0 && <p className="p-3 text-center text-sm text-muted-foreground">Nu ai conversații încă.</p>}
            {staff && listed.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 px-1 text-xs">
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-primary" checked={allTicked}
                         onChange={() => setTicked(allTicked ? new Set() : new Set(listed.map((c) => c.id)))} />
                  Selectează toate
                </label>
                {tickedShown.length > 0 && (
                  <>
                    <span className="text-muted-foreground">{roCount(tickedShown.length, 'selectată', 'selectate')}</span>
                    <Button size="sm" variant="destructive" onClick={() => void removeTicked()}>Șterge selectate</Button>
                    <Button size="sm" variant="ghost" onClick={() => setTicked(new Set())}>Deselectează</Button>
                  </>
                )}
              </div>
            )}
            <ul className="space-y-1">
              {/* The open conversation stays listed even before its first message (the inbox leaves those out). */}
              {listed.map((item) => (
                <li key={item.id} className="flex items-start gap-1">
                  {staff && (
                    <input type="checkbox" className="mt-3 ml-1 size-4 shrink-0 accent-primary"
                           aria-label={`Selectează conversația cu ${item.otherName}`}
                           checked={ticked.has(item.id)} onChange={() => toggle(item.id)} />
                  )}
                  <button type="button" onClick={() => navigate(`/mesaje/${item.id}`)} aria-current={conversationId === item.id ? 'page' : undefined}
                    className={`w-full min-w-0 rounded-lg px-3 py-2 text-left ${conversationId === item.id ? 'bg-primary/10' : 'hover:bg-muted'}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${item.unreadCount ? 'font-semibold' : 'font-medium'}`}>{item.otherName}</span>
                      {item.unreadCount > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-white">{item.unreadCount}</span>}
                    </span>
                    {item.attemptId !== null && (
                      <span className="mt-0.5 block truncate text-xs text-info-foreground">
                        Despre lucrare{item.questionText ? `: ${item.questionText}` : ''}
                      </span>
                    )}
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{item.preview || item.subject || 'Conversație nouă'}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{formatDate(item.lastMessageAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className={conversationId ? 'flex min-h-[65vh] flex-col' : 'hidden md:flex md:items-center md:justify-center'}>
          {!conversationId || !conversation ? (
            <CardContent className="p-8 text-center text-muted-foreground">
              <MessageCircle aria-hidden="true" className="mx-auto mb-2 size-8" />
              <p>Alege o conversație sau începe una nouă.</p>
            </CardContent>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Button size="icon" variant="ghost" className="md:hidden" aria-label="Înapoi la mesaje" onClick={() => navigate('/mesaje')}><ArrowLeft aria-hidden="true" /></Button>
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">{conversation.otherName}</h2>
                    {conversation.subject && <p className="truncate text-xs text-muted-foreground">{conversation.subject}</p>}
                    {conversation.officeHoursNote && <p className="text-xs text-muted-foreground">{conversation.officeHoursNote}</p>}
                  </div>
                </div>
                {staff && !conversation.resolved && <Button size="sm" variant="outline" disabled={busy} onClick={() => void markResolved()}>Marchează rezolvat</Button>}
                {conversation.resolved && <span className="text-xs text-success-foreground">Rezolvat</span>}
              </div>
              {conversation.questionText && (
                <div className="border-b bg-muted/40 px-4 py-3 text-sm">
                  <p className="mb-1 text-xs font-medium text-muted-foreground">Întrebarea din lucrare · {conversation.questionPoints ?? 0} p</p>
                  <MathContent>{conversation.questionText}</MathContent>
                  <Link className="mt-1 inline-block text-xs text-primary underline" to={user?.role === 'PARENT' ? `/parent/children/${conversation.studentId}/attempts/${conversation.attemptId}` : `/quizzes/attempts/${conversation.attemptId}/result`}>Deschide lucrarea</Link>
                </div>
              )}
              <div className="flex-1 space-y-3 overflow-y-auto p-4" role="log" aria-live="polite" aria-label="Mesaje">
                {messages.map((message) => (
                  <article key={message.id} className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${message.mine ? 'ml-auto bg-primary/10' : 'bg-muted'}`}>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">{message.mine ? 'Tu' : message.senderName} · {formatDate(message.createdAt)}</p>
                    <MathContent className="whitespace-pre-wrap">{message.body}</MathContent>
                    {message.images.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{message.images.map((image, index) => (
                      <button key={image} type="button" aria-label={`Deschide imaginea ${index + 1} atașată la mesaj`} className="cursor-zoom-in rounded-lg"
                        onClick={() => setViewer({ urls: message.images.map(messageImageUrl), index })}>
                        <img src={messageImageUrl(image)} alt="Imagine atașată la mesaj" loading="lazy" className="max-h-48 max-w-full rounded-lg border object-contain" />
                      </button>
                    ))}</div>}
                    <div className="mt-1 flex justify-end gap-2 text-xs text-muted-foreground">
                      {message.mine && message.readByOther && <span>Văzut</span>}
                      {message.mine && !message.deletedAt && Date.now() - new Date(message.createdAt).getTime() <= 5 * 60 * 1000 && <button type="button" className="underline" onClick={() => void deleteOwnMessage(message.id)}>Șterge</button>}
                    </div>
                  </article>
                ))}
                <div ref={threadEnd} />
              </div>
              <form ref={form} onSubmit={(event) => void submitMessage(event)} className="space-y-2 border-t p-3">
                {staff && <QuickReplies onPick={(text) => setDraft((old) => old ? `${old}\n${text}` : text)} />}
                <Textarea aria-label="Scrie un mesaj" placeholder="Scrie un mesaj… Folosește $…$ pentru formule." value={draft} maxLength={4000}
                  onChange={(event) => {
                    setDraft(event.target.value)
                    if (draftKey) { try { localStorage.setItem(draftKey, event.target.value) } catch { /* optional draft */ } }
                  }}
                  onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.current?.requestSubmit() } }} />
                {draft.trim() && <MathContent className="rounded bg-muted/50 px-2 py-1 text-sm">{draft}</MathContent>}
                {images.length > 0 && <div className="flex flex-wrap gap-2">{images.map((image, index) => <span key={`${image.name}:${index}`} className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs">{image.name}<button type="button" aria-label={`Elimină ${image.name}`} onClick={() => setImages((old) => old.filter((_, i) => i !== index))}><X className="size-3" /></button></span>)}</div>}
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <Button type="button" size="icon" variant="outline" aria-label="Atașează imagini" disabled={busy || images.length >= 3} onClick={() => fileInput.current?.click()}><ImagePlus aria-hidden="true" /></Button>
                    <input ref={fileInput} type="file" aria-label="Fișiere imagine" accept="image/jpeg,image/png" multiple className="hidden" onChange={(event) => setImages((old) => [...old, ...Array.from(event.target.files ?? [])].slice(0, 3))} />
                    <span className="text-xs text-muted-foreground">Enter trimite · Shift+Enter trece la rând nou</span>
                  </span>
                  <Button type="submit" size="sm" disabled={busy || !draft.trim()}><Send aria-hidden="true" className="mr-1 size-4" />Trimite</Button>
                </div>
              </form>
            </>
          )}
        </Card>
      </div>
      <PhotoViewer
        urls={viewer?.urls ?? []}
        alt={(page) => `Imaginea ${page} atașată la mesaj`}
        title={(page, total) => `Imaginea ${page} din ${total}`}
        index={viewer?.index ?? null}
        onIndexChange={(index) => setViewer((v) => (v ? { ...v, index } : v))}
        onClose={() => setViewer(null)}
      />
    </Page>
  )
}
