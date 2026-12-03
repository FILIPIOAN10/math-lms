package ro.mathlms.gamification;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.gamification.GamificationDtos.LeaderboardDto;
import ro.mathlms.gamification.GamificationDtos.LeaderboardRowDto;
import ro.mathlms.user.User;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The optional class leaderboard (V89): off unless the teacher turns it on for the class. It ranks this week's answered
 * questions (Monday to now, Bucharest); the caller sees their own name, everybody else is "Elev 1", "Elev 2"... in the
 * order of the ranking, so nobody can tell who is who.
 */
@Service
public class LeaderboardService {

    private final NamedParameterJdbcTemplate jdbc;
    private final EnrollmentRepository enrollmentRepository;
    private final ActivityCounter activity;
    private final Clock clock;

    public LeaderboardService(NamedParameterJdbcTemplate jdbc, EnrollmentRepository enrollmentRepository,
                              ActivityCounter activity, Clock clock) {
        this.jdbc = jdbc;
        this.enrollmentRepository = enrollmentRepository;
        this.activity = activity;
        this.clock = clock;
    }

    public boolean enabled(Long classId) {
        List<Boolean> rows = jdbc.query("SELECT leaderboard_enabled FROM school_classes WHERE id = :id",
                new MapSqlParameterSource("id", classId), (rs, n) -> rs.getBoolean(1));
        return !rows.isEmpty() && rows.get(0);
    }

    @Transactional
    public void setEnabled(Long classId, boolean enabled) {
        jdbc.update("UPDATE school_classes SET leaderboard_enabled = :on WHERE id = :id",
                new MapSqlParameterSource("id", classId).addValue("on", enabled));
    }

    /** The leaderboard of the student's first class that has it on; empty when none does (the controller's 404). */
    @Transactional(readOnly = true)
    public Optional<LeaderboardDto> forStudent(User student) {
        Optional<Enrollment> enrollment = enrollmentRepository.findByStudentIdFetchClass(student.getId()).stream()
                .filter(e -> enabled(e.getSchoolClass().getId()))
                .min(Comparator.comparing(e -> e.getSchoolClass().getId()));
        if (enrollment.isEmpty()) {
            return Optional.empty();
        }
        Long classId = enrollment.get().getSchoolClass().getId();
        List<User> students = enrollmentRepository.findBySchoolClassIdFetchStudent(classId).stream()
                .map(Enrollment::getStudent).filter(s -> !s.isErased()).toList();
        LocalDate monday = Instant.now(clock).atZone(DailyGoalService.ZONE).toLocalDate()
                .with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        Map<Long, Integer> counts = activity.questions(students.stream().map(User::getId).toList(),
                monday.atStartOfDay(DailyGoalService.ZONE).toInstant(), Instant.now(clock).plusSeconds(1));
        List<User> ranked = students.stream()
                .sorted(Comparator.<User>comparingInt(s -> counts.getOrDefault(s.getId(), 0)).reversed()
                        .thenComparing(User::getId))
                .toList();
        List<LeaderboardRowDto> rows = new ArrayList<>();
        int rank = 0;
        int previous = -1;
        for (int i = 0; i < ranked.size(); i++) {
            User s = ranked.get(i);
            int n = counts.getOrDefault(s.getId(), 0);
            if (n != previous) {
                rank = i + 1; // a tie shares the rank
                previous = n;
            }
            boolean me = s.getId().equals(student.getId());
            rows.add(new LeaderboardRowDto(rank, me ? s.getFullName() : "Elev " + (i + 1), n, me));
        }
        return Optional.of(new LeaderboardDto(enrollment.get().getSchoolClass().getName(), rows));
    }
}
