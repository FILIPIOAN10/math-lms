package ro.mathlms.formulas;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The formulas marked in a lesson (6.5), as written in its Markdown:
 * <pre>
 * :::formula id=aria-trapez name="Aria trapezului"
 * $A = \frac{(B+b)\cdot h}{2}$
 * :::
 * </pre>
 * A block without an id, with an empty body or never closed is not a formula (it stays plain text in the lesson).
 */
public final class FormulaBlocks {

    public record Block(String slug, String name, String latex) {
    }

    private static final Pattern OPEN = Pattern.compile("^:::formula\\b(.*)$");
    private static final Pattern ID = Pattern.compile("\\bid=([A-Za-z0-9_-]{1,80})");
    private static final Pattern NAME = Pattern.compile("\\bname=\"([^\"]{1,120})\"");

    private FormulaBlocks() {
    }

    public static List<Block> parse(String markdown) {
        List<Block> blocks = new ArrayList<>();
        if (markdown == null) {
            return blocks;
        }
        String[] lines = markdown.split("\\r?\\n", -1);
        for (int i = 0; i < lines.length; i++) {
            Matcher open = OPEN.matcher(lines[i].strip());
            if (!open.matches()) {
                continue;
            }
            int close = -1;
            for (int j = i + 1; j < lines.length; j++) {
                if (lines[j].strip().equals(":::")) {
                    close = j;
                    break;
                }
            }
            if (close < 0) {
                break;
            }
            Matcher id = ID.matcher(open.group(1));
            String body = String.join("\n", List.of(lines).subList(i + 1, close)).strip();
            if (id.find() && !body.isEmpty()) {
                Matcher name = NAME.matcher(open.group(1));
                blocks.add(new Block(id.group(1), name.find() ? name.group(1).strip() : id.group(1), body));
            }
            i = close;
        }
        return blocks;
    }
}
