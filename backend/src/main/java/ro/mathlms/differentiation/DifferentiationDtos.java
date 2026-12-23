package ro.mathlms.differentiation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

/** 7.2: what the differentiated homework endpoints take and give. */
public final class DifferentiationDtos {

    public static final int MAX_QUESTIONS = 30;

    private DifferentiationDtos() {
    }

    /** The teacher moved a student to another level than the rule gave. */
    public record LevelOverride(@NotNull Long studentId, @Min(1) @Max(3) int level) {
    }

    public record PreviewRequest(@NotEmpty @Size(max = 10) List<@NotNull Long> chapterIds,
                                 @Min(1) @Max(MAX_QUESTIONS) int count,
                                 List<@Valid LevelOverride> overrides) {
    }

    public record CreateRequest(@NotBlank @Size(max = 160) String title,
                                @NotEmpty @Size(max = 10) List<@NotNull Long> chapterIds,
                                @Min(1) @Max(MAX_QUESTIONS) int count,
                                @NotNull Instant dueAt,
                                List<@Valid LevelOverride> overrides) {
    }

    /** One student in the preview: the level the rule gives (or the teacher chose) and what it rests on. */
    public record StudentLevelDto(Long studentId, String name, int level, boolean overridden, Integer percent,
                                  int questions) {
    }

    /** One level in the preview: how many students, the mix asked for and the fewest unseen questions of each kind. */
    public record LevelDto(int level, int students, int wantEasy, int wantMedium, int wantHard, int haveEasy,
                           int haveMedium, int haveHard) {
    }

    public record PreviewDto(List<StudentLevelDto> students, List<LevelDto> levels, int bank, List<String> warnings) {
    }

    public record CreatedDto(Long id, int students, int questions) {
    }

    /**
     * A differentiated homework in the teacher's homework list: its per-student homeworks ({@code assignmentIds}) and
     * tests ({@code quizIds}) are folded into it, on the Teme and the Teste lists and the teacher's home. One of a class
     * in the archive ({@code classArchived}) only folds its tests: Teme leaves it out.
     */
    public record HomeworkDto(Long id, String title, Long classId, String className, Instant dueAt, int students,
                              int handedIn, List<Long> assignmentIds, List<Long> quizIds, boolean classArchived) {
    }

    /** One student's result on their own set. */
    public record StudentResultDto(Long studentId, String name, Long assignmentId, Long quizId, boolean overridden,
                                   boolean handedIn, Integer percent, boolean suggestUp) {
    }

    public record LevelResultDto(int level, Integer average, List<StudentResultDto> students) {
    }

    public record LevelsDto(Long id, String title, String className, Instant dueAt, int questionCount,
                            List<String> chapters, List<LevelResultDto> levels) {
    }
}
