package ro.mathlms.quiz;

import ro.mathlms.storage.StorageProperties;
import ro.mathlms.common.AfterTransaction;
import ro.mathlms.messaging.AttemptConversations;
import org.springframework.stereotype.Component;
import ro.mathlms.storage.FileService;

import java.io.IOException;
import java.util.Collection;
import java.util.List;
import java.util.Objects;

/**
 * The attempts a student started and never handed in, on a test that is going away. They hold no grade, and a student
 * cannot finish them once the test is unpublished (a draft is not takeable), so deleting the test takes them along:
 * their answers, requirement points, photo rows and - once the deletion is committed - the photo files.
 */
@Component
class UnfinishedAttempts {

    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final FileService fileService;
    private final AttemptConversations conversations;
    private final String quizPhotosDir;
    private final String teacherAudioDir;

    UnfinishedAttempts(QuizAttemptRepository attemptRepository, ItemResponseRepository responseRepository,
                       FileService fileService, AttemptConversations conversations,
                       StorageProperties storage) {
        this.conversations = conversations;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.fileService = fileService;
        this.quizPhotosDir = storage.quizPhotosDir();
        this.teacherAudioDir = storage.teacherAudioDir();
    }

    /** Deletes this quiz's in-progress attempts; returns how many there were. Call inside the deleting transaction. */
    int discard(Long quizId) {
        return deleteWithAnswers(attemptRepository.findByQuizIdAndStatus(quizId, QuizAttemptStatus.IN_PROGRESS));
    }

    /**
     * „Șterge și notele": this quiz's handed-in attempts too (grades, answers, photos; AI grade proposals go with them
     * in the database). Only when the teacher asked for it explicitly; returns how many there were.
     */
    int discardHandedIn(Long quizId) {
        return deleteWithAnswers(attemptRepository.findByQuizId(quizId).stream()
                .filter(a -> a.getStatus() != QuizAttemptStatus.IN_PROGRESS).toList());
    }

    /** Every paper of these students, on any test: made-up students leave nothing behind. */
    void discardOf(Collection<Long> studentIds) {
        deleteWithAnswers(attemptRepository.findByStudentIdsFetchQuiz(studentIds));
    }

    private int deleteWithAnswers(List<QuizAttempt> attempts) {
        for (QuizAttempt attempt : attempts) {
            List<ItemResponse> responses = responseRepository.findByAttemptId(attempt.getId());
            List<String> files = responses.stream()
                    .flatMap(r -> r.getPhotos().stream())
                    .map(ResponsePhoto::getImageKey)
                    .toList();
            List<String> recordings = responses.stream().map(ItemResponse::getTeacherAudioKey).filter(Objects::nonNull).toList();
            responseRepository.deleteAll(responses); // photos and requirement points go with each response
            files.forEach(key -> deleteFileAfterCommit(quizPhotosDir, key));
            recordings.forEach(key -> deleteFileAfterCommit(teacherAudioDir, key));
        }
        // A question asked on one of these papers stays with the teacher, in their general conversation.
        conversations.keepWithoutAttempts(attempts.stream().map(QuizAttempt::getId).toList());
        attemptRepository.deleteAll(attempts);
        return attempts.size();
    }

    /** A rollback keeps the rows - and so their files. */
    private void deleteFileAfterCommit(String dir, String key) {
        AfterTransaction.afterCommit(() -> deleteQuietly(dir, key));
    }

    private void deleteQuietly(String dir, String key) {
        try {
            fileService.deleteFile(dir, key);
        } catch (IOException ignored) {
            // A leftover file is not worth failing the deletion for.
        }
    }
}
