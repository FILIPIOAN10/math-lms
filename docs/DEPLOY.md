# Deploy în producție

Tot stack-ul pornește dintr-un singur fișier: `docker-compose.prod.yml`. Acest ghid acoperă pregătirea
serverului, prima pornire, release-urile automate, rollback-ul, backup-ul și monitorizarea.

```
Internet ─ HTTPS ─► [proxy TLS: Caddy / Traefik / load balancer cloud]
                          │  X-Forwarded-Proto, X-Forwarded-For
                          ▼
                   nginx neprivilegiat (frontend)  :8080 în container ← singurul port publicat
                    ├─ /            → SPA (fișiere statice)
                    ├─ /api, /oauth2, /login/oauth2 → backend:8080
                    └─ /actuator    → 404 (nu se expune niciodată)
                          │ rețea privată compose
        backend (Spring Boot) ── postgres (date) ── redis (sesiuni, cache, limitări)
              │ volum `uploads` = pozele elevilor
        [profil monitoring] prometheus · alertmanager · grafana  (doar 127.0.0.1)
```

## 1. Pregătirea serverului (o singură dată)

1. Un server Linux cu **Docker + Docker Compose v2**. Minim ~2 GB RAM (JVM + Postgres + Redis + nginx).
2. Un director, ex. `/opt/math-lms`, cu: `docker-compose.prod.yml`, directorul `monitoring/`, directorul `deploy/`
   și fișierul `.env.prod` (vezi mai jos). Cel mai simplu: `git clone` al repo-ului acolo.
3. **`.env.prod`**: `cp .env.prod.example .env.prod` și completează TOATE valorile (secretele: `openssl rand -base64 48`).
   Fișierul e în `.gitignore` — nu se comite niciodată.
4. **HTTPS (obligatoriu)**: cookie-ul de login e `Secure` (`COOKIE_SECURE=true`), deci fără HTTPS nu merge login-ul.
   Pune în fața nginx-ului un proxy TLS care setează `X-Forwarded-Proto: https`. Exemplu cu Caddy (certificat automat):

   ```
   mathlms.exemplu.ro {
       reverse_proxy localhost:8080     # HTTP_PORT din .env.prod
   }
   ```
5. **Google OAuth**: în Google Cloud Console adaugă la *Authorized redirect URIs*:
   `https://<domeniul-tău>/login/oauth2/code/google` și pune `FRONTEND_BASE_URL=https://<domeniul-tău>`.
6. **Monitorizare** (opțional): `openssl rand -hex 32` → același șir în `.env.prod` (`METRICS_TOKEN=`) și în
   `monitoring/secrets/metrics-token` (fără newline).

## 2. Prima pornire

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.prod --profile monitoring up -d   # + monitorizare
```

Flyway creează schema la prima pornire a backend-ului. Primul profesor: emailul lui trebuie să fie în `ADMIN_EMAILS`;
se loghează cu Google și primește automat rolul ADMIN. Verifică: `curl -i http://localhost:<HTTP_PORT>/api/auth/me` → `401`
(aplicația răspunde prin nginx) și `docker compose ... ps` → toate `healthy`.

## 3. Release-uri automate (GitHub Actions)

`git tag v1.2.0 && git push origin v1.2.0` pornește `deploy.yml`:
0. **verificarea dinainte:** `ci-green` (rularea CI de pe `main` a aceluiași commit trebuie să fie verde; o așteaptă dacă încă merge)
   și toată suita E2E (`e2e.yml`, pe 3 mașini în paralel; nu mai rulează dacă a trecut deja pe același commit în ultimele 7 zile). Pică una → **nicio imagine nu se publică**, deci nici un deploy de mână nu are ce trage.
   Un test picat mai primește o încercare; dacă tot pică la întâmplare: Actions → rularea → „Re-run failed jobs”. Urgență, fără verificare: Actions → „Build & Push
   Docker Images” → Run workflow, cu tag-ul ales la „Use workflow from”. Pune întâi commit-ul pe `main`, apoi tag-ul;
1. **build-push.yml**: construiește imaginile `ghcr.io/<owner>/math-lms-backend` și `-frontend` (taguri `1.2.0`, `1.2`, `latest`, sha),
   le scanează cu Trivy (CRITICAL/HIGH cu fix disponibil blochează) și le publică în GHCR;
2. **deploy** (mediul `production`): prin SSH, în `DEPLOY_PATH`: salvează `.env.prod` ca `.env.prod.previous`, pune noile imagini
   în `.env.prod`, `pull` + `up -d --no-build`, apoi **așteaptă să răspundă `/api/auth/me` prin nginx** (max ~3 min).
   Dacă nu devine sănătos → **rollback automat** la imaginile anterioare și workflow-ul eșuează.

