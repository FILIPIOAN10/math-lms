package ro.mathlms.enchapter;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.RoCount;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

/**
 * The questions under a chapter's lesson ({@code lesson_checks}, V143): the reader answers on the spot and sees why. No
 * points and nothing kept about them, so the right answer travels with the question. The teacher saves the whole list.
 */
@Service
public class LessonChecks {

    public static final int MAX_CHECKS = 10;

    public record LessonCheckDto(Long id, String question, List<String> options, int correctIndex, String explanation) {
    }

    public record CheckInput(@NotBlank @Size(max = 1000) String question,
                             @NotNull @Size(min = 2, max = 4) List<@NotBlank @Size(max = 300) String> options,
                             @Min(0) int correctIndex, @Size(max = 1000) String explanation) {

        @AssertTrue(message = "the right answer must be one of the options")
        boolean isCorrectOneOfThem() {
            return options == null || correctIndex < options.size();
        }
    }

    public record ChecksRequest(@NotNull @Size(max = MAX_CHECKS) List<@NotNull @Valid CheckInput> checks) {
    }

    private static final TypeReference<List<String>> TEXTS = new TypeReference<>() {
    };

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final EnChapterRepository chapters;
    private final AuditLog auditLog;

    public LessonChecks(JdbcTemplate jdbc, ObjectMapper json, EnChapterRepository chapters, AuditLog auditLog) {
        this.jdbc = jdbc;
        this.json = json;
        this.chapters = chapters;
        this.auditLog = auditLog;
    }

    /** In order; empty = none, or no such chapter. */
    public List<LessonCheckDto> of(Long chapterId) {
        return jdbc.query("SELECT id, question, options, correct_index, explanation FROM lesson_checks"
                        + " WHERE en_chapter_id = ? ORDER BY position",
                (rs, n) -> new LessonCheckDto(rs.getLong("id"), rs.getString("question"),
                        json.readValue(rs.getString("options"), TEXTS), rs.getInt("correct_index"),
                        rs.getString("explanation")), chapterId);
    }

    /** The whole list, in place of what was there. */
    @Transactional
    public List<LessonCheckDto> replace(Long chapterId, List<CheckInput> checks) {
        EnChapter chapter = chapters.findById(chapterId)
                .orElseThrow(() -> new EnChapterNotFoundException("EnChapter", chapterId));
        jdbc.update("DELETE FROM lesson_checks WHERE en_chapter_id = ?", chapterId);
        for (int i = 0; i < checks.size(); i++) {
            CheckInput check = checks.get(i);
            String explanation = check.explanation() == null || check.explanation().isBlank() ? null : check.explanation().strip();
            jdbc.update("INSERT INTO lesson_checks (en_chapter_id, position, question, options, correct_index, explanation)"
                            + " VALUES (?, ?, ?, ?::jsonb, ?, ?)", chapterId, i, check.question().strip(),
                    json.writeValueAsString(check.options().stream().map(String::strip).toList()), check.correctIndex(), explanation);
        }
        auditLog.record(AuditEvent.of(AuditAction.EN_CHECKS_UPDATED, chapterId, chapter.getCode() + " " + chapter.getTitle())
                .details(RoCount.of(checks.size(), "întrebare", "întrebări")));
        return of(chapterId);
    }
}
