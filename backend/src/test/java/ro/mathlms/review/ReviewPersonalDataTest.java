package ro.mathlms.review;

import org.junit.jupiter.api.Test;
import ro.mathlms.common.RecordingErasure;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class ReviewPersonalDataTest {

    private final ChapterPracticeLog practiceLog = mock(ChapterPracticeLog.class);

    @Test
    void thePracticeAnswersKeptForThePlanGoWithTheStudent() {
        new ReviewPersonalData().practiceErasure(practiceLog).erase(new RecordingErasure(5L));

        verify(practiceLog).eraseStudent(5L); // V121: kept a few hours, but an erasure does not wait for the purge
    }
}
