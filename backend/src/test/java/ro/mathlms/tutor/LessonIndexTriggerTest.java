package ro.mathlms.tutor;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Plan step 6: an approval or a show / hide refreshes the tutor's lesson index, after the commit, never blocking. */
class LessonIndexTriggerTest {

    private final LessonIndexer indexer = mock(LessonIndexer.class);

    private LessonIndexTrigger trigger(boolean tutorOn) {
        return new LessonIndexTrigger(new TutorProperties(tutorOn, Duration.ofSeconds(55), false, 20), indexer, Runnable::run);
    }

    @AfterEach
    void clear() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void theIndexIsRefreshedOnlyOnceTheChangeIsCommitted() {
        when(indexer.run()).thenReturn(new IndexReport(3, 0, 0));
        TransactionSynchronizationManager.initSynchronization();

        trigger(true).lessonsChanged();

        verify(indexer, never()).run();  // a rolled back approval must not reach the index
        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
        verify(indexer).run();
    }

    @Test
    void nothingWhileTheTutorIsOffAndAFailureIsOnlyLogged() {
        trigger(false).lessonsChanged();
        verify(indexer, never()).run();

        when(indexer.run()).thenThrow(new TutorException("Tutorul nu răspunde."));
        assertThatCode(() -> trigger(true).lessonsChanged()).doesNotThrowAnyException();
        verify(indexer).run();
    }
}