Secrete GitHub (Settings → Secrets → Actions, mediul `production`): `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`
(opțional `DEPLOY_PATH`, implicit `/opt/math-lms`). Fără niciunul, imaginile se publică dar nu se face deploy (avertisment). Dacă
lipsește doar o parte, jobul „Deploy” pică și spune care: altfel o rulare verde ar părea un deploy făcut. Două tag-uri puse unul
după altul se instalează pe rând, nu simultan.
Pe server, o singură dată: `docker login ghcr.io` cu un token `read:packages` (dacă pachetele sunt private).

**Scanare săptămânală a imaginilor instalate:** workflow-ul `Weekly production image scan` scanează backend și frontend
în fiecare luni. Versiunea o ia singură: ultimul tag `v*` pentru care `deploy.yml` a trecut. Dacă pe server rulează alta (pusă de
mână), pornește scanarea din Actions → „Weekly production image scan” → Run workflow, cu versiunea scrisă acolo (de exemplu
`0.30.11`). Variabila `PRODUCTION_IMAGE_VERSION` nu mai e folosită.

**Dependabot:** verifică săptămânal versiunile pentru GitHub Actions, Maven, npm, uv și imaginile de bază din cele două
Dockerfile-uri. PR-urile generate se verifică și se îmbină doar după CI.

**Containere de aplicație:** backend și frontend folosesc filesystem root read-only, fără Linux capabilities și cu
`no-new-privileges`; `/tmp` este temporar, iar volumul persistent `uploads` rămâne scriibil pentru pozele aplicației.

**Rollback manual**: pe server `cp .env.prod.previous .env.prod && docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --no-build`.
Rollback-ul nu anulează migrările Flyway deja aplicate — migrările se scriu compatibil cu versiunea anterioară (adaugă coloane nullable,
nu redenumi/șterge în același release).

**Spring Boot 4 (după v0.3.0)**: backend-ul rulează pe Spring Boot 4.1.3 / Spring Framework 7.0.11 / Jackson 3. Nicio variabilă din
`.env.prod` nu s-a schimbat. Singura cheie nouă e în `application.yml`, nu în env: `spring.jackson.use-jackson2-defaults: true`,
care păstrează JSON-ul API-ului identic cu cel de dinainte. Nu există migrări noi, iar formatul din Redis e același (sesiunile sunt
string-uri, cache-ul are același JSON), deci un rollback la imaginea v0.3.0 rămâne sigur.

## 4. Backup și restaurare (Pasul 6.7; criptat și în afara serverului din 2026-10-25)

Ce nu se poate reconstrui: **baza de date** (conturi, note) și **pozele elevilor** (volumul `uploads`; sunt date ale unor minori).
De aceea backup-ul **nu se scrie niciodată necriptat** și **nu stă doar pe server**: `deploy/backup.sh` refuză să ruleze fără
`BACKUP_AGE_RECIPIENT` și `BACKUP_S3_BUCKET`.

**O singură dată:**
1. Pe calculatorul tău (nu pe server): `age-keygen -o math-lms-backup.txt`. Fișierul e **cheia privată** — o pui în managerul de parole
   și în secretul GitHub `BACKUP_AGE_IDENTITY`; nu ajunge niciodată pe server. Linia `# public key: age1…` merge în `.env.prod` ca
   `BACKUP_AGE_RECIPIENT`. Fără cheia privată backup-urile nu se mai pot citi — păstreaz-o în două locuri.
2. AWS → S3 → bucket nou `math-lms-backups-<ceva unic>` (separat de cel cu fișiere): Block all public access, Versioning pornit,
   Management → Lifecycle rule: șterge versiunile curente după **90 de zile** și pe cele vechi după 30. În `.env.prod`:
   `BACKUP_S3_BUCKET=math-lms-backups-…`. Rolul EC2 (§9) primește în plus `s3:PutObject`/`s3:GetObject` pe `…/backups/*`.
3. `sudo ./deploy/server-setup.sh` instalează `age` și `awscli` și cron-ul zilnic.

**Fără AWS (Contabo, Hetzner, alt VPS): Cloudflare R2** — compatibil S3, gratuit până la 10 GB, fără taxă de descărcare, și la altă firmă
decât serverul (dacă pică furnizorul serverului, backup-urile rămân). Aceleași scripturi, cu patru valori în plus:
1. Cloudflare → R2 → Create bucket `math-lms-backups`, **Location: jurisdicția EU** (date ale unor minori: rămân în UE; adresa primește `.eu.`).
2. Bucket → Settings → Object lifecycle rules: șterge obiectele cu prefixul `backups/` după **30 de zile** (o pereche zilnică are ~125 MB,
   deci ~4 GB; rămâi sub 10 GB cât timp o pereche are sub ~300 MB).
3. R2 → Manage API tokens → două tokenuri, ambele **doar pe bucket-ul ăsta**: „Object Read & Write” pentru server și „Object Read only”
   pentru PC + GitHub. Fiecare îți arată o singură dată Access Key ID + Secret Access Key.
