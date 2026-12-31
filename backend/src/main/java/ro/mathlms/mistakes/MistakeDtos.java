package ro.mathlms.mistakes;

import ro.mathlms.enchapter.EnChapterLinkDto;

import java.time.Instant;
import java.util.List;

/** What the mistake notebook (6.1) sends to the screens. */
public final class MistakeDtos {

    private MistakeDtos() {
    }

    /** One option of a grilă; {@code correct} null while the test's key is still hidden. */
    public record MistakeOptionDto(Long id, int position, String text, Boolean correct) {
    }

    /** One requirement a), b) of a problem; {@code solution} null while the key is hidden (or on a retry card). */
    public record MistakePartDto(Long id, String label, String statement, int points, String solution) {
    }

    /**
     * One mistake as the student (or the teacher) sees it: the question, the student's answer (option, number or
     * photos of {@code attemptId}), the key only when {@code keyHidden} is false, the teacher's comment and the
     * student's own note.
     */
    public record MistakeDto(Long id, Long itemId, String source, String quizTitle, String type, String statement,
                             String image, int points, List<MistakeOptionDto> options, Long selectedOptionId,
                             String numericAnswer, Long attemptId, List<Long> photoIds, Integer awardedPoints,
                             boolean keyHidden, String solution, String correctNumeric, List<MistakePartDto> parts,
                             String teacherComment, String mistakeNote, String studentNote, EnChapterLinkDto chapter,
                             boolean learned, int correctStreak, Instant firstWrongAt, Instant lastWrongAt,
                             String videoId) { // the explanation on video, hidden with the key; null = none
    }

    /** One EN chapter's section of the notebook ({@code code} null = questions linked to no chapter). */
    public record ChapterGroupDto(Long chapterId, String code, String title, int open, int learned,
                                  List<MistakeDto> entries) {
    }

    public record NotebookDto(int open, int learned, List<ChapterGroupDto> chapters) {
    }

    /** The parent's view: counts per chapter, never the answers. */
    public record ChapterCountDto(String code, String title, int open, int learned) {
    }

    public record SummaryDto(int open, int learned, List<ChapterCountDto> chapters) {
    }

    /**
     * A question to answer again, in practice form: never the right option. A problem (OPEN) carries its barem, since
     * the student grades themself against it ("Am făcut corect / parțial / greșit").
     */
    public record RetryQuestionDto(Long id, Long itemId, String type, String statement, String image,
                                   List<MistakeOptionDto> options, String solution, List<MistakePartDto> parts) {
    }

    /** One retry answer: {@code optionId} for a grilă, {@code numeric} for a number, {@code selfGrade} for a problem. */
    public record RetryAnswerRequest(Long optionId, String numeric, SelfGrade selfGrade) {
    }

    public enum SelfGrade { CORRECT, PARTIAL, WRONG }

    /** The verdict of one retry, with the key, and whether the mistake is now learned. */
    public record RetryResultDto(boolean correct, Long correctOptionId, String correctNumeric, String solution,
                                 boolean learned, int correctStreak, String videoId) {
    }

    public record NoteRequest(String note) {
    }
}
