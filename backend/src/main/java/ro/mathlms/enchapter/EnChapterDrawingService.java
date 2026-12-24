package ro.mathlms.enchapter;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The drawings of the written-out book pages, for the teacher who decides which of them students see (V126). The check
 * at import approves the ones it could match with the book; the others wait here, next to their book page.
 */
@Service
public class EnChapterDrawingService {

    public enum DrawingStatus { PENDING, APPROVED, REJECTED }

    /**
     * {@code page}: the place of its photo in the chapter; {@code bookPage}: the number printed on it (null when the
     * transcript saw none); {@code number}: which figure of that page. {@code decidedAt}: the last time a person decided
     * about it, null when only the check has; on a PENDING one it was about an earlier picture, changed since.
     * {@code decidedBy} is null too once that account is gone.
     */
    public record DrawingDto(Long id, Long photoId, int page, Integer bookPage, int number, String description,
                             DrawingStatus status, Instant decidedAt, String decidedBy) {
    }

    public record ChapterDrawingsDto(Long chapterId, String code, String title, List<DrawingDto> drawings) {
    }

    private final JdbcTemplate jdbc;
    private final EnChapterRepository chapterRepository;
    private final AuditLog auditLog;

    public EnChapterDrawingService(JdbcTemplate jdbc, EnChapterRepository chapterRepository, AuditLog auditLog) {
        this.jdbc = jdbc;
        this.chapterRepository = chapterRepository;
        this.auditLog = auditLog;
    }

    private static final String DRAWINGS = "SELECT c.id AS chapter_id, c.code, c.title, d.id, d.photo_id, p.position, "
            + "l.book_page, d.number, d.description, d.status, d.decided_at, u.full_name FROM en_photo_drawings d "
            + "JOIN en_chapter_photos p ON p.id = d.photo_id JOIN en_chapters c ON c.id = p.chapter_id "
            + "LEFT JOIN en_photo_lessons l ON l.photo_id = p.id LEFT JOIN users u ON u.id = d.decided_by ";

    private static DrawingDto drawing(ResultSet rs) throws SQLException {
        OffsetDateTime decidedAt = rs.getObject("decided_at", OffsetDateTime.class);
        return new DrawingDto(rs.getLong("id"), rs.getLong("photo_id"), rs.getInt("position"),
                rs.getObject("book_page", Integer.class), rs.getInt("number"), rs.getString("description"),
                DrawingStatus.valueOf(rs.getString("status")), decidedAt == null ? null : decidedAt.toInstant(),
                rs.getString("full_name"));
    }

    /** Every drawing, decided or not, by chapter (algebra, then geometry) and then as in the book; no picture bytes. */
    @Transactional(readOnly = true)
    public List<ChapterDrawingsDto> chapters() {
        Map<Long, ChapterDrawingsDto> chapters = new LinkedHashMap<>();
        jdbc.query(DRAWINGS + "ORDER BY c.area, c.position, c.id, p.position, p.id, d.number", rs -> {
            long chapterId = rs.getLong("chapter_id");
            if (!chapters.containsKey(chapterId)) {
                chapters.put(chapterId, new ChapterDrawingsDto(chapterId, rs.getString("code"), rs.getString("title"),
                        new ArrayList<>()));
            }
            chapters.get(chapterId).drawings().add(drawing(rs));
        });
        return List.copyOf(chapters.values());
    }

    /**
     * The teacher's word on one drawing: it is in (or out of) the lesson at once, for whoever opens the chapter next. A
     * drawing the import replaced meanwhile has another id, so an answer about the old picture changes nothing (a 404).
     */
    @Transactional
    public DrawingDto decide(Long chapterId, Long drawingId, boolean approved, Long teacherId) {
        EnChapter chapter = chapterRepository.findById(chapterId)
                .orElseThrow(() -> new EnChapterNotFoundException("chapter", chapterId));
        int changed = jdbc.update("UPDATE en_photo_drawings d SET status = ?, decided_by = ?, decided_at = now() "
                        + "FROM en_chapter_photos p WHERE p.id = d.photo_id AND d.id = ? AND p.chapter_id = ?",
                (approved ? DrawingStatus.APPROVED : DrawingStatus.REJECTED).name(), teacherId, drawingId, chapterId);
        if (changed == 0) {
            throw new EnChapterNotFoundException("drawing", drawingId);
        }
        DrawingDto decided = jdbc.queryForObject(DRAWINGS + "WHERE d.id = ?", (rs, i) -> drawing(rs), drawingId);
        auditLog.record(AuditEvent.of(approved ? AuditAction.EN_DRAWING_APPROVED : AuditAction.EN_DRAWING_REJECTED,
                chapterId, chapter.getCode() + " · " + chapter.getTitle()).details(where(decided)));
        return decided;
    }

    /** "Pagina 144 din carte, figura 2: Triunghiul ABC", so the journal says which drawing it was, as its screen does. */
    private static String where(DrawingDto drawing) {
        String page = drawing.bookPage() == null ? "Poza " + drawing.page() + " a capitolului"
                : "Pagina " + drawing.bookPage() + " din carte";
        return page + ", figura " + drawing.number()
                + (drawing.description().isBlank() ? "" : ": " + drawing.description().strip());
    }
}