4. În `.env.prod` pe server (cheia de scriere):
   ```
   BACKUP_S3_BUCKET=math-lms-backups
   BACKUP_S3_ENDPOINT=https://<account-id>.eu.r2.cloudflarestorage.com
   BACKUP_S3_REGION=auto
   BACKUP_S3_ACCESS_KEY_ID=…
   BACKUP_S3_SECRET_ACCESS_KEY=…
   ```
   Cu endpoint, `--sse AES256` nu se mai trimite (`BACKUP_S3_SSE=none` implicit): fișierele sunt deja criptate cu age.
5. Verifică: `./deploy/backup.sh /var/backups/math-lms` → ultima linie `copied to s3://math-lms-backups/backups/ at https://…`.
6. Pe PC, cu cheia de citire: `aws configure --profile r2` (regiunea `auto`), apoi
   `powershell -ExecutionPolicy Bypass -File deploy\pull-backups.ps1 -Bucket math-lms-backups -Endpoint https://<account-id>.eu.r2.cloudflarestorage.com -Region auto -AwsProfile r2`.
7. Testul lunar din GitHub: secretele `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` (cheia de citire) și
   `BACKUP_S3_BUCKET`; cu `BACKUP_S3_ENDPOINT` setat, rolul AWS nu mai e folosit.

```bash
./deploy/backup.sh /var/backups/math-lms   # dump + poze: verificate pe drum, criptate înainte de disc, urcate în S3, 7 zile local
```
Cron zilnic: `15 3 * * *  cd /opt/math-lms && ./deploy/backup.sh /var/backups/math-lms >> /var/log/math-lms-backup.log 2>&1`.
Serverul nu poate decripta ce scrie (n-are cheia privată), deci un server sau un bucket furat nu dezvăluie nimic. Backup-urile vechi,
necriptate (`.dump`, `.tar.gz`) nu se șterg automat: logul te avertizează zilnic până le ștergi tu.

**Testul de restaurare, lunar și automat** (`.github/workflows/restore-test.yml`, pe 1 ale lunii; și manual din Actions → Run workflow):
ia cel mai nou backup din S3, îl decriptează, îl restaurează într-un Postgres de unică folosință și verifică: conturi > 0, schema la zi,
arhiva de poze lizibilă, backup-ul mai nou de 2 zile. Nu atinge serverul. Secrete GitHub: `BACKUP_AGE_IDENTITY` (conținutul cheii
private), `BACKUP_S3_BUCKET`, `AWS_RESTORE_TEST_ROLE_ARN` (un rol IAM cu `s3:GetObject`/`s3:ListBucket` doar pe bucket-ul de backup,
asumabil prin OIDC de repo-ul ăsta). Manual, de pe calculatorul tău:
`AGE_IDENTITY=math-lms-backup.txt BACKUP_S3_BUCKET=… ./deploy/restore-test.sh`.

**Restaurarea pe server** (înlocuiește baza și pozele curente, cere confirmare, oprește aplicația cât durează): copiezi cheia privată
pe server doar pentru restaurare și o ștergi după. Verifică întâi ambele fișiere (cheie greșită sau fișier stricat = nu schimbă nimic).
Un backup făcut de o versiune mai veche e în regulă: aplicația îi aduce schema la zi la pornire. Invers nu merge.
```bash
AGE_IDENTITY=~/math-lms-backup.txt ./deploy/restore.sh backups/db-AAAALLZZ-HHMMSS.dump.age backups/uploads-AAAALLZZ-HHMMSS.tar.gz.age
```

### Autentificarea în doi pași (F8)
`TWO_FACTOR_REQUIRED_FOR_ADMIN` și `TWO_FACTOR_REQUIRED_FOR_TEACHER` sunt `true` implicit: la primul login după release, fiecare
administrator și profesor își activează aplicația de autentificare din „Contul meu” (paginile de staff se deschid după aceea) și
își păstrează cele 10 coduri de recuperare. Rolurile pentru care MFA este obligatoriu nu îl pot dezactiva.
Un director o poate activa și opri singur, tot din „Contul meu”. Secretele sunt criptate
cu `TOTP_ENC_KEY`, o cheie separată de `JWT_SECRET` (faza 2). Rotirea ei nu cere re-înrolare: pașii, inventarul tuturor
secretelor și mutarea lor în AWS SSM sunt în [SECRETS.md](SECRETS.md). Admin blocat
(telefon pierdut, fără coduri): pe server, `UPDATE users SET totp_secret = NULL, totp_last_step = NULL, totp_enabled_at = NULL WHERE email = '…';`
apoi își activează din nou.

## 5. Monitorizare

Profilul `monitoring` pornește Prometheus (`127.0.0.1:9090`), Alertmanager (`127.0.0.1:9093`) și Grafana (`127.0.0.1:3000`) — accesibile
doar prin tunel SSH: `ssh -L 3000:localhost:3000 server`. Detalii și lista alertelor: `monitoring/README.md`.

