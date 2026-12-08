package ro.mathlms.ingest;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Text from a PDF's text layer as the importer writes it: Romanian prose stays as it is, runs of mathematics go between
 * single dollar signs in LaTeX ("2 + 3 · 4" -> "$2 + 3 \cdot 4$"), as the AI reader is asked to write them. Only a
 * small, certain set of symbols is converted. Anything else that is not plain Romanian text - a symbol it does not
 * know, a dollar sign, a square root it cannot delimit - makes the result not {@code ok}, and the question goes to the
 * AI instead. Deterministic, no network.
 */
final class MathText {

    private MathText() {
    }

    record Result(String text, boolean ok) {
    }

    /** Characters a statement may contain as prose. */
    private static final Pattern PROSE = Pattern.compile(
            "[\\p{IsLatin}\\d\\s.,;:!?()\\[\\]\"'„”“«»–—…/%+\\-=<>|*]");
    private static final String OPERATORS = "+-−·⋅×:=<>≤≥≠√²³^/°π∢∆△⊥∥|";
    private static final Map<String, String> LATEX = Map.ofEntries(
            Map.entry("·", "\\cdot "), Map.entry("⋅", "\\cdot "), Map.entry("×", "\\times "), Map.entry("−", "-"),
            Map.entry("≤", "\\le "), Map.entry("≥", "\\ge "), Map.entry("≠", "\\neq "), Map.entry("π", "\\pi "),
            Map.entry("°", "^\\circ"), Map.entry("²", "^2"), Map.entry("³", "^3"), Map.entry("∢", "\\sphericalangle "),
            Map.entry("∆", "\\triangle "), Map.entry("△", "\\triangle "), Map.entry("⊥", "\\perp "),
            Map.entry("∥", "\\parallel "));
    /** A token that can be part of a formula: no Romanian word in it (two lowercase letters in a row). */
    private static final Pattern FORMULA_TOKEN = Pattern.compile("[0-9A-Za-z()\\[\\]+\\-−·⋅×:=<>≤≥≠√²³°π,./^|∢∆△⊥∥']+");
    private static final Pattern WORD = Pattern.compile("[a-z]{2,}");
    private static final Pattern LONG_NAME = Pattern.compile("[A-Z]{5,}");
    private static final Pattern FUNCTION = Pattern.compile("(?:sin|cos|tg|ctg)[(A-Za-z0-9].*|(?:sin|cos|tg|ctg)");
    private static final Pattern ROOT = Pattern.compile("√(\\d+(?:,\\d+)?|[A-Za-z]|\\([^()]*\\))");
    private static final Pattern DECIMAL = Pattern.compile("(\\d),(\\d)");

    /** Cedillas to commas below, odd spaces to spaces, invisible characters and ligatures removed. */
    static String clean(String text) {
        if (text == null) {
            return "";
        }
        return text.replace('ş', 'ș').replace('ţ', 'ț').replace('Ş', 'Ș').replace('Ţ', 'Ț')
                .replace('\u00A0', ' ').replace('\u2009', ' ').replace('\u202F', ' ')
                .replace("\u200B", "").replace("\u200C", "").replace("\u200D", "").replace("\uFEFF", "")
                .replace("ﬁ", "fi").replace("ﬂ", "fl").replace('’', '\'').replace('‘', '\'')
                .replaceAll("\\s+", " ").strip();
    }

    static Result toLatex(String raw) {
        String text = clean(raw);
        if (text.contains("$") || text.contains("\\")) {
            return new Result(text, false); // money or LaTeX already: never guess where a formula starts
        }
        String[] tokens = text.split(" ");
        StringBuilder out = new StringBuilder();
        int i = 0;
        while (i < tokens.length) {
            int j = i;
            while (j < tokens.length && formula(tokens[j])) {
                j++;
            }
            if (j == i) {
                append(out, tokens[i]);
                i++;
                continue;
            }
            List<String> run = new ArrayList<>(List.of(tokens).subList(i, j));
            i = j;
            // trailing punctuation belongs to the sentence
            String last = run.getLast();
            String tail = "";
            Matcher punct = Pattern.compile("[,.;:?!]+$").matcher(last);
            if (punct.find() && punct.start() > 0) {
                tail = last.substring(punct.start());
                run.set(run.size() - 1, last.substring(0, punct.start()));
            }
            // a lone Romanian article ("o", "a", "e") at either end that is not next to an operator stays prose
            List<String> before = new ArrayList<>();
            while (run.size() > 1 && loneLetter(run.getFirst()) && !operatorToken(run.get(1))) {
                before.add(run.removeFirst());
            }
            List<String> after = new ArrayList<>();
            while (run.size() > 1 && loneLetter(run.getLast()) && !operatorToken(run.get(run.size() - 2))) {
                after.addFirst(run.removeLast());
            }
            before.forEach(t -> append(out, t));
            String formula = String.join(" ", run);
            if (hasOperator(formula)) {
                String latex = latex(formula);
                if (latex == null) {
                    return new Result(text, false);
                }
                append(out, "$" + latex + "$" + tail);
            } else {
                append(out, formula + tail);
            }
            after.forEach(t -> append(out, t));
        }
        String result = out.toString();
        String prose = result.replaceAll("\\$[^$]*\\$", " ");
        boolean ok = prose.codePoints().allMatch(c -> PROSE.matcher(new String(Character.toChars(c))).matches())
                && !prose.contains("^");
        return new Result(result, ok);
    }

    private static boolean formula(String token) {
        if (token.isEmpty() || !FORMULA_TOKEN.matcher(token).matches()) {
            return false;
        }
        if (FUNCTION.matcher(token).matches()) {
            return true;
        }
        return !WORD.matcher(token).find() && !LONG_NAME.matcher(token).find() && !token.matches("[,.;:?!()\\[\\]]+");
    }

    private static boolean loneLetter(String token) {
        return token.matches("[a-z]");
    }

    private static boolean operatorToken(String token) {
        return !token.isEmpty() && token.chars().allMatch(c -> OPERATORS.indexOf(c) >= 0);
    }

    private static boolean hasOperator(String formula) {
        return formula.chars().anyMatch(c -> OPERATORS.indexOf(c) >= 0);
    }

    /** The formula in LaTeX, or null when a symbol cannot be converted with certainty. */
    private static String latex(String formula) {
        String s = ROOT.matcher(formula).replaceAll(m -> Matcher.quoteReplacement("\\sqrt{" + m.group(1) + "}"));
        if (s.contains("√")) {
            return null;
        }
        s = DECIMAL.matcher(s).replaceAll("$1{,}$2");
        StringBuilder out = new StringBuilder();
        for (int k = 0; k < s.length(); k++) {
            String c = String.valueOf(s.charAt(k));
            out.append(LATEX.getOrDefault(c, c));
        }
        return out.toString().replaceAll("\\s+", " ").strip();
    }

    private static void append(StringBuilder out, String token) {
        if (!out.isEmpty()) {
            out.append(' ');
        }
        out.append(token);
    }
}
