package ro.mathlms.quiz;

import org.junit.jupiter.api.Test;
import ro.mathlms.common.RecordingErasure;
import ro.mathlms.storage.StorageProperties;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class QuizPersonalDataTest {

    private final ResponsePhotoRepository photos = mock(ResponsePhotoRepository.class);
    private final ItemResponseRepository responses = mock(ItemResponseRepository.class);
    private final QuizAttemptRepository attempts = mock(QuizAttemptRepository.class);

    @Test
    void erasingListsThePhotoFilesAndDetachesThePhotosAndTheTeachersComments() {
        when(photos.findImageKeysByStudentId(4L)).thenReturn(List.of("a.jpg", "b.jpg"));
        RecordingErasure erasure = new RecordingErasure(4L);

        new QuizPersonalData()
                .quizErasure(photos, responses, attempts, new StorageProperties("quiz-photos", null, null, null))
                .erase(erasure);

        assertThat(erasure.listedForDeletion("quiz-photos")).containsExactly("a.jpg", "b.jpg");
        verify(photos).deleteByStudentId(4L);
        verify(responses).clearTeacherCommentsByStudentId(4L);
        verify(attempts).clearTeacherCommentsByStudentId(4L);
    }
}
