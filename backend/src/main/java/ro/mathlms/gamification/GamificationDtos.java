package ro.mathlms.gamification;

import java.time.Instant;
import java.util.List;

/** What the student's gamification endpoints answer. */
public final class GamificationDtos {

    private GamificationDtos() {
    }

    public record BadgeDto(String code, String title, String detail, Instant earnedAt, boolean seen) {
    }

    /** The goal picked (kind QUESTIONS or MINUTES, target), today's count towards it and whether it is reached. */
    public record DailyGoalDto(String kind, int target, int done, boolean reached) {
    }

    /** {@code dailyGoal} null = none picked yet. */
    public record GamificationDto(List<BadgeDto> badges, DailyGoalDto dailyGoal) {
    }

    public record DailyGoalRequest(String kind, Integer target) {
    }

    /** One row of the class leaderboard: only the caller's own row has a name. */
    public record LeaderboardRowDto(int rank, String name, int questions, boolean me) {
    }

    public record LeaderboardDto(String className, List<LeaderboardRowDto> rows) {
    }

    public record LeaderboardSettingDto(boolean enabled) {
    }
}
