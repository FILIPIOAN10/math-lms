package ro.mathlms.tutor;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import ro.mathlms.ingest.TextEmbedder;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * The passages of the lessons and textbooks ({@code tutor_chunks}) that explain an exercise: the nearest by meaning, with
 * three corrections measured in {@code tutor/eval}. The same rules, in the same order, as the Python tutor's
 * {@code retrieve_for_exercise}, which explains each of them at length; change one and the other together.
 *
 * <ul>
 * <li>The exam position (I.1, III.5.b) names a chapter page. It is trusted only while the page is about the exercise - a
 * test scanned from a textbook does not follow the exam order - and then gives the first {@link #SLOT_SHARE} passages.
 * <li>The rules an exercise needs, when the caller names them, are searched on their own: a long statement full of
 * letters does not find the definition it rests on.
 * <li>A lesson the teacher approved comes before a raw book page that is about as near.
 * </ul>
 */
@Component
public class PassageSearch {

    /** How much farther than the nearest passage the exam position's page may be and still decide. */
    static final double SLOT_MARGIN = 0.05;
    static final int SLOT_SHARE = 2;
    /** How much farther than the nearest passage an approved lesson's may be and still come first. */
    static final double LESSON_MARGIN = 0.03;
    static final int LESSON_SHARE = 2;

    /** How the passages were found: by the exam position's page, or by meaning alone. */
    public enum Strategy { SLOT, VECTOR }

    /** Why there is nothing to answer from: nothing stored, or nothing close enough. */
    public enum Refusal { NO_PASSAGES, TOO_FAR }

    /**
     * One passage as the model gets it. {@code n} is the number it cites, from 1; {@code bookPage} is a page of the
     * chapter's lesson, or 0 when there is none to link to (an approved lesson, a page of a whole textbook);
     * {@code distance} is null when the exam position chose.
     */
    public record Passage(int n, String code, String title, int bookPage, long chunkId, String content, Double distance) {
    }

    /** {@code bestDistance} is null when the exam position chose; {@code refusal} is null when there is something to use. */
    public record Found(Strategy strategy, List<Passage> passages, Double bestDistance, Refusal refusal) {

        public boolean usable() {
            return refusal == null && !passages.isEmpty();
        }
    }

    private record Hit(long id, String code, String title, String source, String sourceName, int bookPage, String content,
                       double distance) {
    }

    private final JdbcTemplate jdbc;
    private final TextEmbedder embedder;
    private final int k;
    private final double maxDistance;

    public PassageSearch(JdbcTemplate jdbc, TextEmbedder embedder,
                         @Value("${app.tutor.passages:8}") int k,
                         @Value("${app.tutor.max-distance:0.48}") double maxDistance) {
        if (k <= Math.max(SLOT_SHARE, LESSON_SHARE)) {
            throw new IllegalArgumentException("app.tutor.passages must be at least 3, not " + k);
        }
        this.jdbc = jdbc;
        this.embedder = embedder;
        this.k = k;
        this.maxDistance = maxDistance;
    }

    /**
     * @param slot  the exam position ("I.1"), or null to search by meaning only
     * @param rules what the exercise needs ("perimetrul triunghiului echilateral"), or null
     */
    public Found find(String statement, String slot, String rules) {
        String vector = Vectors.ofQuestion(embedder, PassageText.withoutOptions(statement));
        List<Hit> hits = nearest(vector, null, null);
        if (hits.isEmpty()) {
            return new Found(Strategy.VECTOR, List.of(), null, Refusal.NO_PASSAGES);
        }
        if (rules != null && !PassageText.strip(rules).isEmpty()) {
            hits = interleave(hits, nearest(Vectors.ofQuestion(embedder, PassageText.strip(rules)), null, null));
        }
        List<Hit> lessons = nearest(vector, null, "LESSON");
        List<Hit> onPage = slot == null || slot.isEmpty() ? List.of() : underPageOf(slot, vector);
        if (!onPage.isEmpty() && onPage.getFirst().distance - hits.getFirst().distance <= SLOT_MARGIN) {
            List<Hit> chosen = firstThen(onPage.subList(0, Math.min(SLOT_SHARE, onPage.size())), hits);
            return new Found(Strategy.SLOT, passages(preferLessons(chosen, lessons), false), null, null);
        }
        double best = hits.getFirst().distance;
        return new Found(Strategy.VECTOR, passages(preferLessons(hits, lessons), true), best,
                best > maxDistance ? Refusal.TOO_FAR : null);
    }

    /** The nearest passages, of these chapter pages only ({@code codes}) or from this source only; null = all. */
    private List<Hit> nearest(String vector, String[] codes, String source) {
        return jdbc.query("""
                        SELECT t.id, c.code, c.title, t.source, t.source_name, t.book_page, t.content,
                               t.embedding <=> ?::vector AS distance
                        FROM tutor_chunks t JOIN en_chapters c ON c.id = t.chapter_id
                        WHERE (?::text[] IS NULL OR c.code = ANY (?::text[])) AND (?::text IS NULL OR t.source = ?::text)
                        ORDER BY distance LIMIT ?""",
                (rs, i) -> new Hit(rs.getLong("id"), rs.getString("code"), rs.getString("title"), rs.getString("source"),
                        rs.getString("source_name"), rs.getInt("book_page"), rs.getString("content"),
                        rs.getDouble("distance")),
                vector, codes, codes, source, source, k);
    }

    /** The nearest passages of the page an exam position links to and of its sections; none when it links to nothing. */
    private List<Hit> underPageOf(String slot, String vector) {
        List<String> page = jdbc.queryForList(
                "SELECT c.code FROM en_chapter_slots s JOIN en_chapters c ON c.id = s.chapter_id WHERE s.slot = ?",
                String.class, slot);
        if (page.isEmpty()) {
            return List.of();
        }
        String[] codes = jdbc.queryForList(
                        "SELECT DISTINCT c.code FROM tutor_chunks t JOIN en_chapters c ON c.id = t.chapter_id", String.class)
                .stream().filter(code -> ChapterCodes.withParents(code).contains(page.getFirst())).toArray(String[]::new);
        return codes.length == 0 ? List.of() : nearest(vector, codes, null);
    }

    /** first[0], second[0], first[1], ... without repeats, up to k. */
    private List<Hit> interleave(List<Hit> first, List<Hit> second) {
        List<Hit> mixed = new ArrayList<>();
        for (int i = 0; i < Math.max(first.size(), second.size()); i++) {
            if (i < first.size()) {
                mixed.add(first.get(i));
            }
            if (i < second.size()) {
                mixed.add(second.get(i));
            }
        }
        return firstThen(List.of(), mixed);
    }

    private List<Hit> preferLessons(List<Hit> hits, List<Hit> lessons) {
        double best = hits.getFirst().distance;
        return firstThen(lessons.stream().filter(hit -> hit.distance - best <= LESSON_MARGIN).limit(LESSON_SHARE).toList(), hits);
    }

    /** {@code first}, then the others that are not among them, up to k. */
    private List<Hit> firstThen(List<Hit> first, List<Hit> others) {
        List<Hit> chosen = new ArrayList<>(first);
        Set<Long> taken = new HashSet<>(first.stream().map(Hit::id).toList());
        for (Hit hit : others) {
            if (chosen.size() < k && taken.add(hit.id)) {
                chosen.add(hit);
            }
        }
        return chosen;
    }

    private static List<Passage> passages(List<Hit> hits, boolean withDistance) {
        List<Passage> passages = new ArrayList<>();
        for (Hit hit : hits) {
            String title = switch (hit.source) {
                case "LESSON" -> hit.title + " · Lecția";
                // A page of a whole textbook is not a page of the chapter's lesson: name the book, link no page.
                case "MANUAL" -> hit.title + " · " + hit.sourceName + ", pagina " + hit.bookPage;
                default -> hit.title;
            };
            boolean linked = !hit.source.equals("LESSON") && !hit.source.equals("MANUAL");
            passages.add(new Passage(passages.size() + 1, hit.code, title, linked ? hit.bookPage : 0, hit.id, hit.content,
                    withDistance ? hit.distance : null));
        }
        return passages;
    }
}
