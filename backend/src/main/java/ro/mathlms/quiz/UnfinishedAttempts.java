package ro.mathlms.quiz;

import ro.mathlms.common.AfterTransaction;
import ro.mathlms.messaging.AttemptConversations;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import ro.mathlms.storage.FileService;

import java.io.IOException;
import java.util.List;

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

    UnfinishedAttempts(QuizAttemptRepository attemptRepository, ItemResponseRepository responseRepository,
                       FileService fileService, AttemptConversations conversations,
                       @Value("${app.storage.quiz-photos-dir}") String quizPhotosDir) {
        this.conversations = conversations;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.fileService = fileService;
        this.quizPhotosDir = quizPhotosDir;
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

    private int deleteWithAnswers(List<QuizAttempt> attempts) {
        for (QuizAttempt attempt : attempts) {
            List<ItemResponse> responses = responseRepository.findByAttemptId(attempt.getId());
            List<String> files = responses.stream()
                    .flatMap(r -> r.getPhotos().stream())
                    .map(ResponsePhoto::getImageKey)
                    .toList();
            responseRepository.deleteAll(responses); // photos and requirement points go with each response
            files.forEach(this::deleteFileAfterCommit);
        }
        // A question asked on one of these papers stays with the teacher, in their general conversation.
        conversations.keepWithoutAttempts(attempts.stream().map(QuizAttempt::getId).toList());
        attemptRepository.deleteAll(attempts);
        return attempts.size();
    }

    /** A rollback keeps the rows - and so their files. */
    private void deleteFileAfterCommit(String key) {
        AfterTransaction.afterCommit(() -> deleteQuietly(key));
    }

    private void deleteQuietly(String key) {
        try {
            fileService.deleteImage(quizPhotosDir, key);
        } catch (IOException ignored) {
            // A leftover file is not worth failing the deletion for.
        }
    }
}
