import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePrivacyInfo } from '@/lib/queries'
import { usePageTitle } from '@/lib/usePageTitle'

/** The day of this text. When its meaning changes, raise PrivacyProperties.NOTICE_VERSION (backend) with it. */
const VERSION = '23 decembrie 2026'

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Points({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, i) => <li key={i}>{item}</li>)}
    </ul>
  )
}

/**
 * `/confidentialitate` (V127), open to everyone: what the app keeps about people, why, who sees it and for how long
 * (GDPR art. 13), in words a 14-year-old can follow. What it says must stay true to the code; who runs this
 * installation and which AI functions are on come from the server.
 */
export function PrivacyPage() {
  usePageTitle('Confidențialitate')
  const query = usePrivacyInfo()
  const info = query.data ?? null
  const contact = info?.contact
    ? <a href={`mailto:${info.contact}`} className="text-primary underline underline-offset-4">{info.contact}</a>
    : 'profesorul care ți-a dat contul'

  return (
    <main className="min-h-screen paper-grid px-4 py-6 sm:py-10">
      <Card className="mx-auto w-full max-w-3xl">
        <CardContent className="space-y-6 py-6 text-sm leading-relaxed sm:px-8">
          <header className="space-y-1">
            <h1 className="text-2xl font-semibold">Ce date păstrăm și de ce</h1>
            <p className="text-muted-foreground">Math LMS, teste și teme la matematică · versiunea din {VERSION}</p>
          </header>

          <Section title="Pe scurt">
            <Points items={[
              'Păstrăm ce e nevoie ca să dai teste și teme și ca profesorul să le corecteze.',
              'Notele tale le văd profesorii clasei, administratorul aplicației și părintele legat de contul tău. Colegii, nu.',
              'Nu avem reclame, nu te urmărim pe alte site-uri și nu vindem datele nimănui.',
              'Sub 16 ani, contul merge doar cu acordul unui părinte sau al tutorelui legal.',
              'Poți cere oricând o copie a datelor sau ștergerea lor.',
            ]} />
          </Section>

          <Section title="Cine răspunde de date">
            {info && !info.operator ? (
              <p data-testid="no-operator">
                Numele celui care răspunde de date nu e completat încă. Întreabă profesorul care ți-a dat contul.
              </p>
            ) : (
              <p>
                {info ? <strong>{info.operator}</strong> : '…'} hotărăște ce date se păstrează și răspunde de ele. Pentru
                orice întrebare sau cerere: {contact}.
              </p>
            )}
            {query.isError && !info && (
              <p role="alert" className="text-destructive">
                Numele și adresa celui care răspunde de date nu s-au încărcat. Reîncarcă pagina.
              </p>
            )}
          </Section>

          <Section title="Ce date păstrăm">
            <Points items={[
              <><strong>Despre cont:</strong> numele, emailul, clasa, școala, rolul (elev, părinte, profesor) și legătura dintre
                elev și părinte. Din parolă păstrăm doar o amprentă, din care parola nu se poate afla. Dacă intri cu Google,
                și numărul contului tău Google.</>,
              <><strong>Despre lucrul tău:</strong> testele și temele, răspunsurile, cât de sigur ai fost pe ele, pozele
                rezolvărilor, punctajele, notele și comentariile profesorului, scrise sau înregistrate cu vocea lui; recapitularea, „Problema zilei”, exercițiile,
                caietul de greșeli și fișa de formule, cu notițele tale; nota pe care ți-o dorești la Evaluarea Națională,
                planul, estimările, obiectivul zilei și insignele.</>,
              <><strong>Mesajele</strong> cu profesorul și pozele din ele, întrebările puse la un test, rapoartele pentru
                ședința cu părinții și ce ne scrii cu „Spune-ne ce nu merge” (cu pagina și tipul browserului).</>,
              <><strong>Acordul pentru cont:</strong> cine l-a dat, când și cum; pentru un părinte, numele și adresa la care
                am trimis cererea.</>,
              <><strong>Date tehnice:</strong> tipul dispozitivului, adresa IP și ora ultimei folosiri, cât ești conectat;
                notificările primite; telefoanele pe care ai pornit notificările; un jurnal cu acțiunile care țin de
                siguranța conturilor.</>,
            ]} />
            <p>
              Numărăm și de câte ori se deschide fiecare pagină și câte teste se încep și se predau, pe zile și pe rol (elev,
              părinte, profesor). Sunt doar numărători: nu notăm cine.
            </p>
            <p>
              Fișa de formule și capitolele pe care le deschizi rămân și pe dispozitivul tău, împreună cu numele și emailul
              contului, ca să le poți citi fără internet. Se șterg de acolo când ieși din cont. Notele, răspunsurile și pozele nu
              se păstrează pe dispozitiv.
            </p>
            <p>Nu cerem data nașterii, CNP-ul, adresa de acasă sau numărul de telefon.</p>
          </Section>

          <Section title="De ce avem voie să le păstrăm">
            <Points items={[
              'Contul elevului și tot ce ține de el: pentru că ești de acord sau, sub 16 ani, pentru că un părinte e de acord (art. 6 alin. 1 lit. a și art. 8 din GDPR).',
              'Conturile părinților și ale profesorilor: ca să le putem da serviciul pe care îl cer (art. 6 alin. 1 lit. b).',
              'Datele tehnice: ca să ținem conturile în siguranță, interesul legitim al tuturor (art. 6 alin. 1 lit. f).',
            ]} />
          </Section>

          <Section title="Cine le vede">
            <Points items={[
              'Tu și profesorii clasei tale.',
              'Administratorul aplicației, care se ocupă de conturi și de buna ei funcționare.',
              'Părintele legat de contul tău: temele, lucrările, notele și progresul. Conversațiile tale cu profesorul nu le vede.',
              'Directorul școlii, dacă are cont: doar mediile claselor, fără nume.',
              'Colegii nu îți văd notele. Dacă profesorul pornește clasamentul săptămânii, fiecare își vede doar numele lui.',
            ]} />
            <p>Ca aplicația să meargă, datele trec și prin firme care lucrează pentru noi, doar cât e nevoie:</p>
            <Points items={[
              'firma care ține serverul și copiile de siguranță (copiile sunt criptate);',
              'serviciul care trimite emailurile aplicației;',
              'Google, doar dacă alegi să intri cu contul Google;',
              'serviciul de notificări al browserului tău (Google, Apple, Mozilla sau Microsoft), doar dacă pornești notificările;',
              'YouTube (Google), doar dacă apeși „Vezi explicația video”: până atunci, pagina nu încarcă nimic de la YouTube.',
            ]} />
          </Section>

          <Section title="Funcțiile AI">
            {info && (info.aiQuestions || info.aiPhotos) ? (
              <>
                <p data-testid="ai-on">
                  Merg doar cu un acord separat, pe care îl poți da sau nu. Aplicația e la fel de folositoare și fără ele.
                  Cu acest acord, Google (Gemini) citește:
                </p>
                <Points items={[
                  info.aiQuestions && (
                    <><strong>întrebările din căsuța „Nu înțeleg…”</strong> și ultimele mesaje din aceeași discuție, fără
                      nume. Google le poate prelucra și în afara Uniunii Europene. Nu scrie acolo date personale.</>
                  ),
                  info.aiPhotos && (
                    <><strong>pozele rezolvărilor</strong>, fără numele contului, ca profesorul să primească o propunere de
                      punctaj. Nota o dă tot profesorul.</>
                  ),
                ].filter(Boolean)} />
              </>
            ) : (
              <p data-testid="ai-off">Acum, nicio funcție AI nu citește ce scriu sau ce fotografiază elevii.</p>
            )}
            <p>
              Aplicația calculează singură punctajul la grile, capitolele de repetat și o estimare a notei la Evaluarea
              Națională. Sunt orientative: nicio hotărâre despre tine nu se ia automat.
            </p>
          </Section>

          <Section title="Cât timp">
            <Points items={[
              'Contul și lucrul tău: cât există contul. Nu se șterg singure; se șterg la cererea ta sau a părintelui.',
              'După ștergere: numele, emailul, pozele, mesajele și înscrierile dispar. Punctajele rămân fără nume, ca mediile clasei să nu se schimbe.',
              'Copiile de siguranță: cel mult 90 de zile după aceea.',
              'O conectare: cel mult 7 zile, sau o oră în care nu folosești aplicația.',
              'Notificările: 60 de zile după ce le citești, 180 dacă nu le citești.',
              info?.aiQuestions && 'Întrebările la care căsuța „Nu înțeleg…” nu a știut să răspundă: 30 de zile.',
              'Jurnalele tehnice ale serverului (adresa IP, ora, pagina cerută, erorile apărute în pagină) se suprascriu pe măsură ce se umplu.',
            ].filter(Boolean)} />
          </Section>

          <Section title="Ce poți cere">
            <Points items={[
              <><strong>O copie a datelor:</strong> „Contul meu” → „Cere datele mele”. Primești pe email o arhivă pe care o
                poți deschide sau duce în altă parte.</>,
              <><strong>Ștergerea contului:</strong> „Contul meu” → „Șterge contul”.</>,
              <><strong>Retragerea acordului:</strong> elevul, din „Contul meu”; părintele, din emailul primit, din contul lui
                sau printr-un mesaj către profesor. Contul se oprește imediat. Ce s-a făcut până atunci rămâne valabil.</>,
              <><strong>Corectarea</strong> unei greșeli, <strong>oprirea folosirii</strong> datelor cât verificăm ceva sau
                să spui că <strong>nu ești de acord</strong> cu un anumit fel de a le folosi: scrie la {contact}.</>,
            ]} />
            <p>
              Răspundem în cel mult o lună. Dacă nu ești mulțumit, te poți plânge la Autoritatea Națională de Supraveghere a
              Prelucrării Datelor cu Caracter Personal:{' '}
              <a href="https://www.dataprotection.ro" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">
                www.dataprotection.ro
              </a>.
            </p>
          </Section>

          <Section title="Dacă ai sub 16 ani">
            <p>
              La prima intrare te întrebăm dacă ai împlinit 16 ani. Dacă nu, cerem acordul unui părinte sau al tutorelui legal:
              pe email, în contul lui sau pe hârtie, la profesor. Aplicația nu poate verifica singură cine a răspuns, așa că profesorul confirmă, și când spui
              că ai 16 ani. Până atunci contul e oprit. Când împlinești 16 ani, acordul
              lui rămâne valabil, iar tu îl poți retrage oricând din „Contul meu”.
            </p>
          </Section>

          <Section title="Ce ține minte browserul tău">
            <p>
              Folosim doar cookie-uri de care aplicația are nevoie: ca să rămâi conectat și ca nimeni să nu poată trimite
              formulare în locul tău. Browserul mai ține minte setări (tema, mărimea textului), ciorne și răspunsurile care
              așteaptă internetul. Nu avem cookie-uri de reclame sau de statistici.
            </p>
          </Section>

          <Section title="Dacă se schimbă ceva">
            <p>Punem aici textul nou și, dacă schimbarea e importantă, te anunțăm în aplicație înainte.</p>
          </Section>

          <Link to="/" className={buttonVariants({ variant: 'outline' })}>Mergi în aplicație</Link>
        </CardContent>
      </Card>
    </main>
  )
}
