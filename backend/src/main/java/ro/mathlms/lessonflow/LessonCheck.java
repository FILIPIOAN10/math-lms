package ro.mathlms.lessonflow;

import ro.mathlms.lessonflow.LessonMaterial.Chapter;
import ro.mathlms.lessonflow.LessonMaterial.Source;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Checks a lesson claim by claim before the teacher reads it: the computations and the sources by our own code, the
 * rest from the reviewer, a second call that never wrote the lesson. Green = checked, yellow = the teacher reads it,
 * red = wrong or not in its source. What could not be checked is never green. The rules of
 * {@code tutor.verify_lesson}.
 */
final class LessonCheck {

    /** From the best to the worst: a claim keeps the worst it was given. */
    enum Colour {
        GREEN, YELLOW, RED;

        String label() {
            return name().toLowerCase(java.util.Locale.ROOT);
        }

        Colour or(Colour other) {
            return compareTo(other) >= 0 ? this : other;
        }
    }

    /** What was found about one claim, a prerequisite ("pre.1") or a missing topic ("cover.1"). */
    record Finding(String id, Colour colour, List<String> reasons) {

        private Finding with(Colour found, String reason) {
            List<String> all = new ArrayList<>(reasons);
            if (!reason.isBlank()) {
                all.add(reason);
            }
            return new Finding(id, colour.or(found), List.copyOf(all));
        }
    }

    private static final Pattern FIGURE = Pattern.compile("!\\[[^]]*]\\((poza:[^)\\s]+)\\)");
    private static final Pattern MATH = Pattern.compile("\\$\\$[\\s\\S]+?\\$\\$|\\$[^$\\n]+?\\$");
    private static final Pattern BARE_LATEX = Pattern.compile("\\\\[A-Za-z]+|\\^|_\\{");

    private LessonCheck() {
    }

    /** {@code review}: the reviewer's answer ({@code review-schema.json}). The missing topics come first. */
    static List<Finding> check(Lesson lesson, LessonMaterial material, JsonNode review) {
        List<Finding> out = new ArrayList<>();
        int n = 0;
        for (JsonNode gap : review.path("missing")) {
            out.add(new Finding("cover." + ++n, Colour.RED, List.of("lipsește din lecție: "
                    + Lesson.string(gap, "topic").strip() + " (" + gap.path("source_ids").valueStream()
                    .map(id -> id.asString("")).collect(Collectors.joining(", ")) + ")")));
        }
        n = 0;
        for (JsonNode prerequisite : lesson.json().path("prerequisites")) {
            n++;
            String code = Lesson.string(prerequisite, "code");
            if (material.chapters().stream().map(Chapter::code).noneMatch(code::equals)) {
                out.add(new Finding("pre." + n, Colour.RED, List.of("capitol inexistent: " + code)));
            }
        }
        Map<String, JsonNode> verdicts = new HashMap<>();
        review.path("reviews").forEach(r -> verdicts.put(Lesson.string(r, "claim_id"), r));
        Map<String, String> sources = material.sources().stream().collect(Collectors.toMap(Source::id, Source::text));
        for (Lesson.Claim claim : lesson.claims()) {
            out.add(reviewed(ours(claim, sources), verdicts.get(claim.id())));
        }
        return out;
    }

    /** What our code can tell without a model. */
    private static Finding ours(Lesson.Claim claim, Map<String, String> sources) {
        Finding found = new Finding(claim.id(), Colour.GREEN, List.of());
        String text = claim.text();
        List<String> cited = claim.sourceIds();
        String citedText = cited.stream().map(id -> sources.getOrDefault(id, "")).collect(Collectors.joining(" "));
        List<String> invented = FIGURE.matcher(text).results().map(m -> m.group(1))
                .filter(figure -> !citedText.contains("(" + figure + ")")).toList();
        if (!invented.isEmpty()) {
            found = found.with(Colour.RED, "figură care nu e în sursele citate: " + String.join(", ", invented));
        }
        if (bareLatex(text)) {
            found = found.with(Colour.RED, "formulă fără $…$: elevul ar vedea codul LaTeX");
        }
        List<String> unknown = cited.stream().filter(id -> !sources.containsKey(id)).toList();
        if (!unknown.isEmpty()) {
            found = found.with(Colour.RED, "sursă inexistentă: " + String.join(", ", unknown));
        }
        if (cited.isEmpty()) {
            found = found.with(Colour.YELLOW,
                    claim.json().path("own").asBoolean(false) ? "fără sursă (scris de model)" : "fără sursă");
        }
        String conflict = Lesson.string(claim.json(), "conflict").strip();
        if (!conflict.isEmpty()) {
            found = found.with(Colour.YELLOW, "sursele nu se potrivesc: " + conflict);
        }
        for (JsonNode check : claim.json().path("checks")) {
            String lhs = Lesson.string(check, "lhs");
            String rhs = Lesson.string(check, "rhs");
            found = switch (MathCheck.equal(lhs, rhs)) {
                case OK -> found;
                case WRONG -> found.with(Colour.RED, "calcul greșit: " + lhs + " ≠ " + rhs);
                case UNPARSABLE -> found.with(Colour.YELLOW, "calcul neverificat: " + lhs + " = " + rhs);
            };
        }
        return found;
    }

    /** LaTeX the student would see as code: outside $...$, or a $ left without its pair. */
    private static boolean bareLatex(String text) {
        Matcher figures = FIGURE.matcher(text);
        String outside = MATH.matcher(figures.replaceAll(" ")).replaceAll(" ");
        return outside.contains("$") || BARE_LATEX.matcher(outside).find();
    }

    private static Finding reviewed(Finding found, JsonNode review) {
        if (review == null) {
            return found.with(Colour.YELLOW, "recenzentul n-a citit-o");
        }
        String reason = Lesson.string(review, "reason").strip();
        String why = reason.isEmpty() ? "" : ": " + reason;
        Finding out = switch (Lesson.string(review, "verdict")) {
            case "supported" -> found;
            case "unsupported" -> found.with(Colour.YELLOW, "nesusținut de sursele citate" + why);
            case "contradicted" -> found.with(Colour.RED, "contrazis de sursă" + why);
            case "missing_condition" -> found.with(Colour.RED, "lipsește o condiție" + why);
            case "math_error" -> found.with(Colour.RED, "greșeală de matematică" + why);
            default -> found.with(Colour.YELLOW, "recenzentul n-a dat un verdict" + why);
        };
        String language = Lesson.string(review, "language").strip();
        if (!language.isEmpty()) {
            out = out.with(Colour.YELLOW, "limba: " + language);
        }
        JsonNode matches = review.path("check_matches_text");
        return matches.isBoolean() && !matches.asBoolean()
                ? out.with(Colour.RED, "calculul verificat nu e cel din text") : out;
    }
}
