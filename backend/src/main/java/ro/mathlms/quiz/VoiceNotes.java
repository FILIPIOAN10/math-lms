package ro.mathlms.quiz;

import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.audit.AuditText;
import ro.mathlms.common.AfterTransaction;
import ro.mathlms.storage.AudioUpload;
import ro.mathlms.storage.FileService;
import ro.mathlms.storage.StorageProperties;

import java.io.IOException;
import java.io.UncheckedIOException;

/**
 * The teacher's spoken comment on an answer to an OPEN question: recorded in the browser while grading, one per answer,
 * heard by the student once the grade is final. The file follows the row like a photo does: a rolled back request leaves
 * none behind, a replaced or deleted one goes only after the commit.
 */
@Service
public class VoiceNotes {

    private final QuizAttemptRepository attempts;
    private final QuizItemRepository items;
    private final ItemResponseRepository responses;
    private final FileService files;
    private final AuditLog auditLog;
    private final String dir;

    public VoiceNotes(QuizAttemptRepository attempts, QuizItemRepository items, ItemResponseRepository responses,
                      FileService files, AuditLog auditLog, StorageProperties storage) {
        this.attempts = attempts;
        this.items = items;
        this.responses = responses;
        this.files = files;
        this.auditLog = auditLog;
        this.dir = storage.teacherAudioDir();
    }

    @Transactional
    public void record(Long attemptId, Long itemId, MultipartFile file) {
        QuizAttempt attempt = waitingForGrade(attemptId);
        QuizItem item = items.findById(itemId).orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        if (item.getType() != QuizItemType.OPEN || !item.getQuiz().getId().equals(attempt.getQuiz().getId())) {
            throw InvalidQuizException.notInThisTest();
        }
        AudioUpload audio = AudioUpload.read(file);
        String stored;
        try {
            stored = files.uploadFile(dir, audio.content(), audio.kind().extension(), audio.kind().type().toString());
        } catch (IOException e) {
            throw new UncheckedIOException("Could not store the recording", e);
        }
        AfterTransaction.ifRolledBack(() -> deleteQuietly(stored));
        // An answer left blank gets a row to hold it, as when points are given to it.
        ItemResponse response = responses.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseGet(() -> new ItemResponse(attempt, item));
        String before = response.getTeacherAudioKey();
        response.commentAloud(stored);
        responses.save(response);
        if (before != null) {
            AfterTransaction.afterCommit(() -> deleteQuietly(before));
        }
        journal(attempt, item, before == null ? "comentariu vocal adăugat" : "comentariu vocal înlocuit");
    }

    @Transactional
    public void delete(Long attemptId, Long itemId) {
        QuizAttempt attempt = waitingForGrade(attemptId);
        ItemResponse response = responses.findByAttemptIdAndItemId(attemptId, itemId)
                .filter(r -> r.getTeacherAudioKey() != null).orElseThrow(() -> missing(itemId));
        String key = response.getTeacherAudioKey();
        response.commentAloud(null);
        responses.save(response);
        AfterTransaction.afterCommit(() -> deleteQuietly(key));
        journal(attempt, response.getItem(), "comentariu vocal șters");
    }

    /** For the teacher, in any state of the paper; the caller checked it is theirs. */
    @Transactional(readOnly = true)
    public Resource forTeacher(Long attemptId, Long itemId) {
        return load(itemId, responses.findByAttemptIdAndItemId(attemptId, itemId)
                .map(ItemResponse::getTeacherAudioKey).orElse(null));
    }

    /** For the student: their own paper, once its grade is final. Everything else is the 404 of a comment never made. */
    @Transactional(readOnly = true)
    public Resource forStudent(Long attemptId, Long itemId, String studentEmail) {
        return load(itemId, responses.findByAttemptIdAndItemId(attemptId, itemId)
                .filter(r -> r.getAttempt().getStudent().getEmail().equals(studentEmail))
                .map(ItemResponse::teacherAudioForStudent).orElse(null));
    }

    private Resource load(Long itemId, String key) {
        if (key == null) {
            throw missing(itemId);
        }
        try {
            return files.loadFile(dir, key);
        } catch (IOException e) {
            throw new UncheckedIOException("Nu am putut citi înregistrarea", e);
        }
    }

    private static QuizNotFoundException missing(Long itemId) {
        return new QuizNotFoundException("VoiceNote", itemId);
    }

    /** The paper with its row locked, like every other act of grading ({@link AttemptGradingService}). */
    private QuizAttempt waitingForGrade(Long attemptId) {
        QuizAttempt attempt = attempts.findByIdForUpdate(attemptId)
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
        AttemptGradingService.requireWaitingForGrade(attempt);
        return attempt;
    }

    private void journal(QuizAttempt attempt, QuizItem item, String what) {
        String number = QuestionNumbers.of(item, items.findByQuizIdOrderByPosition(attempt.getQuiz().getId()));
        auditLog.record(AuditEvent.of(AuditAction.ANSWER_GRADED, attempt.getId(),
                AuditText.question(attempt.getQuiz().getTitle(), number)).about(attempt.getStudent()).details(what));
    }

    private void deleteQuietly(String key) {
        try {
            files.deleteFile(dir, key);
        } catch (IOException ignored) {
            // A leftover file is not worth failing the request for.
        }
    }
}
