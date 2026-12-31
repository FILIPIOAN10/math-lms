package ro.mathlms.review;

import ro.mathlms.enchapter.EnChapterLinkDto;
import ro.mathlms.enchapter.LessonLinks;

import java.time.LocalDate;
import java.util.List;

/** What the daily review (E4) sends to the screens. */
public final class ReviewDtos {

    private ReviewDtos() {
    }

    /** An answer choice - without which one is right (that comes back with the result). */
    public record ReviewOptionDto(Long id, int position, String text) {
    }

    /** One question of today's queue. */
    // hints: the ones its teacher wrote, in order - practice is low-stakes, so the card reveals them one at a time
    // before the answer (Khan Academy: help while answering).
    public record ReviewQuestionDto(Long itemId, String quizTitle, String statement, List<ReviewOptionDto> options,
                                    int box, String image, List<String> hints) {
    }

    /**
     * The student's review today: at most {@code limit} a day; {@code remainingToday} = the questions left today
     * ({@code questions}); {@code mastered} = cards in the last box.
     */
    public record ReviewTodayDto(int limit, int doneToday, int remainingToday, int streak, int totalCards, int mastered,
                                 List<ReviewQuestionDto> questions, CalibrationDto calibration) {
    }

    /**
     * How well the student judges their own answers: of the {@code sure} review answers tapped "Știu sigur",
     * {@code sureCorrect} were right. Counts only - the screen decides when there are enough to say anything.
     */
    public record CalibrationDto(int sure, int sureCorrect) {
    }

    /** One answered review question: the verdict, the right option, the explanation and where the card moved. */
    public record ReviewResultDto(boolean correct, Long correctOptionId, String solution, int boxBefore, int boxAfter,
                                  LocalDate nextDueOn,
                                  String mistake, // the teacher's words about the wrong option chosen; null = none
                                  EnChapterLinkDto enChapter, // the lesson to revise; only after a wrong answer
                                  String videoId // the explanation on video; null = none
    ) {
    }

    /**
     * Practising one EN chapter from its page: up to five grile linked to it, the ones answered wrong last time first;
     * {@code available} = how many the chapter has for this student in all (0 = nothing to practise yet).
     */
    public record ChapterPracticeDto(Long chapterId, String code, String title, int available,
                                     List<ReviewQuestionDto> questions) {
    }

    /** One checked answer of a chapter practice: nothing is stored, so there is no box to move. */
    public record ChapterPracticeResultDto(boolean correct, Long correctOptionId, String solution,
                                           String mistake, // the teacher's words about the wrong option chosen; null = none
                                           String videoId // the explanation on video; null = none
    ) {
    }

    /** How a student keeps up, for the parent. */
    public record ReviewStatusDto(int doneToday, int remainingToday, int streak, int totalCards, int mastered,
                                  LocalDate lastReviewOn) {
    }

    /** One row of the teacher's class view. */
    public record StudentReviewStatusDto(Long studentId, String fullName, int doneToday, int remainingToday, int streak,
                                         int totalCards, int mastered, LocalDate lastReviewOn) {
    }

    /**
     * „Dă-mi una asemănătoare": the nearest grile and worked examples by meaning, nearest first. {@code indexed} false =
     * the question has no embedding yet (the nightly indexing has not seen it), so nothing could be searched.
     */
    public record SimilarPracticeDto(boolean indexed, List<SimilarEntryDto> entries) {
    }

    /** {@code kind} QUESTION (a grilă to answer, {@code question} set) or EXAMPLE (a worked example, {@code example} set). */
    public record SimilarEntryDto(String kind, ReviewQuestionDto question, SimilarExampleDto example) {
    }

    /** A worked example of an EN chapter page: {@code chapterId} owns its picture, {@code lesson} is where to read it. */
    public record SimilarExampleDto(Long id, Long chapterId, String statement, String solution, String image,
                                    LessonLinks.LessonLinkDto lesson) {
    }
}
