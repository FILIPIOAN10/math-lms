package ro.mathlms.misconception;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import ro.mathlms.enchapter.EnChapter;

import java.time.Instant;
import java.util.List;

/** What the catalogue of typical mistakes (V118) sends and receives. */
public final class MisconceptionDtos {

    private MisconceptionDtos() {
    }

    /** The EN chapter where a mistake is learned: the student and the parent get a link to it. */
    public record ChapterRef(Long id, String code, String title) {
        static ChapterRef of(EnChapter chapter) {
            return chapter == null ? null : new ChapterRef(chapter.getId(), chapter.getCode(), chapter.getTitle());
        }
    }

    public record MisconceptionRequest(@NotBlank @Size(max = Misconception.MAX_NAME) String name,
                                       @Size(max = Misconception.MAX_EXPLANATION) String explanation,
                                       Long enChapterId) {
    }

    /** {@code options}: wrong options tagged with it; {@code editable}: the signed-in teacher may change or delete it. */
    public record MisconceptionDto(Long id, String name, String explanation, ChapterRef chapter, long options,
                                   boolean editable) {
    }

    /** The tag of one wrong option; a null id untags it. */
    public record TagRequest(Long misconceptionId) {
    }

    public record OptionTagDto(Long optionId, Long misconceptionId) {
    }

    /**
     * One explanation written on wrong options that carry no tag yet, as the teacher wrote it, with how many options
     * say it and one question it comes from: the catalogue is first filled by grouping these.
     */
    public record UntaggedDto(String text, int options, String example) {
    }

    /** Tags every untagged wrong option (of the teacher's tests) whose explanation reads {@code text}. */
    public record TagExplanationRequest(@NotBlank @Size(max = 500) String text) {
    }

    public record TaggedDto(int tagged) {
    }

    /**
     * A typical mistake one student made: how many answers, in how many tests, how many of them with "Știu sigur",
     * when last, and whether a question with the same trap was answered right after that.
     */
    public record StudentMisconceptionDto(Long id, String name, String explanation, ChapterRef chapter, int times,
                                          int tests, int sure, Instant lastAt, boolean rightSince) {
    }

    /** One student of the class who made the mistake. */
    public record ClassStudentHitDto(Long studentId, String fullName, int times, int sure, boolean rightSince) {
    }

    /**
     * One typical mistake in the class: who made it, and how many questions with it the teacher has for a catch-up
     * homework ({@code questions}, one per statement).
     */
    public record ClassMisconceptionDto(Long id, String name, ChapterRef chapter, int students, int times, int sure,
                                        int questions, List<ClassStudentHitDto> hits) {
    }

    public record ClassMisconceptionsDto(int classSize, List<ClassMisconceptionDto> misconceptions) {
    }

    /** A catch-up homework aimed at one mistake: {@code count} questions that have it, for the chosen students. */
    public record CatchUpRequest(@NotNull Long schoolClassId, @NotEmpty @Size(max = 100) List<@NotNull Long> studentIds,
                                 @Min(1) @Max(10) int count, @NotNull Instant dueAt, @Size(max = 200) String title) {
    }

    public record CatchUpDto(Long quizId, Long assignmentId, int questionCount) {
    }
}
