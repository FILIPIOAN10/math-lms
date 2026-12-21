package ro.mathlms.gamification;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.gamification.GamificationDtos.LeaderboardDto;
import ro.mathlms.gamification.GamificationDtos.LeaderboardRowDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The ranking itself, without a database: who is named, ties, an empty class, an erased student, the week. */
class LeaderboardServiceTest {

    /** Wednesday 2026-12-23, 10:00 in Bucharest: the week started on Monday 2026-12-21 00:00 local (22:00 UTC Sunday). */
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-23T08:00:00Z"), ZoneOffset.UTC);

    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final ActivityCounter activity = mock(ActivityCounter.class);
    private final Set<Long> enabledClasses = new java.util.HashSet<>();
    private final LeaderboardService service = new LeaderboardService(mock(NamedParameterJdbcTemplate.class), enrollments, activity, CLOCK) {
        @Override
        public boolean enabled(Long classId) {
            return enabledClasses.contains(classId);
        }
    };

    private static User user(long id, String name) {
        User user = new User("u" + id + "@scoala.ro", name, Role.STUDENT);
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }

    private static SchoolClass klass(long id, String name) {
        SchoolClass c = new SchoolClass(name, null);
        ReflectionTestUtils.setField(c, "id", id);
        return c;
    }

    private void roster(SchoolClass c, User... students) {
        for (User s : students) {
            when(enrollments.findByStudentIdFetchClass(s.getId())).thenReturn(List.of(new Enrollment(s, c)));
        }
        when(enrollments.findBySchoolClassIdFetchStudent(c.getId()))
                .thenReturn(java.util.Arrays.stream(students).map(s -> new Enrollment(s, c)).toList());
    }

    private void answered(Map<Long, Integer> counts) {
        when(activity.questions(anyCollection(), any(), any())).thenReturn(new HashMap<>(counts));
    }

    @Test
    void offForEveryClassOfTheStudentMeansNoLeaderboard() {
        User ana = user(1, "Ana");
        roster(klass(10, "8A"), ana);

        assertThat(service.forStudent(ana)).isEmpty();
    }

    @Test
    void theCallerIsNamedEverybodyElseIsElevNInRankingOrder() {
        User ana = user(1, "Ana"), bogdan = user(2, "Bogdan"), carla = user(3, "Carla");
        SchoolClass c = klass(10, "8A");
        roster(c, ana, bogdan, carla);
        enabledClasses.add(10L);
        answered(Map.of(1L, 5, 2L, 12, 3L, 8));

        LeaderboardDto board = service.forStudent(ana).orElseThrow();

        assertThat(board.className()).isEqualTo("8A");
        assertThat(board.rows()).containsExactly(
                new LeaderboardRowDto(1, "Elev 1", 12, false),
                new LeaderboardRowDto(2, "Elev 2", 8, false),
                new LeaderboardRowDto(3, "Ana", 5, true));
    }

    @Test
    void aTieSharesTheRankAndTheNextRankSkips() {
        User a = user(1, "A"), b = user(2, "B"), c = user(3, "C"), d = user(4, "D");
        SchoolClass k = klass(10, "8A");
        roster(k, a, b, c, d);
        enabledClasses.add(10L);
        answered(Map.of(1L, 7, 2L, 7, 3L, 3)); // D answered nothing: 0

        List<LeaderboardRowDto> rows = service.forStudent(d).orElseThrow().rows();

        assertThat(rows).extracting(LeaderboardRowDto::rank).containsExactly(1, 1, 3, 4);
        assertThat(rows).extracting(LeaderboardRowDto::questions).containsExactly(7, 7, 3, 0);
        assertThat(rows.get(3)).isEqualTo(new LeaderboardRowDto(4, "D", 0, true));
        // equal counts: the older account first, the same order every time
        assertThat(rows.get(0).name()).isEqualTo("Elev 1");
    }

    @Test
    void nobodyAnsweredYetEveryoneSharesFirstPlace() {
        User a = user(1, "A"), b = user(2, "B");
        roster(klass(10, "8A"), a, b);
        enabledClasses.add(10L);
        answered(Map.of());

        assertThat(service.forStudent(a).orElseThrow().rows())
                .extracting(LeaderboardRowDto::rank).containsExactly(1, 1);
    }

    @Test
    void anErasedStudentIsLeftOut() {
        User ana = user(1, "Ana"), gone = user(2, "Șters");
        gone.erase("erased-2@invalid", "Cont șters");
        roster(klass(10, "8A"), ana, gone);
        enabledClasses.add(10L);
        answered(Map.of(2L, 40, 1L, 1));

        assertThat(service.forStudent(ana).orElseThrow().rows())
                .containsExactly(new LeaderboardRowDto(1, "Ana", 1, true));
    }

    @Test
    void theFirstClassThatHasItOnIsShown() {
        User ana = user(1, "Ana");
        SchoolClass off = klass(5, "Cerc"), on = klass(10, "8A"), alsoOn = klass(12, "Opțional");
        when(enrollments.findByStudentIdFetchClass(1L))
                .thenReturn(List.of(new Enrollment(ana, alsoOn), new Enrollment(ana, off), new Enrollment(ana, on)));
        when(enrollments.findBySchoolClassIdFetchStudent(10L)).thenReturn(List.of(new Enrollment(ana, on)));
        enabledClasses.addAll(Set.of(10L, 12L));
        answered(Map.of());

        Optional<LeaderboardDto> board = service.forStudent(ana);

        assertThat(board.orElseThrow().className()).isEqualTo("8A");
    }

    @Test
    void theWeekStartsOnMondayMidnightInBucharest() {
        User ana = user(1, "Ana");
        roster(klass(10, "8A"), ana);
        enabledClasses.add(10L);
        answered(Map.of());

        service.forStudent(ana);

        verify(activity).questions(eq(List.of(1L)), eq(Instant.parse("2026-12-20T22:00:00Z")), eq(Instant.parse("2026-12-23T08:00:01Z")));
    }
}
