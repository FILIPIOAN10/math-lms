package ro.mathlms.glossary;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.enchapter.EnChapterRepository;

import java.util.List;

/** The dictionary of terms ({@code glossary_terms}, V144): the same for everyone, nothing about anyone. */
@Service
public class Glossary {

    /** {@code chapterId}/{@code chapterCode}: the EN chapter that teaches it; null = none. */
    public record TermDto(Long id, String term, String definition, Long chapterId, String chapterCode) {
    }

    public record TermRequest(@NotBlank @Size(min = 2, max = 80) String term,
                              @NotBlank @Size(max = 1000) String definition, Long chapterId) {
    }

    private final JdbcTemplate jdbc;
    private final EnChapterRepository chapters;
    private final AuditLog auditLog;

    public Glossary(JdbcTemplate jdbc, EnChapterRepository chapters, AuditLog auditLog) {
        this.jdbc = jdbc;
        this.chapters = chapters;
        this.auditLog = auditLog;
    }

    /** Every term; the page puts them in the order of the Romanian alphabet. */
    public List<TermDto> all() {
        return jdbc.query("""
                SELECT t.id, t.term, t.definition, t.en_chapter_id, c.code
                  FROM glossary_terms t LEFT JOIN en_chapters c ON c.id = t.en_chapter_id
                 ORDER BY lower(t.term)""",
                (rs, n) -> new TermDto(rs.getLong("id"), rs.getString("term"), rs.getString("definition"),
                        rs.getObject("en_chapter_id", Long.class), rs.getString("code")));
    }

    @Transactional
    public void add(TermRequest request) {
        String term = check(request);
        try {
            jdbc.update("INSERT INTO glossary_terms (term, definition, en_chapter_id) VALUES (?, ?, ?)",
                    term, request.definition().strip(), request.chapterId());
        } catch (DuplicateKeyException e) {
            throw GlossaryException.exists(term);
        }
        record(term, "adăugat");
    }

    @Transactional
    public void change(Long id, TermRequest request) {
        String term = check(request);
        try {
            if (jdbc.update("UPDATE glossary_terms SET term = ?, definition = ?, en_chapter_id = ? WHERE id = ?",
                    term, request.definition().strip(), request.chapterId(), id) == 0) {
                throw GlossaryException.notFound();
            }
        } catch (DuplicateKeyException e) {
            throw GlossaryException.exists(term);
        }
        record(term, "schimbat");
    }

    @Transactional
    public void remove(Long id) {
        List<String> removed = jdbc.queryForList("DELETE FROM glossary_terms WHERE id = ? RETURNING term", String.class, id);
        if (removed.isEmpty()) {
            throw GlossaryException.notFound();
        }
        record(removed.getFirst(), "șters");
    }

    /** The term as it is kept: one space between its words. */
    private String check(TermRequest request) {
        if (request.chapterId() != null && !chapters.existsById(request.chapterId())) {
            throw GlossaryException.noChapter();
        }
        return request.term().strip().replaceAll("\\s+", " ");
    }

    private void record(String term, String what) {
        auditLog.record(AuditEvent.of(AuditAction.GLOSSARY_CHANGED, null, term).details(what));
    }
}
