package ro.mathlms.tutor;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The text rules of the tutor's indexes and search, character for character as in the Python service ({@code tutor.store},
 * {@code tutor.chunking}): both sides write the same tables and know an unchanged passage by the hash of its text, so a
 * difference here would embed (and pay for) everything again.
 */
final class PassageText {

    /** What Python's {@code str.strip()} and {@code \s} take as white space; Java's own lists leave some out. */
    private static final String SPACE = "\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
    private static final Pattern EDGES = Pattern.compile("\\A[" + SPACE + "]+|[" + SPACE + "]+\\z");
    private static final Pattern LINE_END = Pattern.compile("\\r\\n|[\\n-\\r\\x1c-\\x1e\\x85\\u2028\\u2029]");
    private static final Pattern PARAGRAPH_END = Pattern.compile("\\n[" + SPACE + "]*\\n");
    private static final Pattern HEADING = Pattern.compile("(#{2,3})[" + SPACE + "]+(.*)", Pattern.DOTALL);
    private static final Pattern FIGURE_LINK = Pattern.compile("!\\[([^\\]]*)\\]\\(poza:[^)]*\\)");

    /** The line with a grilă's options ("Variante: a) $24$; b) $10$"), with the empty lines before it. */
    private static final Pattern OPTIONS_LINE = Pattern.compile("^[" + SPACE + "]*Variante:.*$",
            Pattern.MULTILINE | Pattern.UNIX_LINES);

    private static final int MAX_CHARS = 1400;
    private static final int MIN_CHARS = 200;
    private static final int OVERLAP = 80;
    private static final List<String> SEPARATORS = List.of("\n", "; ", ". ", " ");

    /** Pointers to other chapters: their own lessons explain them. */
    private static final String SKIPPED = "Ce trebuie să știi înainte";

    private PassageText() {
    }

    static String strip(String text) {
        return EDGES.matcher(text).replaceAll("");
    }

    /** SHA-256 of the stripped text, as {@code content_hash} keeps it. */
    static String hash(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(strip(text).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** A figure's address means nothing to an embedding; its description does. */
    static String withoutFigureLinks(String text) {
        return FIGURE_LINK.matcher(text).replaceAll("[figură: $1]");
    }

    /** What is searched for: the exercise without its options, whose bare numbers and letters only blur the meaning. */
    static String withoutOptions(String statement) {
        String text = strip(OPTIONS_LINE.matcher(statement).replaceAll(""));
        return text.isEmpty() ? statement : text;
    }

    /**
     * A lesson's passages in reading order: one section (or problem type) at a time, cut further only when too long. Each
     * starts with its title, so a passage read alone still says what it is about.
     */
    static List<String> lessonPassages(String markdown) {
        List<String> passages = new ArrayList<>();
        String section = "";
        String subsection = "";
        List<String> lines = new ArrayList<>();
        for (String line : LINE_END.split(markdown)) {
            Matcher heading = HEADING.matcher(line);
            if (!heading.matches()) {
                lines.add(line);
                continue;
            }
            addPassages(passages, section, subsection, lines);
            lines.clear();
            if (heading.group(1).length() == 2) {
                section = strip(heading.group(2));
                subsection = "";
            } else {
                subsection = strip(heading.group(2));
            }
        }
        addPassages(passages, section, subsection, lines);
        return passages;
    }

    private static void addPassages(List<String> passages, String section, String subsection, List<String> lines) {
        String text = strip(String.join("\n", lines));
        if (text.isEmpty() || section.isEmpty() || section.equals(SKIPPED)) {
            return;
        }
        String title = subsection.isEmpty() ? section : section + " · " + subsection;
        for (String piece : split(text)) {
            passages.add(title + "\n\n" + piece);
        }
    }

    /** Whole paragraphs (a table or a formula block stays in one piece) packed up to {@link #MAX_CHARS}. */
    static List<String> split(String text) {
        List<String> pieces = new ArrayList<>();
        String current = "";
        for (String part : PARAGRAPH_END.split(text)) {
            String paragraph = strip(part);
            if (paragraph.isEmpty()) {
                continue;
            }
            for (String candidate : length(paragraph) <= MAX_CHARS ? List.of(paragraph) : cut(paragraph, SEPARATORS)) {
                if (!current.isEmpty() && length(current) + 2 + length(candidate) > MAX_CHARS) {
                    pieces.add(current);
                    current = candidate;
                } else {
                    current = current.isEmpty() ? candidate : current + "\n\n" + candidate;
                }
            }
        }
        if (!current.isEmpty()) {
            if (!pieces.isEmpty() && length(current) < MIN_CHARS) {
                pieces.set(pieces.size() - 1, pieces.getLast() + "\n\n" + current);
            } else {
                pieces.add(current);
            }
        }
        return pieces;
    }

    /**
     * One paragraph over the limit, cut at line ends, else after "; ", ". " or a space: what LangChain's
     * {@code RecursiveCharacterTextSplitter} does in the Python service, the separator staying at the start of what follows.
     */
    private static List<String> cut(String text, List<String> separators) {
        String separator = separators.getLast();
        List<String> finer = List.of();
        for (int i = 0; i < separators.size(); i++) {
            if (text.contains(separators.get(i))) {
                separator = separators.get(i);
                finer = separators.subList(i + 1, separators.size());
                break;
            }
        }
        List<String> out = new ArrayList<>();
        List<String> small = new ArrayList<>();
        for (String part : before(text, separator)) {
            if (length(part) < MAX_CHARS) {
                small.add(part);
                continue;
            }
            merge(small, out);
            small.clear();
            if (finer.isEmpty()) {
                out.add(part);
            } else {
                out.addAll(cut(part, finer));
            }
        }
        merge(small, out);
        return out;
    }

    /** {@code text} cut before every {@code separator}, without empty parts. */
    private static List<String> before(String text, String separator) {
        List<String> parts = new ArrayList<>();
        int start = 0;
        for (int at = text.indexOf(separator); at >= 0; at = text.indexOf(separator, at + separator.length())) {
            if (at > start) {
                parts.add(text.substring(start, at));
            }
            start = at;
        }
        parts.add(text.substring(start));
        return parts;
    }

    /** Packs the parts up to the limit; each piece begins with the last {@link #OVERLAP} characters or so of the one before. */
    private static void merge(List<String> parts, List<String> out) {
        List<String> current = new ArrayList<>();
        int total = 0;
        for (String part : parts) {
            int length = length(part);
            if (total + length > MAX_CHARS && !current.isEmpty()) {
                addStripped(current, out);
                while (total > OVERLAP || (total + length > MAX_CHARS && total > 0)) {
                    total -= length(current.removeFirst());
                }
            }
            current.add(part);
            total += length;
        }
        addStripped(current, out);
    }

    private static void addStripped(List<String> parts, List<String> out) {
        String piece = strip(String.join("", parts));
        if (!piece.isEmpty()) {
            out.add(piece);
        }
    }

    /** Characters as Python counts them: a symbol outside the basic plane is one, not two. */
    private static int length(String text) {
        return text.codePointCount(0, text.length());
    }
}
