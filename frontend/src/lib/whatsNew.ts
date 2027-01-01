import type { Role } from '@/lib/api'

/**
 * „Ce e nou”: what a release brought, in a few words for the people it is for. Written by hand, newest first; an `id` is
 * never reused or changed (it is what the browser remembers as read).
 */
export interface NewsItem {
  id: string
  /** The day of the release, YYYY-MM-DD. */
  date: string
  roles: readonly Role[]
  title: string
  text: string
}

export const NEWS: readonly NewsItem[] = [
  {
    id: '2027-01-foldere-teste',
    date: '2027-01-01',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Foldere pentru teste',
    text: 'Pe pagina Teste faci câte foldere vrei, și foldere în foldere. Bifezi testele și apeși „Mută în folder”. Elevii nu le văd.',
  },
  {
    id: '2027-01-filtre-teste',
    date: '2027-01-01',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Filtre în lista de teste',
    text: 'Pe pagina Teste alegi doar testele date ca temă, cu lucrări sau fără, și le ordonezi după nume, termen sau medie.',
  },
  {
    id: '2027-01-rezolvare-in-pasi',
    date: '2027-01-01',
    roles: ['STUDENT', 'PARENT'],
    title: 'Rezolvarea în pași, după notă',
    text: 'Când primești nota, vezi la fiecare greșeală răspunsul corect și rezolvarea. La „Scrie pe ecran”, enunțul stă lângă foaie.',
  },
  {
    id: '2027-01-rezolvare-in-pasi-profesor',
    date: '2027-01-01',
    roles: ['ADMIN', 'TEACHER'],
    title: 'Rezolvarea în pași, la corectură și la mesaje',
    text: 'O vezi la fiecare întrebare din lucrare, iar într-un mesaj despre o întrebare o pui cu un buton. Elevul o vede după ce primește nota, chiar dacă mai are încercări.',
  },
  {
    id: '2027-01-publicare-in-grup',
    date: '2027-01-01',
    roles: ['ADMIN', 'TEACHER'],
    title: 'Publici mai multe teste odată',
    text: 'La „Teste” bifezi ciornele și apeși „Publică selectate”: alegi clasa și câte încercări au elevii. Cu „Salvează ca șabloane”, testele dau întrebări la „Simulare EN” fără să apară la elevi.',
  },
  {
    id: '2027-01-anul-in-cifre',
    date: '2027-01-01',
    roles: ['STUDENT', 'PARENT'],
    title: 'Anul în cifre',
    text: 'Tot ce s-a lucrat din septembrie, cu o diplomă de tipărit. E pe pagina de progres sau pe pagina copilului.',
  },
  {
    id: '2026-12-grupe',
    date: '2026-12-31',
    roles: ['ADMIN', 'TEACHER'],
    title: 'Grupe de lucru',
    text: 'La „Rezultate”, butonul „Fă grupe” împarte clasa în grupe amestecate sau pe niveluri, gata de tipărit.',
  },
  {
    id: '2026-12-sfaturi-acasa',
    date: '2026-12-31',
    roles: ['PARENT'],
    title: 'Ce poți face acasă',
    text: 'Pe pagina copilului vezi câteva lucruri simple de făcut împreună, după ce i-a mers mai greu.',
  },
  {
    id: '2026-12-live-ajutor',
    date: '2026-12-31',
    roles: ['STUDENT'],
    title: 'Nu am înțeles, în testul live',
    text: 'Apasă „Nu am înțeles” pe telefon și profesorul vede, fără să ridici mâna.',
  },
  {
    id: '2026-12-live-ajutor-profesor',
    date: '2026-12-31',
    roles: ['ADMIN', 'TEACHER'],
    title: 'Cine n-a înțeles, în testul live',
    text: 'Pe proiector apare câți elevi au apăsat „Nu am înțeles”. Numele se văd doar dacă apeși „Arată cine”.',
  },
  {
    id: '2026-12-calcul-rapid',
    date: '2026-12-31',
    roles: ['STUDENT'],
    title: 'Calcul rapid',
    text: 'La Exersez: un minut de calcule, pe cinci niveluri. Recordul îl vezi doar tu.',
  },
  {
    id: '2026-12-dictionar',
    date: '2026-12-31',
    roles: ['STUDENT', 'PARENT', 'TEACHER'],
    title: 'Dicționar',
    text: 'Termenii din lecții, cu ce înseamnă fiecare. În lecție, un cuvânt subliniat cu puncte se poate apăsa.',
  },
  {
    id: '2026-12-dictionar-admin',
    date: '2026-12-31',
    roles: ['ADMIN'],
    title: 'Dicționar',
    text: 'La Capitole EN → Dicționar adaugi termenii din lecții. Elevii îi apasă în lecție și văd ce înseamnă.',
  },
  {
    id: '2026-12-ai-inteles',
    date: '2026-12-31',
    roles: ['STUDENT', 'PARENT'],
    title: 'Ai înțeles?',
    text: 'Sub lecția unui capitol pot apărea câteva întrebări scurte: alegi și vezi pe loc de ce. Fără punctaj, nu se salvează.',
  },
  {
    id: '2026-12-ai-inteles-editor',
    date: '2026-12-31',
    roles: ['ADMIN'],
    title: 'Întrebări de verificare în lecție',
    text: 'La Capitole EN, pe pagina unui capitol, poți scrie până la zece întrebări scurte care apar sub lecție.',
  },
  {
    id: '2026-12-corecturi-elev',
    date: '2026-12-31',
    roles: ['STUDENT'],
    title: 'Corectează-ți greșelile',
    text: 'La testele unde profesorul permite, mai ai o încercare la fiecare întrebare greșită, pentru jumătate din punctele pierdute.',
  },
  {
    id: '2026-12-corecturi-profesor',
    date: '2026-12-31',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Corecturi pentru puncte',
    text: 'Pe pagina unui test poți lăsa elevii să-și corecteze greșelile după notă. Vezi ambele valori: nota și cât ar fi cu corecturi.',
  },
  {
    id: '2026-12-intrebare-gresita',
    date: '2026-12-31',
    roles: ['STUDENT'],
    title: 'Întrebarea asta e greșită',
    text: 'În rezultatul unui test, sub fiecare întrebare, îi poți spune profesorului că răspunsul, enunțul sau figura e greșită.',
  },
  {
    id: '2026-12-intrebari-semnalate',
    date: '2026-12-31',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Întrebări semnalate de elevi',
    text: 'Când un elev spune că o întrebare e greșită, o vezi pe Acasă, cu motivul, și de acolo schimbi răspunsul corect.',
  },
  {
    id: '2026-12-clasa-de-proba',
    date: '2026-12-31',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Clasă de probă',
    text: 'Un profesor fără clase poate încerca aplicația pe o clasă cu elevi inventați și lucrări de corectat, din Acasă. O șterge când vrea, cu tot ce e în ea.',
  },
  {
    id: '2026-12-comentariu-vocal',
    date: '2026-12-31',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Comentariu vocal la corectare',
    text: 'Sub comentariul scris, „Înregistrează un comentariu” îți ia vocea, cel mult un minut. Elevul îl ascultă pe pagina cu nota, după ce finalizezi lucrarea.',
  },
  {
    id: '2026-12-asculta-profesorul',
    date: '2026-12-31',
    roles: ['STUDENT'],
    title: 'Asculți ce îți spune profesorul',
    text: 'La o lucrare corectată poate apărea și un comentariu înregistrat de profesor, chiar sub răspunsul tău.',
  },
  {
    id: '2026-12-bilet-de-iesire',
    date: '2026-12-31',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Bilet de ieșire',
    text: 'Din pagina clasei: trei întrebări scurte la sfârșitul orei, din capitolul ales. La final vezi cine a înțeles și cine mai are de lucru.',
  },
  {
    id: '2026-12-video',
    date: '2026-12-31',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Explicații video',
    text: 'La o întrebare sau la un capitol poți pune un link de YouTube. La întrebare, elevul îl vede doar după ce răspunde.',
  },
  {
    id: '2026-12-teacher-week',
    date: '2026-12-31',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Săptămâna trecută, pe clase',
    text: 'Lunea vezi pe Acasă ce lucrări așteaptă, cine n-a predat nicio temă și la ce capitol stă cel mai slab clasa.',
  },
  {
    id: '2026-12-parent-seen',
    date: '2026-12-31',
    roles: ['PARENT'],
    title: 'Butonul „Am văzut”',
    text: 'La o lucrare cu nota finală și la un raport primit, apasă „Am văzut”, iar profesorul află că ai citit.',
  },
  {
    id: '2026-12-parent-seen-teacher',
    date: '2026-12-31',
    roles: ['TEACHER', 'ADMIN'],
    title: 'Afli ce au văzut părinții',
    text: 'La statisticile testului și la rapoarte scrie „Văzut de părinte”, cu data, după ce părintele confirmă.',
  },
  {
    id: '2026-12-hide-clock',
    date: '2026-12-31',
    roles: ['STUDENT'],
    title: 'Poți ascunde ceasul la test',
    text: 'Apasă „Ascunde ceasul” în banda de sus. Revine singur când mai ai 10 minute.',
  },
  {
    id: '2026-12-study-reminder',
    date: '2026-12-31',
    roles: ['STUDENT'],
    title: 'Aducere aminte la ora ta',
    text: 'Alege în Contul meu ora la care vrei să exersezi. Dacă n-ai recapitulat încă în ziua aceea, îți amintim.',
  },
  {
    id: '2026-12-feedback-reply',
    date: '2026-12-31',
    roles: ['STUDENT', 'PARENT', 'TEACHER', 'PRINCIPAL', 'ADMIN'],
    title: 'Primești răspuns la mesajele tale',
    text: 'Ce ai scris cu „Spune-ne ce nu merge” și răspunsul primit sunt în Contul meu, la „Părerile mele”.',
  },
]

const key = (role: Role) => `mathlms-whats-new-${role}`

/** The news for this role, newest first. */
export function newsFor(role: Role, news: readonly NewsItem[] = NEWS): NewsItem[] {
  return news.filter((item) => item.roles.includes(role))
}

/** Whether this browser has not shown the role's latest news yet. */
export function hasUnreadNews(role: Role, news: readonly NewsItem[] = NEWS): boolean {
  const latest = newsFor(role, news)[0]
  if (!latest) return false
  try {
    return localStorage.getItem(key(role)) !== latest.id
  } catch {
    return false // blocked storage: a dot that never goes away would be worse than none
  }
}

export function markNewsRead(role: Role, news: readonly NewsItem[] = NEWS): void {
  const latest = newsFor(role, news)[0]
  if (!latest) return
  try {
    localStorage.setItem(key(role), latest.id)
  } catch {
    // the dot is not shown either
  }
}
