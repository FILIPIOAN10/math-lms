package ro.mathlms.digest;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * The Monday job: one summary per active student, a failing student never stops the rest, a second run the same week
 * makes nothing new, and the switch turns it off.
 */
class WeeklyDigestJobTest {

    private static final LocalDate WEEK = LocalDate.of(2026, 11, 30);

    private final UserRepository users = mock(UserRepository.class);
    private final WeeklyDigestService service = mock(WeeklyDigestService.class);

    private final TeacherDigestService teachers = mock(TeacherDigestService.class);

    private final User ana = student(1L, "ana");
    private final User ion = student(2L, "ion");
    private final User dan = student(3L, "dan");

    private static User student(long id, String name) {
        User user = new User(name + "@scoala.ro", name, Role.STUDENT);
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }

    private WeeklyDigestJob job(boolean enabled) {
        return new WeeklyDigestJob(users, service, teachers, enabled);
    }

    @Test
    void everyActiveStudentGetsTheirSummaryAndOnlyNewOnesAreCounted() {
        when(service.lastWeekStart()).thenReturn(WEEK);
        when(users.findByRoleAndStatusAndErasedFalseAndDemoFalse(Role.STUDENT, AccountStatus.ACTIVE)).thenReturn(List.of(ana, ion));
        when(service.publish(ana, WEEK)).thenReturn(true);
        when(service.publish(ion, WEEK)).thenReturn(false); // already had this week's

        assertThat(job(true).run()).isEqualTo(1);
        verify(service).publish(ana, WEEK);
        verify(service).publish(ion, WEEK);
    }

    @Test
    void aSecondRunTheSameWeekMakesNothingNew() {
        when(service.lastWeekStart()).thenReturn(WEEK);
        when(users.findByRoleAndStatusAndErasedFalseAndDemoFalse(Role.STUDENT, AccountStatus.ACTIVE)).thenReturn(List.of(ana));
        when(service.publish(ana, WEEK)).thenReturn(true, false);

        WeeklyDigestJob job = job(true);
        assertThat(job.run()).isEqualTo(1);
        assertThat(job.run()).isZero();
    }

    @Test
    void oneFailingStudentDoesNotStopTheOthers() {
        when(service.lastWeekStart()).thenReturn(WEEK);
        when(users.findByRoleAndStatusAndErasedFalseAndDemoFalse(Role.STUDENT, AccountStatus.ACTIVE))
                .thenReturn(List.of(ana, ion, dan));
        when(service.publish(ana, WEEK)).thenReturn(true);
        when(service.publish(ion, WEEK)).thenThrow(new IllegalStateException("boom"));
        when(service.publish(dan, WEEK)).thenReturn(true);

        assertThat(job(true).run()).isEqualTo(2);
    }

    @Test
    void teachersAndTeachingAdminsComeAfterTheStudentsAndOneFailingStopsNobody() {
        User prof = student(7L, "prof");
        User coleg = student(8L, "coleg");
        User admin = student(9L, "admin");
        when(service.lastWeekStart()).thenReturn(WEEK);
        when(users.findByRoleAndStatusAndErasedFalseAndDemoFalse(Role.STUDENT, AccountStatus.ACTIVE)).thenReturn(List.of(ana));
        when(users.findByRoleAndStatusAndErasedFalse(Role.TEACHER, AccountStatus.ACTIVE)).thenReturn(List.of(prof, coleg));
        when(users.findByRoleAndStatusAndErasedFalse(Role.ADMIN, AccountStatus.ACTIVE)).thenReturn(List.of(admin));
        when(service.publish(ana, WEEK)).thenReturn(true);
        when(teachers.publish(prof, WEEK)).thenThrow(new IllegalStateException("boom"));
        when(teachers.publish(coleg, WEEK)).thenReturn(true);
        when(teachers.publish(admin, WEEK)).thenReturn(false); // teaches no class

        assertThat(job(true).run()).isEqualTo(2);
        verify(teachers).publish(admin, WEEK);
    }

    @Test
    void aBrokenRunIsSwallowedSoTheSchedulerKeepsGoing() {
        when(service.lastWeekStart()).thenThrow(new IllegalStateException("db down"));

        assertThat(job(true).run()).isZero();
        job(true).tick(); // the scheduled entry point never throws either
    }

    @Test
    void switchedOffItTouchesNothing() {
        assertThat(job(false).run()).isZero();
        verifyNoInteractions(users, service, teachers);
    }

    @Test
    void theScheduledTickRunsOnce() {
        when(service.lastWeekStart()).thenReturn(WEEK);
        when(users.findByRoleAndStatusAndErasedFalseAndDemoFalse(Role.STUDENT, AccountStatus.ACTIVE)).thenReturn(List.of(ana));
        when(service.publish(any(), any())).thenReturn(true);

        job(true).tick();

        verify(service).publish(ana, WEEK);
    }
}
