# Testul de încărcare: o clasă întreagă deodată

`ClassLoadTest` (`@Tag("load")`) trimite prin HTTP ce trimit telefoanele a 30 de elevi, toate în aceeași clipă:

1. **Testul**: încep, răspund la 10 grile, trimit o poză, predau, văd rezultatul. Punctajul fiecăruia se compară cu ce a ales.
2. **Modul live**: intră cu codul, ascultă sesiunea, răspund la 3 întrebări; profesorul vede toate răspunsurile.
3. **Conectarea de la școală**: toți de la aceeași adresă de internet. Doar măsoară câți sunt refuzați, nu pică.

Pică dacă o cerere e refuzată, dacă un răspuns se pierde sau se încurcă, ori dacă 95% din cereri depășesc 3 secunde
(10 secunde la poze). Nu rulează în CI, nici în `./mvnw test`.

## Cum îl rulezi

Pe un stack de test, **niciodată pe serverul real**. Pornește stack-ul ca în `.github/workflows/e2e.yml` (portul 8088), dar cu
`RATE_LIMIT_ENABLED=true`, apoi încarcă în baza lui `deploy/e2e-seed.sql` și `deploy/load-seed.sql`. Din `backend/`:

```bash
./mvnw test "-Dgroups=load" "-DexcludedGroups=" "-Dtest=ClassLoadTest" "-De2e.apiUrl=http://localhost:8088"
```

Opțiuni: `-Dload.students=40` (cel mult 40), `-Dload.maxMs=3000`, `-Dload.maxPhotoMs=10000`. Lasă un minut între rulări.
Pe baza locală, datele lui le șterge `deploy/dev-cleanup-e2e.sql`.

## Ce am măsurat (28 decembrie 2026)

Pe PC, cu serverul limitat la 2,5 procesoare, baza la 1 și nginx la 0,5. Timpul în care primesc răspuns 95% din cereri:

| Ce | 30 de elevi | 40 de elevi |
|---|---|---|
| Încep testul | 0,5 s | 0,5 s |
| Un răspuns | 0,3 s | 0,3 s |
| Poza (572 KB) | 5,0 s | 4,8 s |
| Predarea | 0,5 s | 0,6 s |
| Întrebarea live ajunge la elev | 0,1 s | 0,1 s |
| Răspunsul live | 0,5 s | 0,6 s |

Imediat după pornirea serverului totul e mai lent: predarea 1,2 s, poza 6,7 s. Un server real poate da alte cifre.

## Limitele găsite

- **Conectarea cu parolă de la școală:** 5 pe minut de la o adresă. Din 30 de elevi intră 5; ceilalți văd „Prea multe cereri”,
  deci clasa ar avea nevoie de peste 5 minute. Regula `login` din `RateLimitConfig`.
- **Reînnoirea sesiunii:** 30 pe minut de la o adresă. Din 40 de elevi, 10 sunt refuzați. Regula `refresh`.
- **Pozele** sunt partea cea mai grea: serverul le prelucrează pe rând, după câte procesoare are.
