package ro.mathlms.ingest;

import ro.mathlms.ingest.PdfTextLayer.Box;
import ro.mathlms.ingest.PdfTextLayer.Layer;
import ro.mathlms.ingest.PdfTextLayer.Line;
import ro.mathlms.quiz.QuizItemType;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The questions of a born-digital EN-style paper read from its text layer: deterministic, no network, no tokens.
 *
 * <p>A text layer is exact for structure (headings, numbers, printed points, the letters a)-d), Romanian prose) and
 * unreliable for typeset formulas (stacked fractions, exponents, symbol fonts). So every question carries the reasons
 * it cannot be trusted, and {@link Parsed#allSafe()} is true only when there are none anywhere: then the import is
 * done without the AI. One doubtful question sends the whole upload to the AI as before, so quality cannot drop.
 *
 * <p>A question is trusted only when: it is numbered in sequence under its heading; it has printed points; a grilă has
 * exactly the four options a)-d); each requirement a), b)... of an open problem has its own points; no line of it uses
 * a maths font, a smaller glyph (exponent), an unmapped character or sits on a drawn fraction bar; its mathematics
 * converts to LaTeX with certainty ({@link MathText}); and a question that talks about a figure has a drawing next to
 * it, which becomes its figure box (more exact than the AI's).
 */
final class EnPaperParser {

    private EnPaperParser() {
    }

    /** The questions in reading order and, for each, why it cannot be trusted (empty = trusted). */
    record Parsed(List<ExtractedItem> items, List<List<String>> problems, List<String> documentProblems) {

        boolean allSafe() {
            return !items.isEmpty() && documentProblems.isEmpty() && problems.stream().allMatch(List::isEmpty);
        }

        /** One line for the log: how many questions, how many trusted, and the first reasons. */
        String summary() {
            long safe = problems.stream().filter(List::isEmpty).count();
            List<String> reasons = new ArrayList<>(documentProblems);
            for (int i = 0; i < problems.size() && reasons.size() < 5; i++) {
                for (String p : problems.get(i)) {
                    reasons.add("Q" + (i + 1) + ": " + p);
                }
            }
            return items.size() + " questions, " + safe + " trusted" + (reasons.isEmpty() ? "" : "; " + reasons);
        }
    }

    private static final int F = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final Pattern SECTION = Pattern.compile("^SUBIECTUL\\s+(?:AL\\s+)?(IV|I{1,3})(?:\\s*-\\s*LEA)?\\b.*", F);
    private static final Pattern ITEM = Pattern.compile("^(?:\\(?\\s*(\\d{1,2})\\s*p(?:uncte)?\\s*\\)?\\.?\\s+)?(\\d{1,2})\\s*[.)]\\s*(.*)$", F);
    private static final Pattern PART = Pattern.compile("^\\(?\\s*(\\d{1,2})\\s*p\\s*\\)?\\s*([a-f])\\)\\s*(.*)$", F);
    private static final Pattern OPTION_START = Pattern.compile("^[a-d]\\)\\s");
    private static final Pattern OPTION_SPLIT = Pattern.compile("\\s+(?=[a-d]\\)\\s)");
    private static final Pattern OPTION = Pattern.compile("^([a-d])\\)\\s*(.*)$");
    private static final Pattern TRAILING_POINTS = Pattern.compile("\\s*\\(\\s*(\\d{1,2})\\s*p(?:uncte)?\\s*\\)\\s*$", F);
    private static final Pattern NOISE = Pattern.compile("^(ministerul educa|centrul na[țţ]ional|evaluarea na[țţ]ional"
            + "|prob[aă] scris[aă]|varianta\\b|model\\b|pagina \\d+ din \\d+|\\d+$|toate subiectele sunt obligatorii"
            + "|se acord[aă] (zece|10) puncte|timpul (de lucru|efectiv)|anul [șş]colar)", F);
    private static final Pattern FIGURE_WORDS = Pattern.compile(
            "\\b(figur\\w*|desen\\w*|al[ăa]turat\\w*|reprezentat\\w*|grafic\\w*|diagram\\w*|tabel\\w*)\\b", F);
    private static final Pattern LINE_END_HYPHEN = Pattern.compile("\\p{L}-$");

    /** The share of a page at its top and bottom where running headers, footers and logos live. */
    private static final float HEADER = 0.10f;
    private static final float FOOTER = 0.07f;

    static Parsed parse(Layer layer) {
        List<String> documentProblems = new ArrayList<>();
        List<Box> figures = new ArrayList<>();
        List<Box> marks = new ArrayList<>();
        classify(layer, figures, marks);

        List<Line> lines = withoutRunningText(layer);
        // Lines that sit on a small drawing (a fraction bar, a drawn radical) carry a formula the text cannot hold.
        List<Line> flow = new ArrayList<>();
        Map<Box, List<Line>> labels = new HashMap<>();
        Set<Box> mixed = new HashSet<>();
        for (Line line : lines) {
            Box lineBox = new Box(line.page(), line.x0(), line.top(), line.x1(), line.bottom());
            Box figure = figures.stream().filter(f -> f.grow(10).contains(line.centerX(), line.centerY())).findFirst()
                    .orElse(null);
            if (figure != null) {
                labels.computeIfAbsent(figure, k -> new ArrayList<>()).add(line);
                String t = MathText.clean(line.text());
                if (t.length() > 15 || ITEM.matcher(t).matches() && t.length() > 3 || OPTION_START.matcher(t).find()
                        || PART.matcher(t).matches()) {
                    mixed.add(figure); // question text inside a drawn frame or table: not a plain figure
                }
                continue;
            }
            boolean onMark = marks.stream().anyMatch(m -> m.grow(2).intersects(lineBox));
            flow.add(onMark && !line.suspicious()
                    ? new Line(line.page(), line.x0(), line.x1(), line.top(), line.bottom(), line.text(), true) : line);
        }

        List<Builder> builders = new ArrayList<>();
        String section = null;
        Builder current = null;
        for (Line line : flow) {
            String t = MathText.clean(line.text());
            if (t.isEmpty()) {
                continue;
            }
            Matcher m = SECTION.matcher(t);
            if (m.matches()) {
                section = heading(m.group(1));
                current = null;
                continue;
            }
            m = ITEM.matcher(t);
            if (m.matches()) {
                int number = Integer.parseInt(m.group(2));
                boolean sameSection = current != null && java.util.Objects.equals(current.section, section);
                int expected = sameSection ? current.number + 1 : 1;
                if (number == expected) {
                    current = new Builder(section, number, line);
                    builders.add(current);
                    if (m.group(1) != null) {
                        current.points = Integer.valueOf(m.group(1));
                    }
                    current.addStatement(m.group(3), line);
                    continue;
                }
                if (current != null) {
                    current.problems.add("un rând numerotat în afara șirului (" + number + ".)");
                }
            }
            if (current == null) {
                continue; // a title, an instruction under a heading
            }
            current.track(line);
            m = PART.matcher(t);
            if (m.matches()) {
                current.parts.add(new String[]{m.group(2), m.group(3), m.group(1)});
                continue;
            }
            if (OPTION_START.matcher(t).find()) {
                for (String chunk : OPTION_SPLIT.split(t)) {
                    Matcher o = OPTION.matcher(chunk.strip());
                    if (o.matches()) {
                        current.letters.append(o.group(1));
                        current.options.add(o.group(2).strip());
                    } else {
                        current.problems.add("o variantă de răspuns care nu poate fi despărțită");
                    }
                }
                continue;
            }
            if (!current.parts.isEmpty()) {
                String[] last = current.parts.getLast();
                last[1] = last[1] + " " + t;
            } else if (!current.options.isEmpty()) {
                current.problems.add("text după variantele de răspuns");
            } else {
                current.addStatement(t, line);
            }
        }

        // Each figure goes to the question it sits beside: the last one started above its middle.
        Map<Builder, Box> figureOf = new HashMap<>();
        for (Box figure : figures) {
            Box withLabels = figure;
            for (Line l : labels.getOrDefault(figure, List.of())) {
                withLabels = withLabels.union(new Box(l.page(), l.x0(), l.top(), l.x1(), l.bottom()));
            }
            float middle = (figure.y0() + figure.y1()) / 2;
            Builder owner = null;
            for (Builder b : builders) {
                if (b.page < figure.page() || (b.page == figure.page() && b.top <= middle + 5)) {
                    owner = b;
                }
            }
            float pageHeight = layer.pageSizes().get(figure.page() - 1)[1];
            boolean margin = figure.y1() < pageHeight * HEADER || figure.y0() > pageHeight * (1 - FOOTER);
            boolean beforeAnyQuestion = owner == null || (owner.page < figure.page() && figure.page() == 1);
            if (margin || beforeAnyQuestion) {
                if (!margin) {
                    documentProblems.add("un desen înaintea primei întrebări, pe pagina " + figure.page());
                }
                continue; // a logo or a header rule
            }
            if (mixed.contains(figure)) {
                owner.problems.add("text de întrebare într-un chenar sau tabel");
            }
            if (figureOf.containsKey(owner)) {
                Box before = figureOf.get(owner);
                if (before.page() != withLabels.page()) {
                    owner.problems.add("desenul e împărțit pe două pagini");
                    continue;
                }
                withLabels = before.union(withLabels);
            }
            figureOf.put(owner, withLabels);
        }

        List<ExtractedItem> items = new ArrayList<>();
        List<List<String>> problems = new ArrayList<>();
        for (Builder b : builders) {
            List<String> why = new ArrayList<>(b.problems);
            if (b.suspicious) {
                why.add("o formulă scrisă cu fracții, puteri sau simboluri pe care textul PDF-ului nu le păstrează");
            }
            MathText.Result statement = MathText.toLatex(b.statement.toString());
            if (!statement.ok()) {
                why.add("simboluri pe care nu le pot transcrie sigur");
            }
            String text = statement.text();
            Matcher trailing = TRAILING_POINTS.matcher(text);
            if (trailing.find()) {
                if (b.points == null) {
                    b.points = Integer.valueOf(trailing.group(1));
                }
                text = text.substring(0, trailing.start());
            }
            List<String> options = new ArrayList<>();
            for (String option : b.options) {
                MathText.Result o = MathText.toLatex(option);
                if (!o.ok()) {
                    why.add("o variantă cu simboluri pe care nu le pot transcrie sigur");
                }
                options.add(o.text());
            }
            List<ExtractedItem.Part> parts = new ArrayList<>();
            String expectedLetter = "a";
            for (String[] part : b.parts) {
                if (!part[0].equalsIgnoreCase(expectedLetter)) {
                    why.add("cerințele nu sunt a), b), c)... la rând");
                }
                expectedLetter = String.valueOf((char) (part[0].toLowerCase(Locale.ROOT).charAt(0) + 1));
                MathText.Result p = MathText.toLatex(part[1]);
                if (!p.ok()) {
                    why.add("o cerință cu simboluri pe care nu le pot transcrie sigur");
                }
                parts.add(new ExtractedItem.Part(p.text(), Integer.valueOf(part[2])));
            }
            boolean choice = !options.isEmpty();
            if (choice && !b.letters.toString().equals("abcd")) {
                why.add("o grilă fără exact variantele a), b), c), d)");
            }
            if (choice && !parts.isEmpty()) {
                why.add("și variante, și cerințe");
            }
            Integer points = parts.isEmpty() ? b.points : Integer.valueOf(parts.stream().mapToInt(ExtractedItem.Part::points).sum());
            if (points == null) {
                why.add("fără punctaj tipărit");
            }
            if (text.isBlank() && parts.isEmpty()) {
                why.add("fără enunț");
            }
            if (b.hyphenated) {
                why.add("un cuvânt despărțit la capăt de rând");
            }
            Box figure = figureOf.get(b);
            boolean talksAboutFigure = FIGURE_WORDS.matcher(b.statement).find();
            if (talksAboutFigure && figure == null) {
                why.add("vorbește de un desen pe care nu l-am găsit în PDF");
            }
            List<Integer> box = figure == null ? List.of() : box1000(figure, layer.pageSizes().get(figure.page() - 1));
            items.add(new ExtractedItem(b.page, b.section, choice ? QuizItemType.SINGLE_CHOICE : QuizItemType.OPEN,
                    text.strip(), List.copyOf(options), points, figure != null, List.of(), List.copyOf(parts),
                    null, null, figure == null ? null : figure.page(), box));
            problems.add(List.copyOf(why));
        }
        return new Parsed(List.copyOf(items), List.copyOf(problems), List.copyOf(documentProblems));
    }

    /** Drawings merged into figures (large enough to be a drawing or a table) and marks (fraction bars, radicals). */
    private static void classify(Layer layer, List<Box> figures, List<Box> marks) {
        List<Box> kept = new ArrayList<>();
        for (Box b : layer.drawings()) {
            float[] size = layer.pageSizes().get(b.page() - 1);
            float w = b.width(), h = b.height();
            boolean wholePage = w * h > 0.5f * size[0] * size[1];
            boolean rule = (h < 2 && w > 0.5f * size[0]) || (w < 2 && h > 0.5f * size[1]);
            boolean outside = b.x1() < 0 || b.y1() < 0 || b.x0() > size[0] || b.y0() > size[1];
            if (!wholePage && !rule && !outside) {
                kept.add(b);
            }
        }
        // merge drawings that touch (within 6 pt) until nothing changes
        List<Box> merged = new ArrayList<>(kept);
        boolean changed = true;
        while (changed) {
            changed = false;
            outer:
            for (int i = 0; i < merged.size(); i++) {
                for (int j = i + 1; j < merged.size(); j++) {
                    if (merged.get(i).grow(6).intersects(merged.get(j))) {
                        merged.set(i, merged.get(i).union(merged.get(j)));
                        merged.remove(j);
                        changed = true;
                        break outer;
                    }
                }
            }
        }
        for (Box b : merged) {
            (b.width() >= 40 && b.height() >= 30 ? figures : marks).add(b);
        }
    }

    /** Lines without running headers and footers: lines repeated on several pages near the edge, and the known ones. */
    private static List<Line> withoutRunningText(Layer layer) {
        Map<String, Set<Integer>> pagesOf = new HashMap<>();
        for (Line l : layer.lines()) {
            if (nearEdge(l, layer)) {
                pagesOf.computeIfAbsent(MathText.clean(l.text()), k -> new HashSet<>()).add(l.page());
            }
        }
        List<Line> out = new ArrayList<>();
        for (Line l : layer.lines()) {
            String t = MathText.clean(l.text());
            boolean repeated = nearEdge(l, layer) && pagesOf.getOrDefault(t, Set.of()).size() > 1;
            if (!repeated && !NOISE.matcher(t).find()) {
                out.add(l);
            }
        }
        return out;
    }

    private static boolean nearEdge(Line l, Layer layer) {
        float h = layer.pageSizes().get(l.page() - 1)[1];
        return l.bottom() < h * HEADER || l.top() > h * (1 - FOOTER);
    }

    private static String heading(String roman) {
        return switch (roman.toUpperCase(Locale.ROOT)) {
            case "I" -> "SUBIECTUL I";
            case "II" -> "SUBIECTUL al II-lea";
            case "III" -> "SUBIECTUL al III-lea";
            default -> "SUBIECTUL al IV-lea";
        };
    }

    /** {@code [ymin, xmin, ymax, xmax]} on the 0-1000 scale of the rendered page, as the AI's boxes are. */
    private static List<Integer> box1000(Box b, float[] size) {
        int ymin = clamp(Math.round(b.y0() / size[1] * 1000));
        int xmin = clamp(Math.round(b.x0() / size[0] * 1000));
        int ymax = clamp(Math.round(b.y1() / size[1] * 1000));
        int xmax = clamp(Math.round(b.x1() / size[0] * 1000));
        return List.of(ymin, xmin, ymax, xmax);
    }

    private static int clamp(int v) {
        return Math.clamp(v, 0, 1000);
    }

    private static final class Builder {
        final String section;
        final int number;
        final int page;
        final float top;
        Integer points;
        boolean suspicious;
        boolean hyphenated;
        final StringBuilder statement = new StringBuilder();
        final StringBuilder letters = new StringBuilder();
        final List<String> options = new ArrayList<>();
        final List<String[]> parts = new ArrayList<>(); // letter, text, points
        final List<String> problems = new ArrayList<>();

        Builder(String section, int number, Line first) {
            this.section = section;
            this.number = number;
            this.page = first.page();
            this.top = first.top();
            track(first);
        }

        void track(Line line) {
            suspicious |= line.suspicious();
            hyphenated |= LINE_END_HYPHEN.matcher(line.text().strip()).find();
        }

        void addStatement(String text, Line line) {
            if (text == null || text.isBlank()) {
                return;
            }
            if (!statement.isEmpty()) {
                statement.append(' ');
            }
            statement.append(text.strip());
        }
    }
}
