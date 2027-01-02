# Pragul „nu e în manual” cu embeddings Gemini — 2027-01-02

Lanțul real, treapta 1, cu pragul de distanță deschis. Model: gemini-3.8-flash; embeddings: gemini-embedding-001.
Corpus: 1795 de pasaje (colecția EN și manualele 5–8). 40 de întrebări acoperite și 16 din afara materiei
(`golden-en.jsonl`), plus distanța a 160 de enunțuri reale din bancă. Rândurile brute: `gemini-baseline.jsonl`.

Setul vechi (`golden.jsonl`) nu mai era bun: întreabă de capitole care nu mai există (AIS5P5…), iar cinci dintre cele șase
întrebări „din afara manualului” (aria cercului, Pitagora, media aritmetică…) sunt acum în manual.

## Ce a ieșit
- primul pasaj găsit e din capitolul potrivit: **40 din 40**
- întrebări acoperite, cu indiciu primit: **40 din 40**
- întrebări din afara materiei, refuzate: **16 din 16**, toate de model (`not_covered`)

## Distanța celui mai apropiat pasaj
- acoperite, căutate după sens (32): 0.209 – 0.336 (mediana 0.239)
- din afara materiei (16): 0.288 – 0.451 (mediana 0.368)
- enunțuri din bancă (160): 0.198 – 0.409; fără manuale, până la 0.439

| prag | refuzate corect, fără apel la model | acoperite refuzate greșit | enunțuri din bancă refuzate greșit | la fel, fără manuale |
|---|---|---|---|---|
| 0.30 | 15 din 16 | 1 din 32 | 27 din 160 | 51 din 160 |
| 0.34 | 13 din 16 | 0 din 32 | 6 din 160 | 8 din 160 |
| 0.38 | 7 din 16 | 0 din 32 | 1 din 160 | 3 din 160 |
| 0.42 | 2 din 16 | 0 din 32 | 0 din 160 | 1 din 160 |
| 0.45 | 1 din 16 | 0 din 32 | 0 din 160 | 0 din 160 |
| 0.48 | 0 din 16 | 0 din 32 | 0 din 160 | 0 din 160 |

## Concluzia
Distanța nu mai separă cele două grupuri: teorema cosinusului (din afara materiei) e mai aproape decât multe exerciții din
bancă. Pragul rămâne **0,48**: nu refuză nimic greșit, iar refuzul îl face modelul. Un prag mai mic ar economisi un apel
ieftin la întrebările fără legătură cu matematica și ar începe să refuze exerciții bune.

Întrebările sunt scrise de Claude, nu de elevi: cifrele sunt orientative.
