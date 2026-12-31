package ro.mathlms.simulation;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/** What the EN simulation (6.3) sends to the screens. */
public final class SimulationDtos {

    private SimulationDtos() {
    }

    /** A started (or resumed) simulation: open {@code /quizzes/{quizId}/take}. */
    public record StartedSimulationDto(Long attemptId, Long quizId, boolean resumed) {
    }

    /** One past simulation; {@code grade} null until it is graded. */
    public record SimulationSummaryDto(Long attemptId, Long quizId, String status, Instant startedAt, Integer score,
                                       int maxScore, Double grade, boolean selfGraded, int minutes) {
    }

    /** The student's simulations, newest first, and how many are left this week. */
    public record SimulationHistoryDto(int perWeek, int leftThisWeek, String grading,
                                       List<SimulationSummaryDto> simulations) {
    }

    /** Time per section (seconds) against the recommended minutes. */
    public record SectionTimeDto(String section, int seconds, int recommendedMinutes, int points, int maxPoints) {
    }

    public record ItemTimeDto(Long itemId, String number, String section, int seconds, Integer awarded, int points) {
    }

    /** A chapter where points were lost. */
    public record LostChapterDto(Long chapterId, String code, String title, int lost) {
    }

    public record SimulationReportDto(Long attemptId, Long quizId, String status, Integer score, int maxScore,
                                      Double grade, boolean selfGraded, Double target,
                                      List<SimulationSummaryDto> previous, List<SectionTimeDto> sections,
                                      List<ItemTimeDto> items, List<LostChapterDto> lostChapters,
                                      boolean selfGradingOpen) {
    }

    /** One problem of SUBIECTUL III to grade against its barem. */
    public record SelfGradePartDto(Long partId, String label, String statement, int points, String solution) {
    }

    public record SelfGradeItemDto(Long itemId, String number, String statement, int points, String solution,
                                   List<SelfGradePartDto> parts, List<Long> photoIds, String videoId) {
    }

    public record SelfGradeSheetDto(Long attemptId, List<SelfGradeItemDto> items) {
    }

    /** The student's points: per requirement (by part id) for a problem with requirements, else for the whole. */
    public record SelfGradeRequest(Map<Long, Integer> itemPoints, Map<Long, Integer> partPoints) {
    }

    /** The class's settings: SELF / TEACHER, and how many a week. */
    public record SimulationSettingsDto(String grading, int perWeek) {
    }
}
