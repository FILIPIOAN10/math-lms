# Pornire și date de test

Stack-ul local (§A) și conturile + setul de date de test (§B).

## A. Pornește stack-ul

Ai nevoie de Docker Desktop pornit (Postgres + Redis + Testcontainers).

```bash
# 1. Infra (Postgres pe 5433, Redis pe 6379)
docker compose -f math-lms/docker-compose.yml up -d

# 2. Backend (Spring Boot pe 8080) — citește math-lms/backend/.env
cd math-lms/backend && ./mvnw spring-boot:run

# 3. Frontend (Vite pe 5173, proxy /api -> 8080)
cd math-lms/frontend && npm run dev
```

- Frontend: http://localhost:5173
- Health backend: http://localhost:8080/actuator/health

**Emailurile în Mailpit (inbox fals, fără Gmail).** Pentru „Am uitat parola”, înregistrarea, invitațiile, exportul etc. pe local,
pornește Mailpit și backend-ul cu SMTP-ul spre el (PowerShell, din `math-lms/`):

```powershell
docker compose --profile e2e up -d mailpit
cd backend
$env:SMTP_HOST='localhost'; $env:SMTP_PORT='1025'; $env:SMTP_USER='e2e@mathlms.test'; $env:SMTP_PASS='e2e'; .\mvnw.cmd spring-boot:run
```

- Inboxul: http://localhost:8025. Orice email trimis de aplicație apare acolo, la orice adresă (și `@mathlms.local`, și
  adrese inventate ca `elev1@mathlms.test`); deschizi mesajul și apeși linkul.
- Variabilele bat `backend/.env` doar în fereastra aceea. Pentru Gmail, pornește backend-ul dintr-o fereastră nouă, fără ele.
- Un cont nou se face doar cu link de invitație: Clase → **Invită elevi** (elevul intră direct în clasă) sau, la admin,
  Elevi și părinți → **Link general (cu aprobare)**. Deschide linkul în Incognito, înregistrează-te, confirmă din Mailpit.
- „Am uitat parola” pe un cont seed îi schimbă parola; ca s-o refaci `Admin123!` (testele E2E au nevoie de ea):
  ```powershell
  docker exec -i mathlms-postgres psql -U mathlms -d mathlms -c "UPDATE users SET password = '`$2b`$10`$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy' WHERE email LIKE '%@mathlms.local';"
  ```

**De pe telefon** (ex. linkul de confirmare din email deschis pe telefon): linkurile din emailuri folosesc `FRONTEND_BASE_URL`, implicit
`http://localhost:5173`, iar „localhost” pe telefon e telefonul, nu calculatorul — de aici eroarea Safari „couldn't connect to the server”.
Ca să meargă în rețeaua de acasă (telefonul și PC-ul pe același Wi-Fi):
1. află adresa PC-ului: `ipconfig` → „IPv4 Address” al adaptorului Wi-Fi/Ethernet (ex. `192.168.1.133`)
2. în `backend/.env`: `FRONTEND_BASE_URL=http://192.168.1.133:5173`, apoi repornește backend-ul
3. pornește frontend-ul cu `npm run dev:lan` (în loc de `npm run dev`) — Vite ascultă și pe adresa de rețea; la primul start Windows
   întreabă de firewall pentru Node.js → permite pe „Private networks”
4. pe telefon deschide `http://192.168.1.133:5173` (sau linkul din email, care acum duce acolo)
Emailurile trimise ÎNAINTE de schimbare au încă `localhost` — cere un link nou. Loginul cu Google nu merge pe adresa de rețea (Google
acceptă doar adresele înregistrate); email + parolă merge. Când termini, revino la `localhost` dacă nu mai ai nevoie.

## B. Conturi de test

Un set de conturi de dev (parola tuturor = `Admin123!`). Seed într-o singură comandă
(hash-ul BCrypt e pentru `Admin123!`; `ON CONFLICT` îl face idempotent):

```bash
docker exec -i mathlms-postgres psql -U mathlms -d mathlms <<'SQL'
INSERT INTO users (email, full_name, role, password, email_verified, status, requested_role) VALUES
 ('admin@mathlms.local',        'Prof Admin',    'ADMIN',   '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL),
 ('parinte@mathlms.local',      'Maria Parinte', 'PARENT',  '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL),
 ('student.activ@mathlms.local','Ana Student',   'STUDENT', '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL),
 ('student.nou@mathlms.local',  'Radu Nou',       NULL,     '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'PENDING_APPROVAL', 'STUDENT')
ON CONFLICT (email) DO NOTHING;
-- acordul pentru conturile de elev (altfel, după conectare, elevul vede doar pagina /acord)
UPDATE users SET consent_state = 'GIVEN', ai_consent = true WHERE email LIKE 'student.%@mathlms.local';
SQL
```

| Email | Rol | Stare |
|---|---|---|
| `admin@mathlms.local` | ADMIN | ACTIVE |
| `parinte@mathlms.local` | PARENT | ACTIVE |
| `student.activ@mathlms.local` | STUDENT | ACTIVE |
| `student.nou@mathlms.local` | (cerut STUDENT) | PENDING_APPROVAL |

Reset un cont la starea pending (ca să repeți fluxul de aprobare):

