package ro.mathlms.lessonflow;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.DigestUtils;
import ro.mathlms.lessonflow.LessonCheck.Colour;
import ro.mathlms.lessonflow.LessonCheck.Finding;
import ro.mathlms.lessonflow.LessonMaterial.Chapter;
import ro.mathlms.lessonflow.LessonMaterial.Source;
import ro.mathlms.tutor.LessonIndexTrigger;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Reads what a chapter's lesson is written from, and saves the lesson as a draft on the chapter's page (V78). */
@Repository
class LessonStore {

    /** The chapter itself and every section under it. */
    private static final String TREE = "WITH RECURSIVE down(id) AS (SELECT ?::bigint UNION "
            + "SELECT c.id FROM en_chapters c JOIN down ON c.parent_id = down.id) ";
    private static final int MAX_MODEL = 60;

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final LessonIndexTrigger lessonIndex;

    LessonStore(JdbcTemplate jdbc, TransactionTemplate tx, LessonIndexTrigger lessonIndex) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.lessonIndex = lessonIndex;
    }

    /** An EN chapter, never a section of one. */
    Optional<Chapter> chapter(long id) {
        return jdbc.query("SELECT id, code, title FROM en_chapters WHERE id = ? AND parent_id IS NULL",
                (rs, i) -> new Chapter(rs.getLong(1), rs.getString(2), rs.getString(3)), id).stream().findFirst();
    }

    boolean editedByTeacher(long chapterId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM en_chapter_lessons "
                + "WHERE chapter_id = ? AND edited_by_teacher)", Boolean.class, chapterId));
    }

    LessonMaterial material(Chapter chapter) {
        List<Source> sources = new ArrayList<>(jdbc.query("SELECT notes FROM en_chapters WHERE id = ? AND btrim(notes) <> ''",
                (rs, i) -> new Source("NOTE-" + chapter.id(), "NOTES", "Rezumatul profesorului (memorator)",
                        rs.getString(1).strip()), chapter.id()));
        // The passages of a lesson already approved (LESSON) are left out: a lesson must not become its own source.
        sources.addAll(jdbc.query(TREE + "SELECT id, source, kind, source_name, book_page, content FROM tutor_chunks "
                + "WHERE chapter_id IN (SELECT id FROM down) AND source <> 'LESSON' "
                + "ORDER BY CASE source WHEN 'PHOTO' THEN 0 ELSE 1 END, source_name, book_page, position, id", (rs, i) -> {
            boolean manual = "MANUAL".equals(rs.getString("source"));
            String where = (manual ? rs.getString("source_name") : "Culegere EN") + ", pagina " + rs.getInt("book_page");
            return new Source((manual ? "MAN-" : "EN-") + rs.getLong("id"), manual ? "MANUAL" : "EN",
                    where + ("EXAMPLE".equals(rs.getString("kind")) ? " (exemplu rezolvat)" : ""),
                    rs.getString("content").strip());
        }, chapter.id()));
        sources.addAll(jdbc.query(TREE + "SELECT id, statement, solution FROM en_chapter_examples "
                + "WHERE chapter_id IN (SELECT id FROM down) ORDER BY position, id", (rs, i) ->
                new Source("EX-" + rs.getLong("id"), "EXAMPLE", "Model rezolvat de pe pagina capitolului",
                        "Enunț: " + rs.getString("statement").strip() + "\n\nRezolvare: "
                                + rs.getString("solution").strip()), chapter.id()));
        return new LessonMaterial(chapter, sources, jdbc.query("SELECT id, code, title FROM en_chapters "
                + "WHERE parent_id IS NULL ORDER BY position, id",
                (rs, i) -> new Chapter(rs.getLong(1), rs.getString(2), rs.getString(3))));
    }

    /**
     * A new draft in place of the old lesson. The chapter is hidden from students and the old approval is gone: both
     * were for the text the teacher read. {@code false}, with nothing changed, when the teacher has corrected the text
     * meanwhile: that one is theirs.
     */
    boolean save(LessonMaterial material, Lesson lesson, List<Finding> findings, String model) {
        List<ObjectNode> claims = claims(lesson, findings);
        Set<String> cited = lesson.claims().stream().flatMap(c -> c.sourceIds().stream()).collect(Collectors.toSet());
        ArrayNode sources = ModelJson.JSON.createArrayNode();
        material.sources().stream().filter(s -> cited.contains(s.id())).forEach(s -> sources.addPOJO(s));
        int red = count(findings, Colour.RED);
        String markdown = lesson.markdown();
        return Boolean.TRUE.equals(tx.execute(status -> {
            int saved = jdbc.update("""
                    INSERT INTO en_chapter_lessons (chapter_id, markdown, claims_json, sources_json, status, red_count,
                        yellow_count, edited_by_teacher, generated_md5, model, approved_by, approved_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, FALSE, ?, ?, NULL, NULL, now())
                    ON CONFLICT (chapter_id) DO UPDATE SET markdown = EXCLUDED.markdown,
                        claims_json = EXCLUDED.claims_json, sources_json = EXCLUDED.sources_json,
                        status = EXCLUDED.status, red_count = EXCLUDED.red_count, yellow_count = EXCLUDED.yellow_count,
                        generated_md5 = EXCLUDED.generated_md5, model = EXCLUDED.model, approved_by = NULL,
                        approved_at = NULL, updated_at = now()
                    WHERE NOT en_chapter_lessons.edited_by_teacher""", material.chapter().id(), markdown,
                    ModelJson.JSON.writeValueAsString(claims), ModelJson.JSON.writeValueAsString(sources),
                    red > 0 ? "flagged" : "draft", red, count(findings, Colour.YELLOW),
                    DigestUtils.md5DigestAsHex(markdown.getBytes(StandardCharsets.UTF_8)),
                    model.length() > MAX_MODEL ? model.substring(0, MAX_MODEL) : model);
            if (saved > 0) {
                jdbc.update("UPDATE en_chapters SET lesson_published = FALSE WHERE id = ?", material.chapter().id());
                lessonIndex.lessonsChanged(); // the lesson it replaces may have been in the tutor's search
            }
            return saved > 0;
        }));
    }

    static int count(List<Finding> findings, Colour colour) {
        return (int) findings.stream().filter(f -> f.colour() == colour).count();
    }

    /** As the teacher's page reads them: what the lesson lacks first, then every claim in reading order. */
    private static List<ObjectNode> claims(Lesson lesson, List<Finding> findings) {
        Map<String, Lesson.Claim> byId = lesson.claims().stream()
                .collect(Collectors.toMap(Lesson.Claim::id, Function.identity()));
        return findings.stream().map(finding -> {
            Lesson.Claim claim = byId.get(finding.id());
            String where = claim != null ? claim.where()
                    : finding.id().startsWith("cover.") ? "Ce lipsește din lecție" : "Ce trebuie să știi înainte";
            ObjectNode out = ModelJson.JSON.createObjectNode().put("id", finding.id()).put("where", where)
                    .put("text", claim == null ? "" : claim.text()).put("colour", finding.colour().label());
            finding.reasons().forEach(out.putArray("reasons")::add);
            ArrayNode sourceIds = out.putArray("sourceIds");
            if (claim != null) {
                claim.sourceIds().forEach(sourceIds::add);
            }
            return out;
        }).toList();
    }
}
