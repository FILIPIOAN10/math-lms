package ro.mathlms.lessonflow;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.common.AiQueue;
import ro.mathlms.enchapter.LessonApproved;
import ro.mathlms.ingest.ExtractionException;
import ro.mathlms.lessonflow.LessonMaterial.Chapter;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * „Scrie lecția cu AI" on a chapter's page: starts the flow ({@link LessonGraph}), sends the teacher's remarks back to
 * it, lets a stopped run go on. The model works for minutes, so the runs wait in a queue ({@code lesson_runs}) for
 * {@link LessonFlowWorker}; one run per chapter.
 */
@Service
public class LessonFlowService implements AiQueue {

    private static final Logger log = LoggerFactory.getLogger(LessonFlowService.class);

    static final int MAX_REMARKS = 4000;
    static final String INTERRUPTED = "Serverul a repornit în timp ce se scria lecția. Apasă „Continuă”: pașii făcuți rămân.";
    static final String FAILED = "Lecția nu a putut fi scrisă până la capăt. Apasă „Continuă” ca să încerci din nou.";
    static final String AT_WORK = "Lecția se scrie deja.";
    static final String CORRECTED = "Textul lecției e corectat de tine: o lecție nouă l-ar înlocui.";
    static final String NO_SOURCES = "Capitolul nu are din ce scrie lecția: nu are pagini de carte citite, exemple sau rezumat.";
    static final String NOT_WAITING = "Lecția nu așteaptă observații. Reîncarcă pagina.";
    static final String NOT_STOPPED = "Lecția nu s-a oprit. Reîncarcă pagina.";

    /**
     * {@code enabled}: this page may have its lesson written here. {@code status}: null (never), QUEUED, RUNNING,
     * WAITING (for the teacher), DONE or FAILED, with {@code error}. {@code step}: write, check or save.
     */
    public record LessonRunDto(boolean enabled, String status, String step, String error) {
    }

    private final JdbcTemplate jdbc;
    private final LessonStore store;
    private final LessonGraph graph;
    private final LessonFlowProperties properties;
    private final AuditLog auditLog;
    private final Instant started;

    LessonFlowService(JdbcTemplate jdbc, LessonStore store, LessonGraph graph, LessonFlowProperties properties,
                      AuditLog auditLog, Clock clock) {
        this.jdbc = jdbc;
        this.store = store;
        this.graph = graph;
        this.properties = properties;
        this.auditLog = auditLog;
        this.started = clock.instant();
    }

    @Transactional(readOnly = true)
    public LessonRunDto run(long chapterId) {
        if (!properties.enabled() || store.chapter(chapterId).isEmpty()) {
            return new LessonRunDto(false, null, null, null);
        }
        return jdbc.query("SELECT status, next_node_id, error FROM lesson_runs WHERE chapter_id = ?",
                        (rs, i) -> new LessonRunDto(true, rs.getString(1),
                                Objects.requireNonNullElse(rs.getString(2), LessonGraph.WRITE), rs.getString(3)), chapterId)
                .stream().findFirst().orElse(new LessonRunDto(true, null, null, null));
    }

    /** A new lesson from the sources. The old one stays as it is until the new one is checked and saved. */
    @Transactional
    public void start(long chapterId) {
        Chapter chapter = editable(chapterId);
        if (store.material(chapter).sources().isEmpty()) {
            throw conflict(NO_SOURCES);
        }
        int queued = jdbc.update("""
                INSERT INTO lesson_runs (chapter_id, status) VALUES (?, 'QUEUED')
                ON CONFLICT (chapter_id) DO UPDATE SET status = 'QUEUED', error = NULL, remarks = NULL,
                    checkpoint_id = NULL, state = NULL, node_id = NULL, next_node_id = NULL, created_at = now(),
                    updated_at = now()
                WHERE lesson_runs.status NOT IN ('QUEUED', 'RUNNING')""", chapterId);
        if (queued == 0) {
            throw conflict(AT_WORK);
        }
        record(chapter);
    }