**Alertele pe email:** `ALERT_EMAIL_TO=adresa ta` în `.env.prod`; pleacă prin același cont `SMTP_*` ca emailurile aplicației. Gol = nu le
primește nimeni. După o schimbare: `$COMPOSE --profile monitoring up -d alertmanager`. Probă:
```bash
docker exec mathlms-prod-alertmanager-1 amtool --alertmanager.url=http://localhost:9093 alert add alertname=TestAlerta severity=warning --annotation=summary=proba
```
**„PageBrokeInBrowser” / „BrowserErrors”:** unei persoane i s-a stricat pagina. Ce și unde (pagina, rolul, eroarea, fără nume):
```bash
docker logs mathlms-prod-backend-1 2>&1 | grep "Browser error" | tail -20
```
Alertele rulează pe același server: dacă pică serverul cu totul, nu trimite nimeni nimic. Pentru asta folosește o verificare din afară.

## 6. Lista de verificare la producție (Pasul 6.8)

- [ ] `COOKIE_SECURE=true` și site-ul servit **doar** prin HTTPS
- [ ] `JWT_SECRET` **nou** (nu cel din dezvoltare), minim 32 de caractere
- [ ] Redirect URI-ul Google de producție în Google Console; `FRONTEND_BASE_URL` = URL-ul public (linkurile din emailuri)
- [ ] `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `GRAFANA_PASSWORD` (și `TUTOR_DB_PASSWORD`, dacă o folosești) puternice și diferite
- [ ] `SECURITY_LOG_LEVEL=INFO` (implicit); `RATE_LIMIT_ENABLED=true`
- [ ] SMTP real (`SMTP_*`) înainte de `NOTIFY_RESULT_READY=true` și `NOTIFY_ASSIGNMENT_REMINDER=true`
- [ ] Expeditorul emailurilor: `MAIL_FROM_NAME` (implicit „Math LMS”) și, cu un email relay (Brevo / Amazon SES), `MAIL_FROM` = adresa no-reply verificată la relay + `SMTP_*` ale relay-ului; fără `MAIL_FROM` emailurile arată adresa din `SMTP_USER`
- [ ] `ALERT_EMAIL_TO` completat și o alertă de probă primită (§5)
- [ ] Backup-ul rulează zilnic **și** a fost testată o restaurare
- [ ] `/actuator/prometheus` NU e accesibil din exterior (`curl https://<domeniu>/actuator/prometheus` → 404)
- [ ] GitHub: branch protection pe `main` (CI verde obligatoriu), secrete de deploy puse doar pe mediul `production`

## 7. Setup rapid pe un server nou (`deploy/server-setup.sh`)

Automatizează §1, §2 și §4: instalează Docker + Compose (Debian/Ubuntu), **securizează serverul** (`deploy/server-harden.sh`: firewall
`ufw` care lasă să intre doar SSH, 80 și 443; SSH doar cu cheie, root doar cu cheie; actualizări de securitate zilnice — pe AWS făcea
asta Security Group-ul, la Contabo/Hetzner nimeni; `HARDEN=false` sare peste), creează utilizatorul de deploy și îi autorizează cheia
publică, copiază fișierele în `/opt/math-lms`, **validează `.env.prod`** (refuză dacă lipsesc Google/ADMIN_EMAILS/URL-ul public sau
`JWT_SECRET` e prea scurt), scrie tokenul Prometheus, face `docker login ghcr.io`, instalează cron-ul zilnic de backup și, opțional,
pornește totul + Caddy (HTTPS automat). E idempotent: îl poți rula din nou după ce corectezi `.env.prod`.

De pe calculatorul tău (Git Bash, din `math-lms/`):

```bash
# 1. O singură dată: cheia cu care GitHub Actions intră pe server. Partea PRIVATĂ merge în secretul DEPLOY_SSH_KEY, cea publică pe server.
ssh-keygen -t ed25519 -f deploy_key -N "" -C "github-actions-math-lms"

# 2. Trimite fișierele (fără monitoring/secrets = tokenul de DEV) și .env.prod (completat, gitignorat)
tar czf - --exclude=monitoring/secrets docker-compose.prod.yml deploy monitoring \
  | ssh USER@SERVER "rm -rf ~/mathlms-setup && mkdir ~/mathlms-setup && tar xzf - -C ~/mathlms-setup"
scp .env.prod USER@SERVER:~/mathlms-setup/.env.prod

# 3. Rulează setup-ul (tokenul GHCR = Personal access token cu doar read:packages; citește-l fără să rămână în istoric)
read -s -p "GHCR token: " GHCR_TOKEN; echo
ssh -t USER@SERVER "sudo DOMAIN=mathlms.exemplu.ro DEPLOY_USER=deploy DEPLOY_PUBKEY='$(cat deploy_key.pub)' \
  GHCR_USER=filipioan10 GHCR_TOKEN='$GHCR_TOKEN' \
  bash ~/mathlms-setup/deploy/server-setup.sh --start"
```

