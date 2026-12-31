package ro.mathlms.corrections;

import jakarta.validation.constraints.Size;
import ro.mathlms.quiz.NumericAnswer;
import ro.mathlms.quiz.QuizItemType;

import java.util.List;

public final class CorrectionDtos {

    private CorrectionDtos() {
    }

    /** The questions still to correct on a paper, in the order the student saw them; empty = none (any more). */
    public record CorrectionsDto(Long attemptId, List<CorrectionItemDto> items) {
    }

    /** {@code worth}: what the right answer earns now, half of the points lost. Nothing here says which option is right. */
    public record CorrectionItemDto(Long itemId, QuizItemType type, String section, String statement, String image,
                                    int worth, List<OptionDto> options, Long selectedOptionId, String numericAnswer) {
    }

    /** In the order of the student's own paper: the first is a). */
    public record OptionDto(Long id, String text) {
    }

    /** One of the two: the option of a grilă, or the number. */
    public record CorrectionRequest(Long optionId, @Size(max = NumericAnswer.MAX_LENGTH) String value) {
    }

    /** {@code left}: how many questions of the paper still wait for their one try. */
    public record CorrectionResultDto(boolean correct, int points, Long correctOptionId, String correctNumber,
                                      String solution, String videoId, int left) {
    }
}
