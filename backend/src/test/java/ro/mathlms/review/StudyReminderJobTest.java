package ro.mathlms.review;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.review.ReviewDtos.ReviewStatusDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The daily study reminder on a real Postgres (V133): at the chosen time, once a day, and only to somebody who has
 * questions waiting and has not reviewed yet today. How the student stands comes from a mocked {@link ReviewService}.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class StudyReminderJobTest {

    private static final LocalDate DAY = LocalDate.of(2027, 1, 14);

    @Autowired private UserRepository users;
    @Autowired private NotificationService notifications;
    @Autowired private TransactionTemplate tx;
    @Autowired private JdbcTemplate jdbc;

    private final ReviewService reviews = mock(ReviewService.class);
    private User ana;

    @BeforeEach
    void setUp() {
        ana = users.save(new User("elev-reminder-" + System.nanoTime() + "@scoala.ro", "Ana Pop", Role.STUDENT));
        jdbc.update("update users set status = 'ACTIVE' where id = ?", ana.getId());
        remindAt("18:30");
        stands(0, 4, 0);
    }

    private void remindAt(String time) {
        jdbc.update("update users set study_reminder_at = ?::time where id = ?", time, ana.getId());
    }

    private void stands(int doneToday, int remaining, int streak) {
        when(reviews.status(anyLong())).thenReturn(new ReviewStatusDto(doneToday, remaining, streak, 20, 0, null));
    }

    private StudyReminderService serviceAt(LocalDate day, String time) {
        Clock clock = Clock.fixed(day.atTime(LocalTime.parse(time)).atZone(ReviewService.ZONE).toInstant(), ReviewService.ZONE);
        return new StudyReminderService(users, reviews, notifications, clock);
    }

    /** One run of the job at that time, for Ana (other tests' students share the database). */
    private boolean tick(LocalDate day, String time) {
        StudyReminderService service = serviceAt(day, time);
        return service.dueNow().contains(ana.getId())
                && Boolean.TRUE.equals(tx.execute(status -> service.remind(ana.getId())));
    }

    private List<String> bell() {
        return jdbc.queryForList("select body from notifications where user_id = ? and type = 'STUDY_REMINDER' and link = '/review'"
                + " order by id", String.class, ana.getId());
    }

    @Test
    void ringsAtTheChosenTimeOnceADay() {
        assertThat(tick(DAY, "18:25")).isFalse();
        assertThat(tick(DAY, "18:30")).isTrue();
        assertThat(tick(DAY, "18:35")).as("already sent today").isFalse();
        assertThat(bell()).containsExactly("Recapitularea de azi: 4 întrebări.");

        assertThat(tick(DAY.plusDays(1), "18:30")).isTrue();
        assertThat(bell()).hasSize(2);
    }

    @Test
    void twoServersThatBothSawItDueSendItOnce() {
        StudyReminderService first = serviceAt(DAY, "18:30");
        StudyReminderService second = serviceAt(DAY, "18:30");
        assertThat(first.dueNow()).contains(ana.getId());
        assertThat(second.dueNow()).contains(ana.getId());
        assertThat(tx.<Boolean>execute(status -> first.remind(ana.getId()))).isTrue();
        assertThat(tx.<Boolean>execute(status -> second.remind(ana.getId()))).isFalse();
        assertThat(bell()).hasSize(1);
    }

    @Test
    void aStreakIsWhatTheyWouldLose() {
        stands(0, 3, 21);
        assertThat(tick(DAY, "18:30")).isTrue();
        assertThat(bell()).containsExactly("Îți pierzi seria de 21 de zile diseară.");
    }

    @Test
    void nothingAfterReviewingTodayOrWithNothingToReview() {
        stands(2, 3, 5);
        assertThat(tick(DAY, "18:30")).isFalse();
        stands(0, 0, 5);
        assertThat(tick(DAY.plusDays(1), "18:30")).isFalse();
        assertThat(bell()).isEmpty();
    }

    @Test
    void nothingWithoutAnHourOrForAnAccountThatIsNotActive() {
        remindAt(null);
        assertThat(tick(DAY, "18:30")).isFalse();
        remindAt("18:30");
        jdbc.update("update users set status = 'REJECTED' where id = ?", ana.getId());
        assertThat(tick(DAY, "18:30")).isFalse();
        assertThat(bell()).isEmpty();
    }

    @Test
    void aLateTickStillRingsButNotTheHourOfTheDayBefore() {
        assertThat(tick(DAY, "18:44")).as("the server was down at 18:30").isTrue();
        remindAt("23:55");
        assertThat(tick(DAY.plusDays(2), "00:05")).isFalse();
    }

    @Test
    void oneStudentThatFailsDoesNotStopTheOthers() {
        StudyReminderService service = mock(StudyReminderService.class);
        when(service.dueNow()).thenReturn(List.of(1L, 2L));
        doThrow(new IllegalStateException("no")).when(service).remind(1L);
        assertThatCode(() -> new StudyReminderJob(service).tick()).doesNotThrowAnyException();
        verify(service).remind(2L);
    }
}
