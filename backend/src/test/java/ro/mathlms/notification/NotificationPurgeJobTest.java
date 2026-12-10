package ro.mathlms.notification;

import org.junit.jupiter.api.Test;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The nightly job delegates to {@link NotificationService#purgeExpired} (whose rules NotificationControllerTest checks
 * on real Postgres) and never lets a failure kill the scheduler thread.
 */
class NotificationPurgeJobTest {

    private final NotificationService service = mock(NotificationService.class);
    private final NotificationPurgeJob job = new NotificationPurgeJob(service);

    @Test
    void eachRunAsksForTheCleanupOnce() {
        when(service.purgeExpired()).thenReturn(3, 0);

        job.purge();
        job.purge(); // the second night finds nothing left

        verify(service, times(2)).purgeExpired();
    }

    @Test
    void aFailingCleanupIsSwallowed() {
        when(service.purgeExpired()).thenThrow(new IllegalStateException("db down"));

        job.purge();

        verify(service).purgeExpired();
    }
}
