package ro.mathlms.ingest;

import ro.mathlms.quiz.EnChapterDetector;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * EN chapter proposals with no AI call: the keyword rules of {@link EnChapterDetector}, plus a confidence test. A
 * statement is matched with confidence only when every chapter whose words appear in it is implied by the first, most
 * specific one: a cube's volume mentions a square and a triangle (G8 implies G5 and G3), so it is still G8; "an
 * equation of the second degree" also says "equation" (A14 implies A7). A statement whose words point at two
 * unrelated chapters (a percentage in a geometry problem) is not confident, and goes to the AI in hybrid mode.
 */
final class LocalChapterMatcher {

    private LocalChapterMatcher() {
    }

    /** {@code code} null = no confident match; {@code ambiguous} = words matched, but more than one reading. */
    record Result(String code, String reason, boolean ambiguous) {

        static final Result NONE = new Result(null, null, false);
        static final Result AMBIGUOUS = new Result(null, null, true);

        boolean confident() {
            return code != null;
        }
    }

    private static final Set<String> GEOMETRY_ALSO = Set.of("A1", "A2", "A6", "A7", "A12");

    /** What a specific chapter's statements usually mention on the way, without being about it. */
    private static final Map<String, Set<String>> IMPLIES = new HashMap<>();

    static {
        geometry("G10", "G9", "G8", "G7", "G6", "G5", "G4", "G3", "G2", "G1");
        geometry("G9", "G8", "G7", "G6", "G5", "G4", "G3", "G2", "G1");
        geometry("G8", "G7", "G6", "G5", "G4", "G3", "G2", "G1");
        geometry("G7", "G6", "G5", "G4", "G3", "G2", "G1");
        geometry("G6", "G5", "G4", "G3", "G2", "G1");
        geometry("G5", "G4", "G3", "G2", "G1");
        geometry("G4", "G5", "G3", "G2", "G1");
        geometry("G3", "G2", "G1");
        geometry("G2", "G1");
        geometry("G1");
        IMPLIES.put("A15", Set.of("A8", "A3", "A12", "A6", "A1", "A5"));
        IMPLIES.put("A14", Set.of("A7", "A1", "A6", "A12", "A4"));
        IMPLIES.put("A13", Set.of("A9", "A7", "A12", "A1", "A2", "A3"));
        IMPLIES.put("A11", Set.of("A7", "A6", "A1", "A12", "A4", "A5", "G1", "G2", "G3", "G4"));
        IMPLIES.put("A10", Set.of("A6", "A1", "A12", "A7", "A5", "A4"));
        IMPLIES.put("A9", Set.of("A7", "A3", "A12", "A1", "A2"));
        IMPLIES.put("A8", Set.of("A3", "A12", "A6", "A1"));
        IMPLIES.put("A12", Set.of("A1"));
        IMPLIES.put("A3", Set.of("A12", "A1"));
        IMPLIES.put("A5", Set.of("A1", "A7", "A4", "A12"));
        IMPLIES.put("A6", Set.of("A1", "A12", "A4"));
        IMPLIES.put("A7", Set.of("A1", "A12", "A4"));
        IMPLIES.put("A2", Set.of("A12", "A1"));
        IMPLIES.put("A4", Set.of("A1"));
        IMPLIES.put("A1", Set.of());
    }

    private static void geometry(String code, String... implied) {
        Set<String> all = new java.util.HashSet<>(GEOMETRY_ALSO);
        all.addAll(List.of(implied));
        IMPLIES.put(code, Set.copyOf(all));
    }

    /** The confident chapter of {@code text} among {@code known} codes, if there is one. */
    static Result match(String text, Set<String> known) {
        List<EnChapterDetector.Match> all = EnChapterDetector.matchAll(text).stream()
                .filter(m -> known.contains(m.code())).toList();
        if (all.isEmpty()) {
            return Result.NONE;
        }
        EnChapterDetector.Match first = all.getFirst();
        Set<String> implied = IMPLIES.getOrDefault(first.code(), Set.of());
        boolean confident = all.stream().skip(1).allMatch(m -> implied.contains(m.code()));
        return confident
                ? new Result(first.code(), "Recunoscut fără AI după „" + first.words() + "”.", false)
                : Result.AMBIGUOUS;
    }
}