    /** The teacher read the draft and wants something changed: the model corrects it, then it is checked again. */
    @Transactional
    public void askForChanges(long chapterId, String remarks) {
        Chapter chapter = editable(chapterId);
        String text = remarks == null ? "" : remarks.strip();
        if (text.isEmpty() || text.length() > MAX_REMARKS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Scrie ce e de schimbat, în cel mult " + MAX_REMARKS + " de caractere.");
        }
        if (jdbc.update("UPDATE lesson_runs SET status = 'QUEUED', remarks = ?, updated_at = now() "
                + "WHERE chapter_id = ? AND status = 'WAITING'", text, chapterId) == 0) {
            throw conflict(NOT_WAITING);
        }
        record(chapter);
    }

    /** A run stopped by an error or a restart, from the step that did not finish. */
    @Transactional
    public void goOn(long chapterId) {
        Chapter chapter = editable(chapterId);
        if (jdbc.update("UPDATE lesson_runs SET status = 'QUEUED', error = NULL, updated_at = now() "
                + "WHERE chapter_id = ? AND status = 'FAILED'", chapterId) == 0) {
            throw conflict(NOT_STOPPED);
        }
        record(chapter);
    }

    private Chapter editable(long chapterId) {
        if (!properties.enabled()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        Chapter chapter = store.chapter(chapterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, LessonGraph.NO_CHAPTER));
        if (store.editedByTeacher(chapterId)) {
            throw conflict(CORRECTED);
        }
        return chapter;
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    private void record(Chapter chapter) {
        auditLog.record(AuditEvent.of(AuditAction.EN_LESSON_REQUESTED, chapter.id(), chapter.code() + " · " + chapter.title()));
    }

    /**
     * The teacher approved the draft the flow was waiting with: the flow reaches its end. Outside any transaction: the
     * graph writes its checkpoint on its own, and the approval is already committed.
     */
    @TransactionalEventListener
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void approved(LessonApproved event) {
        if (jdbc.update("UPDATE lesson_runs SET status = 'DONE', updated_at = now() WHERE chapter_id = ? "
                + "AND status = 'WAITING'", event.chapterId()) > 0) {
            graph.resume(event.chapterId(), Map.of(LessonState.REMARKS, ""));
        }
    }

    @Override
    public int recoverStuck() {
        // Only this process runs them, so whatever was running before it started was cut off.
        return jdbc.update("UPDATE lesson_runs SET status = 'FAILED', error = ?, updated_at = now() "
                + "WHERE status = 'RUNNING' AND updated_at < ?", INTERRUPTED, Timestamp.from(started));
    }

    private record Claimed(long chapterId, String remarks, String nextStep) {
    }

    @Override
    public boolean processNext() {
        List<Claimed> claimed = jdbc.query("""
                UPDATE lesson_runs SET status = 'RUNNING', updated_at = now() WHERE chapter_id = (
                    SELECT chapter_id FROM lesson_runs WHERE status = 'QUEUED' ORDER BY updated_at LIMIT 1
                    FOR UPDATE SKIP LOCKED)
                RETURNING chapter_id, remarks, next_node_id""",
                (rs, i) -> new Claimed(rs.getLong(1), rs.getString(2), rs.getString(3)));
        if (claimed.isEmpty()) {
            return false;
        }
        Claimed run = claimed.getFirst();
        try {
            if (run.nextStep() == null) {
                graph.start(run.chapterId());
            } else {
                boolean askedForChanges = LessonGraph.TEACHER.equals(run.nextStep()) && run.remarks() != null;
                graph.resume(run.chapterId(), askedForChanges ? Map.of(LessonState.REMARKS, run.remarks()) : Map.of());
            }
            finish(run.chapterId(), "WAITING", null);
        } catch (RuntimeException e) {
            String reason = reason(e);
            log.warn("Lesson of chapter {} stopped: {}", run.chapterId(), reason, e);
            finish(run.chapterId(), "FAILED", reason);
        }
        return true;
    }

    private void finish(long chapterId, String status, String error) {
        jdbc.update("UPDATE lesson_runs SET status = ?, error = ?, remarks = CASE WHEN ? = 'FAILED' THEN remarks END, "
                + "updated_at = now() WHERE chapter_id = ? AND status = 'RUNNING'", status, error, status, chapterId);
    }

    /** The graph wraps what a step throws; only messages written for the teacher are shown. */
    private static String reason(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof LessonFlowException || cause instanceof ExtractionException) {
                return cause.getMessage();
            }
        }
        return FAILED;
    }
}
