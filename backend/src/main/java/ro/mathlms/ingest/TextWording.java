package ro.mathlms.ingest;

/** {@link GeminiClient}'s failures speak of pages and photos; these are their words when only text was sent. */
final class TextWording {

    static final String BUSY = "Google e ocupat momentan. Încearcă din nou peste câteva minute.";
    static final String TOO_SLOW = "Google a răspuns prea greu. Încearcă din nou.";
    static final String REFUSED = "AI-ul a refuzat să răspundă la această întrebare.";
    static final String FAILED = "AI-ul nu a putut răspunde. Încearcă din nou.";

    private TextWording() {
    }

    static String of(ExtractionException e) {
        return switch (e.getMessage()) {
            case GeminiClient.RATE_LIMITED -> BUSY;
            case PageReading.TOO_SLOW -> TOO_SLOW;
            case PageReading.REFUSED -> REFUSED;
            case GeminiClient.REJECTED, PageReading.TOO_LONG, PageReading.UNREADABLE_ANSWER -> FAILED;
            default -> e.getMessage();
        };
    }

    /** The model did answer, but the answer came back cut or empty: asking again may well work. */
    static boolean isBrokenAnswer(ExtractionException e) {
        return PageReading.TOO_LONG.equals(e.getMessage()) || PageReading.UNREADABLE_ANSWER.equals(e.getMessage());
    }
}
