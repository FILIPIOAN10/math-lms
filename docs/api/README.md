# Descrierea API-ului

[`openapi.json`](openapi.json) descrie, în formatul standard OpenAPI 3.1, tot ce știe serverul să facă: fiecare adresă,
ce primește, ce răspunde și cine o poate chema. E utilă pentru o aplicație de telefon, pentru o legătură cu alt program
sau pentru cineva nou în proiect.

Fișierul e **generat**, nu se scrie de mână. `ApiContractTest` îl compară cu serverul la fiecare push și pică dacă a rămas
în urmă. **Serverul nu îl publică nicăieri**: nu există o pagină de tip Swagger în aplicație.

## Cum îl citești

Deschide fișierul într-un program care știe OpenAPI (Swagger Editor, Postman, extensia OpenAPI din VS Code sau IntelliJ).
Din el se poate genera și cod pentru un client, de exemplu cu OpenAPI Generator.

- `tags`: partea aplicației (quiz, assignment, messaging …).
- `x-callers`: cine poate chema adresa, din `backend/src/test/resources/endpoint-permissions.txt`. `ANYONE` = și fără cont;
  `WAITING` = cont neaprobat încă; `NO_CONSENT` = elev fără acordul necesar.
- `2XX`: a reușit; codul exact (200, 201, 202, 204) se alege la rulare.
- `default`: un refuz. Corpul e o propoziție pentru ecran, ca text, sau lipsește.

## Cum se conectează un program

1. `POST /api/auth/login` cu emailul și parola. Serverul pune sesiunea în cookie-uri (`MATHLMS_TOKEN`, `MATHLMS_REFRESH`),
   nu în răspuns. Programul trebuie să le țină și să le trimită înapoi.
2. Răspuns 202: contul are conectare în doi pași. Urmează `POST /api/auth/2fa/verify` cu codul.
3. La orice cerere care schimbă ceva și cere `csrf`, valoarea cookie-ului `XSRF-TOKEN` se trimite și în antetul
   `X-XSRF-TOKEN`.
4. La 401, `POST /api/auth/refresh` reînnoiește sesiunea; dacă și acesta răspunde 401, utilizatorul se conectează din nou.

## Ce nu spune descrierea

- **Ale cui date**: un profesor vede doar clasele lui, un părinte doar copilul lui. Un id străin primește 403 sau 404.
- Ce câmpuri din răspuns pot fi `null` și ce refuzuri are fiecare adresă.
- Limitele de lungime ale câmpurilor și limitele de cereri (429).

API-ul e făcut pentru interfața aplicației: se poate schimba odată cu ea, fără versiuni vechi păstrate. Pentru o legătură
permanentă cu alt sistem (de exemplu catalogul școlii) mai trebuie chei de acces separate de conturile oamenilor și
adrese care nu se schimbă. Acestea nu există încă.

## Cum îl rescrii

După ce schimbi o adresă sau un DTO, o singură comandă rescrie și `api-contract.json` al interfeței:

```bash
cd backend && ./mvnw test -Dtest=ApiContractTest -Dcontract.update=true
```
