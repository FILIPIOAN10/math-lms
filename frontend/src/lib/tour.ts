import type { Role } from '@/lib/api'

/**
 * One stop of the guided tour: the element marked `data-tour={anchor}` (a menu link uses its address, so the same
 * stop finds the side menu on a computer and the tab bar on a phone), and what to say about it.
 */
export interface TourStep {
  anchor: string
  title: string
  body: string
  /**
   * Where the same thing is on a screen that hides `anchor` (a menu group has no heading on a tablet's rail, a phone
   * keeps it under "Mai mult"), tried in order, each with the words for that place.
   */
  fallbacks?: { anchor: string; body: string }[]
}

const TOURS: Record<Role, TourStep[]> = {
  PRINCIPAL: [],
  STUDENT: [
    { anchor: '/quizzes', title: 'Testele mele', body: 'Aici găsești temele de făcut și notele tale.' },
    { anchor: '/review', title: 'Recapitulare', body: 'Câteva întrebări pe zi din ce ai greșit, ca să nu uiți.' },
    {
      anchor: 'group:Examen EN',
      title: 'Examen EN',
      body: 'Simularea, planul, capitolele și progresul tău. Apasă ca să le deschizi.',
      fallbacks: [
        { anchor: '/plan', body: 'Planul tău până la EN. Lângă el: simularea, capitolele EN și progresul tău.' },
        {
          anchor: 'more',
          body: 'Sub „Mai mult” e Examen EN: planul tău, simularea, capitolele și progresul. Tot acolo: calendarul și paginile de exersat.',
        },
      ],
    },
    { anchor: 'bell', title: 'Notificări', body: 'Clopoțelul te anunță când ai o temă nouă sau o notă.' },
  ],
  PARENT: [
    { anchor: 'bell', title: 'Notificări', body: 'Afli aici când copilul are o notă nouă sau o temă.' },
    { anchor: 'account', title: 'Contul meu', body: 'Alegi aici dacă primești pe email rezumatul săptămânii.' },
  ],
  TEACHER: [
    { anchor: '/admin/content', title: 'Clase', body: 'Clasele tale, elevii lor și capitolele.' },
    { anchor: '/admin/quizzes', title: 'Teste', body: 'Creezi teste și le dai ca temă.' },
    { anchor: '/admin/grading', title: 'Corectură', body: 'Lucrările predate care așteaptă nota.' },
    { anchor: 'bell', title: 'Notificări', body: 'Afli aici când un elev predă o lucrare.' },
  ],
  ADMIN: [
    { anchor: '/admin/content', title: 'Clase', body: 'Clasele, elevii lor și capitolele.' },
    { anchor: '/admin/quizzes', title: 'Teste', body: 'Creezi teste și le dai ca temă.' },
    { anchor: '/admin/grading', title: 'Corectură', body: 'Lucrările predate care așteaptă nota.' },
    { anchor: '/admin/students', title: 'Elevi', body: 'Aprobi conturile noi și legi părinții de copii.' },
    { anchor: 'bell', title: 'Notificări', body: 'Conturile noi și lucrările predate apar aici.' },
  ],
}

export function tourSteps(role: Role): TourStep[] {
  return TOURS[role]
}

/** The tour waits while a test is being taken: its screen must stay free. */
export function tourAllowedOn(pathname: string): boolean {
  return !pathname.endsWith('/take')
}
