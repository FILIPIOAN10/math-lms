package ro.mathlms.tutor;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** Chapter page codes: AIS5P5 is point 5 of section 5 of chapter AI, and sits under both. */
final class ChapterCodes {

    private static final Pattern LAST_PART = Pattern.compile("(S[0-9]+|P[0-9]+)$");

    private ChapterCodes() {
    }

    /** The code and every page above it, the most specific first: AIS5P5, AIS5, AI. */
    static List<String> withParents(String code) {
        List<String> codes = new ArrayList<>(List.of(code));
        while (true) {
            String shorter = LAST_PART.matcher(codes.getLast()).replaceFirst("");
            if (shorter.equals(codes.getLast())) {
                return codes;
            }
            codes.add(shorter);
        }
    }
}
