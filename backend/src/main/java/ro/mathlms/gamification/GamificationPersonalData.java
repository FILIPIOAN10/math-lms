package ro.mathlms.gamification;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

/** What {@code gamification} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class GamificationPersonalData {

    @Bean
    @Order(100)
    public ExportSection gamificationExport(BadgeService badges, DailyGoalService dailyGoals, MentalMathRecords mentalMath) {
        return (userId, archive) -> {
            archive.put("badges", badges.badges(userId).stream()
                    .map(b -> new EarnedBadge(b.code(), b.title(), b.detail(), b.earnedAt().toString()))
                    .toList());
            var goal = dailyGoals.today(userId);
            archive.put("dailyGoal", goal == null ? null : new PickedGoal(goal.kind(), goal.target()));
            archive.put("mentalMath", mentalMath.of(userId).stream()
                    .map(r -> new QuickMathsRecord(r.level().name(), r.best(), r.playedOn().toString()))
                    .toList());
        };
    }

    @Bean
    @Order(110)
    public ErasureStep gamificationErasure(NamedParameterJdbcTemplate jdbc) {
        return erasure -> {
            // The person's own activity (V88-V89, V145); a tombstone keeps the user row, so nothing cascades.
            var who = new MapSqlParameterSource("id", erasure.userId());
            jdbc.update("delete from student_badges where student_id = :id", who);
            jdbc.update("delete from daily_goals where student_id = :id", who);
            jdbc.update("delete from mental_math_best where student_id = :id", who);
        };
    }

    /** A badge earned (V89); {@code detail} = what it was for. */
    record EarnedBadge(String code, String title, String detail, String earnedAt) {
    }

    /** The daily goal picked (V89): QUESTIONS or MINUTES, and how many. */
    record PickedGoal(String kind, int target) {
    }

    /** The best minute of „Calcul rapid" at a level (V145), and when. */
    record QuickMathsRecord(String level, int best, String playedOn) {
    }
}
