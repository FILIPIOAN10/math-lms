package ro.mathlms.quiz;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.storage.StorageProperties;

/** What {@code quiz} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class QuizPersonalData {

    @Bean
    @Order(10)
    public ErasureStep quizErasure(ResponsePhotoRepository photos, ItemResponseRepository responses,
                                   QuizAttemptRepository attempts, StorageProperties storage) {
        return erasure -> {
            long userId = erasure.userId();
            // Detach the uploaded photos from the retained responses now; the files go only once that is committed, so a
            // rollback never leaves rows pointing at deleted files.
            erasure.deleteFilesAfterCommit(storage.quizPhotosDir(), photos.findImageKeysByStudentId(userId));
            photos.deleteByStudentId(userId);
            // The teacher's comments are free text about the person and may name them; points and grades stay.
            responses.clearTeacherCommentsByStudentId(userId);
            attempts.clearTeacherCommentsByStudentId(userId);
        };
    }
}
