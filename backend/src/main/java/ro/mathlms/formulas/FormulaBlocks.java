package ro.mathlms.formulas;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The formulas of a lesson (6.5), found two ways, in reading order:
 * <ul>
 *   <li>marked by hand anywhere:
 *   <pre>
 * :::formula id=aria-trapez name="Aria trapezului"
 * $A = \frac{(B+b)\cdot h}{2}$
 * :::
 *   </pre>
 *   (a block without an id, with an empty body or never closed is not a formula);</li>
 *   <li>on their own: every bullet with math ({@code $…$}) of the lesson's „## Formule și proprietăți” section, the
 *   section every generated lesson has. Its name is the bold label („**Teorema bisectoarei:** …”) or the words before
 *   the first formula; its id comes from the name, so it stays the same while the name does.</li>
 * </ul>
 * The frontend's {@code lib/formulaBlocks.ts} applies the same rules (same test lesson on both sides): the ☆ in the
 * lesson must name the formula the server stored.
 */
public final class FormulaBlocks {

    public record Block(String slug, String name, String latex) {
    }

    public static final String SECTION = "## Formule și proprietăți";
    public static final int MAX_BODY = 1000;
    private static final int LONG_NAME = 60;
    private static final int CUT_NAME = 55;

    private static final Pattern OPEN = Pattern.compile("^:::formula\\b(.*)$");
    private static final Pattern ID = Pattern.compile("\\bid=([A-Za-z0-9_-]{1,80})");
    private static final Pattern NAME = Pattern.compile("\\bname=\"([^\"]{1,120})\"");
    private static final Pattern LABEL = Pattern.compile("^\\*\\*(.+?):\\*\\*\\s*(.*)$|^\\*\\*(.+?)\\*\\*:\\s*(.*)$");

    private FormulaBlocks() {
    }

    public static List<Block> parse(String markdown) {
        List<Block> blocks = new ArrayList<>();
        if (markdown == null) {
            return blocks;
        }
        Set<String> slugs = new HashSet<>();
        String[] lines = markdown.split("\\r?\\n", -1);
        boolean inSection = false;
        int bullet = 0;
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].strip();
            Matcher open = OPEN.matcher(line);
            if (open.matches()) {
                int close = -1;
                for (int j = i + 1; j < lines.length; j++) {
                    if (lines[j].strip().equals(":::")) {
                        close = j;
                        break;
                    }
                }
                if (close < 0) {
                    continue;
                }
                Matcher id = ID.matcher(open.group(1));
                String body = String.join("\n", List.of(lines).subList(i + 1, close)).strip();
                if (id.find() && !body.isEmpty() && body.length() <= MAX_BODY && slugs.add(id.group(1))) {
                    Matcher name = NAME.matcher(open.group(1));
                    blocks.add(new Block(id.group(1), name.find() ? name.group(1).strip() : id.group(1), body));
                }
                i = close;
                continue;
            }
            if (line.startsWith("#")) {
                inSection = line.equals(SECTION);
                bullet = 0;
                continue;
            }
            if (inSection && line.startsWith("- ")) {
                bullet++;
                Block block = fromBullet(line.substring(2).strip(), bullet, slugs);
                if (block != null) {
                    blocks.add(block);
                }
            }
        }
        return blocks;
    }

    private static Block fromBullet(String text, int bullet, Set<String> slugs) {
        if (!text.contains("$")) {
            return null;
        }
        String name;
        String body = text;
        Matcher label = LABEL.matcher(text);
        if (label.matches()) {
            name = (label.group(1) != null ? label.group(1) : label.group(3)).strip();
            body = (label.group(1) != null ? label.group(2) : label.group(4)).strip();
            if (name.contains("$")) {
                name = shortName(name); // a name is plain text: no half-typeset math in it
            }
        } else {
            name = shortName(text);
        }
        if (name.isEmpty()) {
            name = "Formula " + bullet;
        }
        if (body.isEmpty() || !body.contains("$") || body.length() > MAX_BODY) {
            return null;
        }
        String base = slug(name);
        String slug = base;
        for (int n = 2; !slugs.add(slug); n++) {
            slug = base + "-" + n;
        }
        return new Block(slug, name, body);
    }

    /** The words before the first formula, bracket or colon; a long one cut at a word, with „…”. */
    static String shortName(String text) {
        int end = text.length();
        for (char stop : new char[] {'$', '(', ':'}) {
            int at = text.indexOf(stop);
            if (at >= 0 && at < end) {
                end = at;
            }
        }
        String name = text.substring(0, end).replace("**", "").strip().replaceAll("[,;.\\s]+$", "");
        if (name.length() <= LONG_NAME) {
            return name;
        }
        StringBuilder cut = new StringBuilder();
        for (String word : name.split("\\s+")) {
            if (cut.length() + (cut.length() == 0 ? 0 : 1) + word.length() > CUT_NAME) {
                break;
            }
            if (cut.length() > 0) {
                cut.append(' ');
            }
            cut.append(word);
        }
        return cut.toString().replaceAll("[,;.]+$", "") + "…";
    }

    /** "Distanța dintre două puncte" → "distanta-dintre-doua-puncte". */
    static String slug(String name) {
        String plain = Normalizer.normalize(name, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
        String slug = plain.replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        if (slug.length() > 70) {
            slug = slug.substring(0, 70).replaceAll("-+$", "");
        }
        return slug.isEmpty() ? "formula" : slug;
    }
}