**Înainte de setup, pe un server care nu e AWS:** pune-ți cheia SSH pe server (la comandă, în panoul furnizorului, sau
`ssh-copy-id root@SERVER`) și verifică că intri **fără parolă**. Doar atunci `server-harden.sh` oprește login-ul cu parolă; fără cheie îl
lasă pornit și te avertizează, ca să nu rămâi pe dinafară. Portul SSH rămâne deschis înainte să pornească firewall-ul.

Înainte de pasul 3: înregistrarea DNS `A` a domeniului trebuie să arate spre server și porturile 80/443 să fie deschise (Caddy cere certificatul
singur). Cu `DOMAIN`, scriptul pune `HTTP_PORT=8080` + `HTTP_BIND=127.0.0.1` în `.env.prod`, deci portul HTTP simplu nu e accesibil din exterior.
Ce rămâne manual: Google redirect URI, secretele GitHub (`DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` = conținutul lui `deploy_key`), bucket-ul
și cheile de backup (§4), SMTP real și testarea unei restaurări.

> Verificat într-un container Ubuntu cu `docker` simulat (validare, copiere, utilizator + cheie, cron, Caddyfile, re-rulare); instalarea reală a Docker
> și emiterea certificatului nu au putut fi încercate fără un server real — la prima rulare urmărește output-ul.

## 8. Test din poze cu Gemini (Google Cloud)

Importul „test din poze” (Faza 3) poate citi paginile cu **Gemini pe Google Cloud** (Vertex AI, redenumit „Agent Platform”). Costul se
plătește din proiectul Google Cloud, deci și din creditul de probă de 300$. O cheie din AI Studio **nu** e acoperită de acel credit pentru
conturile deschise după 2 martie 2026, de aceea folosim un cont de serviciu, nu o cheie API.

**O singură dată, în Google Cloud Console** (proiectul aplicației, ex. `math-lms-507017`):
1. APIs & Services → Library → **Agent Platform API** (`aiplatform.googleapis.com`) → Enable.
2. IAM & Admin → Service accounts → Create: `math-lms-reader`, rol **Agent Platform user** (fostul „Vertex AI User”); nimic la pasul 3.
3. Contul creat → Keys → Add key → JSON. Fișierul e o parolă: nu intră niciodată în git, în chat sau în imagine.
4. Billing → Budgets & alerts: un buget (ex. 50$) cu alertă pe email.

**Pe server** (cheia stă lângă `docker-compose.prod.yml`, în `secrets/`, montat read-only în container la `/app/secrets`; utilizatorul
din containerul backend are `uid=101 gid=102` (fixat în `backend/Dockerfile`), deci fișierul îi aparține lui):

```bash
scp -i ~/.ssh/math-lms-aws.pem ~/.ssh/math-lms-vertex.json ubuntu@SERVER:~/gcp-vertex.json
ssh -i ~/.ssh/math-lms-aws.pem ubuntu@SERVER "sudo mkdir -p /opt/math-lms/secrets && sudo mv ~/gcp-vertex.json /opt/math-lms/secrets/gcp-vertex.json && sudo chown 101:102 /opt/math-lms/secrets/gcp-vertex.json && sudo chmod 400 /opt/math-lms/secrets/gcp-vertex.json"
```

În `/opt/math-lms/.env.prod` (editat pe server, `sudo nano`): `AI_IMPORT_ENABLED=true`, `AI_PROVIDER=gemini`,
`GEMINI_PROJECT=<id-ul proiectului>`; opțional `GEMINI_LOCATION` (implicit `global`) și `GEMINI_MODEL` (implicit `gemini-3.8-flash`).
`GEMINI_CREDENTIALS_FILE` are deja valoarea corectă în compose (`/app/secrets/gcp-vertex.json`).
Citirea baremului și propunerile de notare folosesc separat `GEMINI_GRADING_LOCATION=eu` (implicit `eu`), indiferent de
`GEMINI_LOCATION`; acest endpoint păstrează procesarea lucrărilor elevilor în UE și nu face fallback la `global`.
Modelul configurat pentru notare trebuie să fie disponibil pe endpointul UE. Apoi `up -d backend`.

- **Regiunea pentru importul paginilor de manual:** `GEMINI_LOCATION` rămâne setarea separată; `global` poate procesa cererea oriunde.
- **Regiunea pentru barem și notare:** `eu` este endpointul multi-regiune UE. Codul nu trimite către Gemini numele, emailul sau ID-ul
  elevului; modelul primește enunțul, baremul și fotografiile răspunsului.
- **Erorile** apar profesorului în română, pe ecranul importului (cheie lipsă / respinsă, rol lipsă, model inexistent în regiune, credit
  epuizat); detaliile tehnice sunt în logul backend-ului (`Gemini answered …`).
