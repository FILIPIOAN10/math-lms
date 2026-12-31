package ro.mathlms.quiz;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;

/**
 * What the teacher writes on a student's photo: lines kept apart from the file, which never changes, and drawn on top
 * of it. Every number is a fraction of the photo (0 = left/top edge, 1 = right/bottom), so the lines sit in the same
 * place whatever size the photo is shown at.
 */
public final class PhotoInk {

    static final int MAX_LINES = 300;
    static final int MAX_BYTES = 150 * 1024;
    /** A line this wide (a tenth of the photo's width) already hides the writing under it. */
    static final double MAX_SIZE = 0.1;
    /** Red and green, as the page offers them ({@code PHOTO_INK_COLORS} in lib/photoInk.ts). */
    static final Set<String> COLORS = Set.of("#dc2626", "#15803d");

    private static final ObjectMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<Line>> LINES = new TypeReference<>() { };

    private PhotoInk() {
    }

    /** One stroke: its colour, its width (fraction of the photo's width) and its points, each [x, y, pressure]. */
    public record Line(String color, double size, List<List<Double>> points) {
    }

    /** The lines as they are stored, or null when there are none; refuses what the page never sends. */
    static String toJson(List<Line> lines) {
        if (lines == null || lines.isEmpty()) {
            return null;
        }
        if (lines.size() > MAX_LINES) {
            throw new InvalidQuizException("Ai scris prea mult pe poză: încap cel mult " + MAX_LINES + " de linii.");
        }
        if (!lines.stream().allMatch(PhotoInk::isValid)) {
            throw new InvalidQuizException("Ce ai scris pe poză nu s-a putut citi. Reîncarcă pagina și scrie din nou.");
        }
        String json = JSON.writeValueAsString(lines);
        if (json.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
            throw new InvalidQuizException("Ai scris prea mult pe poză. Șterge câteva linii.");
        }
        return json;
    }

    static List<Line> fromJson(String json) {
        return json == null ? List.of() : JSON.readValue(json, LINES);
    }

    private static boolean isValid(Line line) {
        return line != null && line.color() != null && COLORS.contains(line.color())
                && line.size() > 0 && line.size() <= MAX_SIZE
                && line.points() != null && !line.points().isEmpty()
                && line.points().stream().allMatch(PhotoInk::isPoint);
    }

    private static boolean isPoint(List<Double> point) {
        return point != null && point.size() == 3
                && point.stream().allMatch(n -> n != null && n >= 0 && n <= 1); // NaN fails both
    }
}
