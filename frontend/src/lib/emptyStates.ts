/**
 * Every "nothing here" of the app in one place, per role and page: what is (not) there, in a calm sentence, and the
 * way forward. Shown by components/EmptyState. Never a digit as the picture: next to a grade it would read as one.
 */
export interface EmptyText {
  title: string
  body?: string
  symbol?: string
  action?: { label: string; to: string }
}

export const EMPTY = {
  student: {
    noTests: {
      title: 'Nu ai teste de făcut acum.',
      body: 'Apar aici imediat ce profesorul publică unul.',
      symbol: '∅',
      action: { label: 'Fă recapitularea de azi', to: '/review' },
    },
    noAttempts: {
      title: 'Nu ai dat încă niciun test.',
      body: 'Rezultatele apar aici după primul test predat.',
      symbol: '✓',
    },
    noGrades: { title: 'Nicio notă încă.', body: 'Apare după primul test corectat.', symbol: '★' },
    reviewDone: {
      title: 'Gata pe azi! Revino mâine.',
      body: 'Întrebările greșite revin la timp, ca să nu le uiți.',
      symbol: '✓',
      action: { label: 'Exersează un capitol', to: '/progress' },
    },
  },
  parent: {
    noChildren: {
      title: 'Leagă contul copilului.',
      body: 'Cere profesorului să te lege de copilul tău. După aceea, copilul apare aici.',
      symbol: '♡',
    },
    noGrades: { title: 'Nicio notă încă.', body: 'Apare după primul test corectat.', symbol: '★' },
  },
  teacher: {
    nothingToGrade: {
      title: 'Totul e corectat.',
      body: 'Lucrările predate apar aici.',
      symbol: '✓',
      action: { label: 'Dă o temă nouă', to: '/admin/assignments' },
    },
    nothingGraded: { title: 'Nicio lucrare notată încă.', symbol: '✓' },
    noQuizzes: { title: 'Niciun test încă.', body: 'Adaugă primul: de la zero, din poze sau din colecție.', symbol: '?' },
    emptyFolder: { title: 'Folderul e gol.', body: 'Ca să aduci teste aici: le bifezi pe pagina Teste și apeși „Mută în folder”.', symbol: '?' },
    noQuestions: { title: 'Nicio întrebare încă.', body: 'Adaug-o pe prima.', symbol: '?' },
    noAssignments: { title: 'Nicio temă încă.', body: 'Apasă „Dă o temă”: alegi testul, clasa și termenul.', symbol: '∑' },
    noExercises: { title: 'Niciun exercițiu.', body: 'Adaugă exerciții, apoi poți face un test din ele.', symbol: '∑' },
    noChapters: { title: 'Niciun capitol.', symbol: '§' },
    noBooks: { title: 'Nicio carte.', symbol: '§' },
    noClasses: { title: 'Nicio clasă.', body: 'Adaug-o pe prima.', symbol: '#' },
    noStudents: { title: 'Niciun elev înscris.', body: 'Trimite elevilor linkul de invitație al clasei.', symbol: '#' },
  },
} satisfies Record<string, Record<string, EmptyText>>