- **Cheia nu e în backup** (`deploy/backup.sh` salvează baza și pozele): dacă se pierde, creezi alta din Google Cloud și o ștergi pe cea veche.

## 9. Fișierele în S3 (F11) — poze elevi, imagini subiecte, capitole EN, pagini import AI, poze din mesaje

Implicit fișierele stau în volumul `uploads` de pe disc, câte un folder pentru fiecare fel: `uploads/quiz-photos`
(`QUIZ_PHOTOS_DIR`), `uploads/question-images` (`QUESTION_IMAGES_DIR`), `uploads/en-chapters` (`EN_CHAPTER_IMAGES_DIR`) și
`uploads/messages` (`MESSAGE_IMAGES_DIR`, pozele atașate la mesaje, din 0.20.1). Nu le muta în afara volumului: în rest
containerul backend e read-only, iar salvarea ar eșua doar pe server (`StorageDirsTest` verifică asta). Cu `FILE_STORAGE_PROVIDER=s3` stau într-un **bucket S3 privat**
(cheia = `uploads/<folder>/<nume>`, aceleași nume ca pe disc; baza nu se schimbă). Nimic nu e public: aplicația citește fișierul și
îl servește ea, după ce verifică cine îl cere.

**O singură dată, în AWS** (aceeași regiune ca EC2, ex. `eu-central-1`):
1. S3 → Create bucket `math-lms-files-<ceva unic>`: **Block all public access** bifat, **Bucket Versioning** pornit (un fișier șters din
   greșeală se recuperează), criptare implicită SSE-S3.
