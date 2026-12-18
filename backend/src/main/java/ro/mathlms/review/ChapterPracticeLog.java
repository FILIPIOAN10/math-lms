package ro.mathlms.review;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The answers checked on the chapter practice page, kept for a few hours (V121): the study plan ticks a practice or a
 * mini test only when they back it (audit L5), since the page counts its right answers in the browser.
 */
@Component
public class ChapterPracticeLog {

    private static final Logger log = LoggerFactory.getLogger(ChapterPracticeLog.class);

    /** How far back a tick's answers may go: one visit to the practice page, with room to spare. */
    static final Duration VISIT = Duration.ofHours(3);

    /** One checked answer, as the plan's checks read it. */
    public record Answer(long itemId, boolean correct) {
    }

    /** One answer still kept, for the GDPR export: the chapter's code, whether it was right, and when. */
    public record Kept(String chapterCode, boolean correct, Instant answeredAt) {
    }

    private final JdbcTemplate jdbc;
    private final Clock clock;

    public ChapterPracticeLog(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** An answer just checked on the practice page. */
    void record(long studentId, long chapterId, long itemId, boolean correct) {
        jdbc.update("""
                insert into chapter_practice_answers (student_id, chapter_id, item_id, correct, answered_at)
                values (?, ?, ?, ?, ?)""", studentId, chapterId, itemId, correct, Timestamp.from(clock.instant()));
    }

    /** The student's answers in the chapter during the last {@link #VISIT}, newest first. */
    List<Answer> lately(long studentId, long chapterId) {
        return jdbc.query("""
                select item_id, correct from chapter_practice_answers
                where student_id = ? and chapter_id = ? and answered_at >= ?
                order by answered_at desc, id desc""",
                (rs, n) -> new Answer(rs.getLong("item_id"), rs.getBoolean("correct")),
                studentId, chapterId, Timestamp.from(clock.instant().minus(VISIT)));
    }

    /** Every answer still kept, oldest first (the GDPR export). */
    @Transactional(readOnly = true)
    public List<Kept> of(long studentId) {
        return jdbc.query("""
                select c.code, a.correct, a.answered_at from chapter_practice_answers a
                join en_chapters c on c.id = a.chapter_id
                where a.student_id = ? order by a.answered_at, a.id""",
                (rs, n) -> new Kept(rs.getString("code"), rs.getBoolean("correct"),
                        rs.getTimestamp("answered_at").toInstant()),
                studentId);
    }

    /** Erasure: the account row stays as a tombstone, so nothing cascades. */
    @Transactional
    public void eraseStudent(long studentId) {
        jdbc.update("delete from chapter_practice_answers where student_id = ?", studentId);
    }

    /** Nightly: an answer older than a visit backs no tick any more, so it goes. */
    @Scheduled(cron = "${app.practice-log.purge-cron:0 50 4 * * *}")
    public void purge() {
        try {
            int deleted = jdbc.update("delete from chapter_practice_answers where answered_at < ?",
                    Timestamp.from(clock.instant().minus(VISIT)));
            if (deleted > 0) {
                log.info("Deleted {} chapter practice answers older than {}", deleted, VISIT);
            }
        } catch (Exception e) {
            log.error("Chapter practice answers cleanup failed", e); // never let a bad run kill the scheduler thread
        }
    }
}