```bash
docker exec -i mathlms-postgres psql -U mathlms -d mathlms -c \
 "UPDATE users SET status='PENDING_APPROVAL', role=NULL, parent_id=NULL WHERE email='student.nou@mathlms.local';"
```

Șterge datele de test:

```bash
docker exec -i mathlms-postgres psql -U mathlms -d mathlms -c \
 "DELETE FROM users WHERE email LIKE '%mathlms.local';"
```

### B2. Set de date de test (≈10 minute, pornind de la zero)

Pornește de la o bază curată (șterge TOT conținutul și quiz-urile, păstrează cele 4 conturi ACTIVE, parola `Admin123!`):

```bash
# PowerShell, din math-lms/
Get-Content -Raw deploy\dev-reset.sql | docker exec -i mathlms-postgres psql -U mathlms -d mathlms
```

Apoi, logat ca **admin**, construiește datele de mai jos (fiecare pas exersează și un feature):

| # | Unde | Ce creezi |
|---|---|---|
| D1 | Conținut → **Adaugă clasă** | **Clasa a 8-a** și **Clasa a 9-a** (a 9-a rămâne fără elevi, intenționat) |
| D2 | Clasa a 8-a → **Elevi** | înscrie **Ana** și **Radu** (înscriere în masă) |
| D3 | Clasa a 8-a → **Adaugă carte** | **Algebra 8** → capitolul **Fracții** → 2 exerciții cu LaTeX (`$\frac{3}{4}+\frac{1}{8}$`) |
| D4 | **Elevi** | leagă **Maria Parinte → Ana** |
| D5 | **Teste → Adaugă test** | **Fracții — exersare**: toți elevii; la **Setări**: fără limită, **„Permite exersarea” bifat**, **Capitol: Fracții** (pentru harta pe capitole) |
| D6 | în editorul lui → **Importă din text** | lipește blocul **A** |
| D7 | **Adaugă test** | **Simulare EN**: Clasa a 8-a, **10 minute**, fără practică, **Capitol: Fracții** → importă blocul **B**; apoi la subiectul 3 alege **Capitol** = un al doilea capitol (ex. adaugă „Procente” în Algebra 8) |
| D8 | **Adaugă test** | **Ciornă goală** — fără întrebări |
| D9 | | publică **Fracții — exersare** și **Simulare EN** |
| D10 | Simulare EN → **Dă ca temă** | Clasa a 8-a, termen **mâine** |
| D11 | Fracții — exersare → **Dă ca temă** | Clasa a 8-a, termen **peste 2 ore** |

Ține la îndemână 1–2 poze (JPG) cu o rezolvare scrisă de mână.

Blocul **A**:
```
1. Cât face $\frac{1}{2}+\frac{1}{4}$? (2p)
a) $\frac{2}{6}$
*b) $\frac{3}{4}$
c) $\frac{1}{8}$
R: Aduci la numitorul 4: $\frac{2}{4}+\frac{1}{4}=\frac{3}{4}$
I: Care e numitorul comun?
I: $\frac{1}{2}=\frac{2}{4}$

2. Simplifică $\frac{6}{8}$. (1p)
*a) $\frac{3}{4}$
b) $\frac{2}{3}$
```

Blocul **B**:
```
1. Media aritmetică a numerelor 4, 8 și 12 este: (2p)
a) 6
*b) 8
c) 12

2. Perimetrul unui pătrat cu latura de 5 cm este: (3p)
a) 10 cm
*b) 20 cm

3. Un produs costă 200 lei. După o reducere de 15%, cât costă? (5p)
R: $200 - 30 = 170$ lei (5p)
```

Formatul importului: `*` marchează varianta corectă, `(Np)` dă punctajul, `R:` = rezolvare/barem, `I:` = indiciu (max 5),
`N:` = răspunsul unei întrebări numerice, un subiect fără variante = subiect deschis (cu poză).

**Format Evaluare Națională (secțiuni, V24):** un rând `SUBIECTUL I` / `SUBIECTUL al II-lea` începe o secțiune, rândurile de sub el (până
la primul subiect) sunt instrucțiunea, iar punctajul poate sta în față: `5p 1. Rezultatul calculului … este:`. Fiecare subiect rămâne separat
(punctaj, corectare automată, statistici), dar editorul, testul elevului, rezultatul, corectura și statisticile le arată grupate sub titlu,
numerotate de la 1 în fiecare secțiune; în bara de jos a testului: `I.1 … I.6, II.1 …`. Secțiunea se poate scrie și de mână, în dialogul
subiectului (**Secțiune (opțional)**); un subiect nou pornește cu secțiunea celui dinainte. Exemplu de lipit:
```
SUBIECTUL I
Încercuiește litera corespunzătoare răspunsului corect. (30 de puncte)
5p 1. Rezultatul calculului $6 - 6 : 2$ este egal cu:
a) 0
*b) 3
c) 6
d) 9
5p 2. Cel mai mic număr natural de două cifre este:
*a) 10
b) 11
SUBIECTUL al III-lea
Scrie rezolvările complete. (30 de puncte)
10p 1. Rezolvă ecuația $2x + 3 = 11$.
R: $x = 4$
```