2. IAM → Roles → rolul instanței EC2 (dacă nu are: Create role → EC2) → politică inline:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::math-lms-files-NUME/uploads/*" },
       { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::math-lms-files-NUME" }
     ]
   }
   ```
   EC2 → instanța → Actions → Security → Modify IAM role → rolul de mai sus.
3. **Containerul trebuie să ajungă la credențialele instanței**: EC2 → instanța → Actions → Instance settings → Modify instance
   metadata options → *Metadata response hop limit* = **2** (cu 1, un container Docker nu le primește și S3 răspunde „Access Denied”).
   Din CLI: `aws ec2 modify-instance-metadata-options --instance-id i-… --http-put-response-hop-limit 2 --http-tokens required`.

**Pe server:**
```bash
sudo apt-get install -y awscli          # o singură dată
cd /opt/math-lms && S3_BUCKET=math-lms-files-NUME ./deploy/s3-migrate-uploads.sh
```
Scriptul copiază tot volumul în bucket și se oprește cu eroare dacă în bucket sunt mai puține obiecte decât fișiere. Apoi în `.env.prod`:
`FILE_STORAGE_PROVIDER=s3`, `S3_BUCKET=math-lms-files-NUME`, `S3_REGION=eu-central-1`, și `docker compose … up -d backend`.
**Verifică** o poză de elev și o imagine de subiect în aplicație; abia după câteva zile poți goli volumul `uploads`.
Înapoi pe disc: `FILE_STORAGE_PROVIDER=local` (fișierele noi din S3 se copiază înapoi cu `aws s3 sync s3://…/uploads ./uploads`).

## 10. Tutorul: „Sugerează indicii (AI)”

Butonul din editorul întrebării cere un indiciu, un indiciu mai mare și rezolvarea, scrise **doar** din paginile
capitolului EN, cu pagina din manual la fiecare. Profesorul adaugă ce păstrează și salvează; elevii nu declanșează niciun apel.
Se trimite la Gemini doar textul întrebării și pasajele din manual — niciun nume, niciun cont. Cost: ~0,0006 $ o întrebare.

Totul rulează în backend, cu Gemini. Nu mai există un container `tutor`; folderul `tutor/` are doar uneltele de lecții, pe care
le rulezi de pe PC.

**Pornire** (în `.env.prod`, apoi `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d`): `TUTOR_ENABLED=true`, cu
același `GEMINI_PROJECT` și aceeași cheie JSON (`./secrets/gcp-vertex.json`) ca la importul din poze.
**Oprire:** `TUTOR_ENABLED=false` (butonul dispare).

**Pe un server care avea containerul:** copiază noul `docker-compose.prod.yml`, scoate `tutor` din `COMPOSE_PROFILES` și pornește o dată cu
`up -d --remove-orphans` (workflow-ul de deploy îl pune singur): containerul vechi e șters, datele rămân. Din `.env.prod` poți șterge
`TUTOR_SERVICE_TOKEN`, `TUTOR_IMAGE`, `TUTOR_MEM_LIMIT`, `TUTOR_LLM_PROVIDER`, `TUTOR_INDEX_ENGINE`, `TUTOR_ANSWER_ENGINE` și `SOLVE_*`.

**Capitolele se construiesc de pe PC** — fără ele tabela `tutor_chunks` e goală și tutorul răspunde doar „Nu am asta în manual.”.
Comanda `build_chapter` are nevoie de baza serverului, printr-un tunel, și de pozele capitolului (încărcate din pagina capitolului EN,
„Adaugă PDF”), care stau în volumul `uploads`.

O singură dată, pe server: pune `TUTOR_DB_PASSWORD` în `.env.prod` (`openssl rand -hex 24`, alta decât `POSTGRES_PASSWORD`, doar litere și cifre)
și repornește backend-ul. El face contul `mathlms_tutor`, care citește și scrie lecțiile, vede doar enunțurile întrebărilor și nu ajunge la
conturi, lucrări, note sau mesaje (`backend/src/main/resources/db/tutor-account.sql`); în log apare „The tutor's database account
mathlms_tutor is ready”. Așa parola principală a bazei nu pleacă de pe server. După o restaurare drepturile le pune tot backend-ul.

Apoi, de pe PC, în Git Bash, din `math-lms/` (cheia Google vine din `tutor/.env`):
```bash
SERVER=root@IP
COMPOSE="cd /opt/math-lms && docker compose -f docker-compose.prod.yml --env-file .env.prod"
PGIP=$(ssh $SERVER "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' mathlms-prod-postgres-1")
ssh -f -N -L 5544:$PGIP:5432 $SERVER
mkdir -p tutor/data/server-photos
ssh $SERVER "$COMPOSE exec -T backend tar cf - -C /app/uploads en-chapters" | tar xf - -C tutor/data/server-photos
cd tutor
read -rsp "TUTOR_DB_PASSWORD: " PW; echo
export DATABASE_URL="postgresql+psycopg://mathlms_tutor:$PW@localhost:5544/mathlms"
export EN_CHAPTER_IMAGES_DIR=data/server-photos/en-chapters
uv run python -X utf8 -m tutor.build_chapter A1 --dry-run    # ce ar face, fără apeluri plătite
uv run python -X utf8 -m tutor.build_chapter A1 --max-usd 0.10
unset DATABASE_URL EN_CHAPTER_IMAGES_DIR PW; cd ..           # apoi închizi tunelul: închizi fereastra
```
`build_chapter` transcrie pozele (o singură dată pe poză), le taie în pasaje, face embeddings și scrie textul în paginile
capitolului **doar unde profesorul nu a scris deja** (`--no-publish` = nu scrie deloc text în pagini). Cu
`FILE_STORAGE_PROVIDER=s3` pozele nu sunt pe disc: le copiezi din bucket, din `uploads/en-chapters/`, în același folder.

**Unde ajung pasajele** depinde de pagina pe care sunt pozele (comanda o spune pe a doua linie, și la `--dry-run`):
- pe un capitol EN (`A1`…`A15`, `G1`…`G10`) sau pe orice altă pagină făcută de profesor: **rămân pe pagina aceea**, orice
  ar fi în poze — alt manual, caiet, pagini fără număr. „Pagina N” dintr-o citare e a N-a poză a capitolului (sau prima
  pagină setată pe capitol + N − 1), exact cum o numește pagina lecției. O comandă pe capitol; la fiecare rulare se iau
  toate pozele lui, deci după ce ștergi sau adaugi o poză rulezi din nou (pozele deja citite nu se mai plătesc).
- pe un capitol al manualului (`AI`…`AX`, `GI`…`GVII`, cu secțiunile lor): se împart după cuprinsul manualului și numărul
  tipărit al paginii (`tutor/src/tutor/page_map.py`), ca înainte. Paginile acelea trebuie să existe în „Capitole EN”.

Dacă un pasaj nu are nicio pagină în LMS, comanda scrie `ATENȚIE: N pasaje NU au fost salvate…` cu codurile lipsă (înainte
tăcea, deși poza fusese citită și plătită).

**Verificare:** în aplicație, pe o întrebare salvată din „SUBIECTUL I”, „Sugerează indicii (AI)”. Dacă nu merge, mesajul spune de ce
(proiectul sau cheia Google lipsește, Google e ocupat).

**Caseta elevului „Nu înțeleg…”** (V69) răspunde din aceleași pasaje, dar are comutatorul ei: `TUTOR_STUDENT_ENABLED=true`
(implicit `false`) și `TUTOR_STUDENT_DAILY_LIMIT` (întrebări pe elev pe zi, implicit 20). Aici **textul scris de elev**
ajunge la furnizorul modelului (Gemini prin Vertex AI), iar termenii Google nu permit asta într-o aplicație folosită de
minori (§11): las-o pe `false` cât timp ai elevi sub 18 ani. Fără lecții încărcate în `tutor_chunks`, caseta răspunde
aproape mereu „Nu am asta în manual.”.

**„Dă-mi una asemănătoare”** (V71) caută prin embedding-urile enunțurilor (întrebări + exemple rezolvate) din
`similar_index`. Cu `TUTOR_ENABLED=true`, backend-ul face în fiecare noapte (`TUTOR_SIMILAR_INDEX_CRON`, implicit
03:30) embedding doar pentru enunțurile noi sau schimbate; ajung la Google doar enunțurile scrise de profesor,
nimic de la elevi. Prima dată, ca să nu aștepți noaptea, rulezi de pe PC, cu tunelul de
mai sus, `uv run python -X utf8 -m tutor.similar_index --dry-run`, apoi fără `--dry-run`. Pragurile `SIMILAR_MIN_DISTANCE` / `SIMILAR_MAX_DISTANCE` (0,02 / 0,5) nu sunt încă măsurate pe date reale.

**„Scrie lecția cu AI”** (pe pagina capitolului, doar pentru contul de admin): `LESSON_FLOW_ENABLED=true` (implicit
`false`). Modelul scump scrie lecția din sursele capitolului, o verifică, trimite o dată înapoi afirmațiile roșii și lasă
ciorna la aprobat. Pleacă la Google doar paginile și exemplele capitolului, nimic de la elevi. **Costă mai mult decât
restul:** pe cele 25 de lecții din noiembrie, scrisul și verificarea unei lecții au luat în medie ~94.000 de tokeni de
intrare și ~36.000 de ieșire, încă o dată la fiecare corectură sau rundă de observații. `LESSON_FLOW_DAILY_CALLS` (12)
oprește cheltuiala pe zi: 2 apeluri pe lecție, încă 2 pe corectură. După o repornire, o lecție întreruptă nu pornește
singură: apeși „Continuă”. Ciornele aprobate intră în căutarea tutorelui ca până acum.

## 11. Confidențialitatea, acordul părintelui și AI-ul la minori

**Înainte de prima pornire**, în `.env.prod` (fără ele `docker compose` se oprește cu un mesaj și nu pornește nimic):
```bash
PRIVACY_OPERATOR=...      # cine răspunde de date: numele tău, al firmei sau al școlii
PRIVACY_CONTACT=...       # adresa de email pentru întrebări și cereri despre date
```
Apar pe `/confidentialitate`, în textul acordului și pe formularul de tipărit (Elevi și părinți → **Formular de tipărit**).

**Textul paginii** e în `frontend/src/pages/PrivacyPage.tsx`. Descrie ce face aplicația, dar e un text de pornire: dă-l unui
jurist sau unui responsabil cu protecția datelor înainte să intre elevi. Când îi schimbi înțelesul, schimbă și ziua lui
(`VERSION` acolo și `PrivacyProperties.NOTICE_VERSION` în backend, verificate de `PrivacyNoticeTest`): la fiecare acord se
notează ce versiune a fost citită.

**Acordul pentru conturi** (`CONSENT_REQUIRED=true`, implicit). România nu a stabilit altă vârstă, deci e cea din GDPR
(art. 8): sub 16 ani răspunde un părinte, de la 16 elevul. Până la acord elevul vede doar pagina `/acord` și nu primește
emailuri sau notificări. **Și elevii care au deja cont** sunt întrebați la prima intrare după actualizare. Ca să nu se
oprească lecția, strânge înainte acordurile pe hârtie și notează-le din Elevi și părinți → **Acordul părinților**.
Aplicația nu poate afla singură cine a răspuns, așa că profesorul confirmă înainte ca un cont să se deschidă: când elevul
spune că are 16 ani și când răspunsul vine de la o adresă scrisă de elev (Elevi și părinți → **De confirmat**). Nu mai e
nevoie de confirmare când răspunde părintele legat de elev, când adresa a scris-o profesorul sau când acordul e pe hârtie.
Linkul din **Invită părintele** trimite-l direct părintelui: cine îl folosește devine părintele legat de elev.
Elevul poate retrage oricând acordul. Dacă îl dăduse un părinte, tot un părinte (sau profesorul) îi deschide din nou contul.
Cu `CONSENT_REQUIRED=false` nu mai e întrebat nimeni (de exemplu dacă școala ține acordurile sau are alt temei legal); atunci
schimbă și textul paginii, care spune că acordul se cere.

**AI-ul la minori.** Termenii Google Cloud ([Service Specific Terms](https://cloud.google.com/terms/service-terms), secțiunea
„Generative AI Services”, punctul d, versiunea din 20 decembrie 2026) nu permit AI-ul generativ într-o aplicație folosită, sau
care probabil va fi folosită, de cineva sub 18 ani. Acordul părintelui nu schimbă asta. Pentru funcțiile care trimit munca
elevului, lasă deci:
```bash
AI_GRADING_ENABLED=false
TUTOR_STUDENT_ENABLED=false
```
Citită strict, regula se referă la toată aplicația, deci și la uneltele profesorului (`AI_IMPORT_ENABLED`, `TUTOR_ENABLED`),
deși acolo nu ajung date ale elevilor. Proiectul Google Cloud e același cu cel al conectării cu Google: dacă Google îl
suspendă, cade și conectarea. Bifa pentru AI din textul acordului apare doar când una dintre cele două funcții e pornită.
