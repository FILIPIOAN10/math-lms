package ro.mathlms.tutor;

import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** The nightly „Dă-mi una asemănătoare" indexing: only with the tutor on, and a failure waits for the next night. */
class SimilarIndexJobTest {

    private final SimilarIndexer indexer = mock(SimilarIndexer.class);

    private SimilarIndexJob job(boolean tutorOn) {
        return new SimilarIndexJob(new TutorProperties(tutorOn, Duration.ofSeconds(55), false, 20), indexer);
    }

    @Test
    void indexerWhenTheTutorIsOn() {
        when(indexer.run()).thenReturn(new IndexReport(3, 40, 1));

        job(true).run();

        verify(indexer).run();
    }

    @Test
    void doesNothingWhileTheTutorIsOff() {
        job(false).run();

        verifyNoInteractions(indexer);
    }

    @Test
    void aFailureIsOnlyLogged() {
        when(indexer.run()).thenThrow(new TutorException("Tutorul nu răspunde acum."));

        job(true).run(); // no exception: the scheduler keeps going, tomorrow catches up
    }
}
