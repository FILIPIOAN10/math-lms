package ro.mathlms.tutor;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.ingest.TextEmbedder;
import ro.mathlms.tutor.TutorClient.IndexReport;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Every chapter lesson that is approved AND shown to students, cut into passages and embedded as LESSON rows of
 * {@code tutor_chunks} (V79), where the tutor's search prefers them to the raw book pages. A lesson taken back leaves the
 * index first, before anything is embedded, so it goes even while Google does not answer. Only new or changed passages
 * are embedded. The Python twin is {@code tutor.lesson_index}: either may run over the other's rows.
 */
@Component
public class LessonIndexer {

    private static final Pattern LAST_PART_OF_CODE = Pattern.compile("(S[0-9]+|P[0-9]+)$");

    private record Lesson(long chapterId, String code, String markdown) {
        String sourceName() {
            return code + " (lecție aprobată)";
        }
    }

    /** A passage and its place in the lesson, 1-based. */
    private record Passage(String text, int position) {
    }

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final TextEmbedder embedder;

    public LessonIndexer(JdbcTemplate jdbc, TransactionTemplate transaction, TextEmbedder embedder) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.embedder = embedder;
    }

    /** One run at a time: two approvals in a row must not embed the same lesson twice. */
    public synchronized IndexReport run() {
        List<Lesson> lessons = jdbc.query("""
                        SELECT c.id, c.code, l.markdown FROM en_chapter_lessons l JOIN en_chapters c ON c.id = l.chapter_id
                        WHERE l.status = 'approved' AND c.lesson_published ORDER BY c.position, c.id""",
                (rs, i) -> new Lesson(rs.getLong("id"), rs.getString("code"), rs.getString("markdown")));
        String[] names = lessons.stream().map(Lesson::sourceName).toArray(String[]::new);
        int removed = jdbc.update("DELETE FROM tutor_chunks WHERE source = 'LESSON' AND NOT (source_name = ANY (?))",
                (Object) names);
        int inserted = 0;
        int unchanged = 0;
        for (Lesson lesson : lessons) {
            IndexReport report = index(lesson);
            inserted += report.inserted();
            unchanged += report.unchanged();
            removed += report.removed();
        }
        return new IndexReport(inserted, unchanged, removed);
    }

    private IndexReport index(Lesson lesson) {
        Map<String, Passage> wanted = new LinkedHashMap<>();  // by hash: a passage that repeats is stored once
        List<String> passages = PassageText.lessonPassages(lesson.markdown());
        for (int i = 0; i < passages.size(); i++) {
            wanted.put(PassageText.hash(passages.get(i)), new Passage(passages.get(i), i + 1));
        }
        Map<String, Long> kept = new HashMap<>();
        List<Object[]> stale = new ArrayList<>();
        jdbc.query("""
                SELECT id, chapter_id, content_hash, embedded_with FROM tutor_chunks
                WHERE source = 'LESSON' AND source_name = ?""", rs -> {
            String hash = rs.getString("content_hash");
            if (rs.getLong("chapter_id") == lesson.chapterId() && wanted.containsKey(hash)
                    && embedder.model().equals(rs.getString("embedded_with"))) {
                kept.put(hash, rs.getLong("id"));
            } else {
                stale.add(new Object[]{rs.getLong("id")});
            }
        }, lesson.sourceName());

        List<String> fresh = wanted.keySet().stream().filter(hash -> !kept.containsKey(hash)).toList();
        String breadcrumb = fresh.isEmpty() ? "" : breadcrumb(lesson.code());
        List<String> vectors = Vectors.of(embedder, fresh.stream()
                .map(hash -> breadcrumb + "\n\n" + PassageText.withoutFigureLinks(wanted.get(hash).text())).toList());

        transaction.executeWithoutResult(status -> {
            jdbc.batchUpdate("DELETE FROM tutor_chunks WHERE id = ?", stale);
            kept.forEach((hash, id) -> jdbc.update("UPDATE tutor_chunks SET position = ? WHERE id = ?",
                    wanted.get(hash).position(), id));
            for (int i = 0; i < fresh.size(); i++) {
                Passage passage = wanted.get(fresh.get(i));
                jdbc.update("""
                                INSERT INTO tutor_chunks (chapter_id, kind, position, content, content_hash, embedded_with,
                                                          embedding, source, source_name, book_page)
                                VALUES (?, 'THEORY', ?, ?, ?, ?, ?::vector, 'LESSON', ?, 0)
                                ON CONFLICT (chapter_id, content_hash) DO NOTHING""",
                        lesson.chapterId(), passage.position(), passage.text(), fresh.get(i), embedder.model(),
                        vectors.get(i), lesson.sourceName());
            }
        });
        return new IndexReport(fresh.size(), kept.size(), stale.size());
    }

    /** The titles down to the chapter ("Mulțimea numerelor naturale > Operații" for AIS2), embedded with each passage. */
    private String breadcrumb(String code) {
        List<String> titles = new ArrayList<>();
        for (String part = code; ; ) {
            titles.addAll(0, jdbc.queryForList("SELECT title FROM en_chapters WHERE code = ?", String.class, part));
            String shorter = LAST_PART_OF_CODE.matcher(part).replaceFirst("");
            if (shorter.equals(part)) {
                return String.join(" > ", titles);
            }
            part = shorter;
        }
    }
}
