package ro.mathlms.followup;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItemType;

import java.time.Instant;
import java.util.List;

/** „Test asemănător”: what the dialog shows, what it sends, what comes back. */
public final class FollowUpDtos {

    private FollowUpDtos() {
    }

    /** A graded paper's lost questions, each with its replacements; empty when the student had everything right. */
    public record ProposalDto(Long attemptId, String quizTitle, String studentName, String suggestedTitle,
                              List<LostQuestionDto> questions) {
    }

    /**
     * One question the student lost points on (blank counts): its number on the paper, the EN chapter the replacements
     * were looked for on ({@code null} = none known, so only questions near by meaning come), the replacements best
     * first, and the one picked by default ({@code null} = none left: every one went to an earlier question).
     */
    public record LostQuestionDto(Long itemId, String number, QuizItemType type, String statement, int points,
                                  int awardedPoints, ChapterDto enChapter, List<CandidateDto> candidates,
                                  Integer suggestedIndex) {
    }

    public record ChapterDto(Long id, String code, String title) {
    }

    /**
     * A replacement: {@code QUESTION} (a question of another of the teacher's tests, {@code origin} = that test's
     * title) or {@code RECAP} (an approved exercise of the collection, {@code origin} = its key, "T8-19"). {@code image}:
     * its picture's key (shown from its own address), or {@code null}; the options of a grilă, the requirements a),
     * b)... of a problem.
     */
    public record CandidateDto(String kind, Long id, QuizItemType type, String statement, int points, String origin,
                               String image, List<String> options, List<String> parts) {
    }

    /** The replacement chosen for one lost question ({@code itemId}): a {@code kind} and {@code id} from its list. */
    public record PickRequest(@NotNull Long itemId, @NotNull @Pattern(regexp = "QUESTION|RECAP") String kind,
                              @NotNull Long id) {
    }

    public record CreateRequest(@NotBlank @Size(max = 200) String title, @NotNull Instant dueAt,
                                @NotEmpty @Size(max = 30) List<@NotNull @Valid PickRequest> picks) {
    }

    /** The published test and the homework that gives it to the student. */
    public record CreatedDto(Long quizId, Long assignmentId, int questionCount) {
    }

    /**
     * Did it stick? For a paper of a test of similar questions, {@code followsUp}: the paper it was made from, question
     * by question ({@code null} for any other paper). For any paper, {@code followUps}: the tests made from it.
     */
    public record ComparisonDto(PairedPaperDto followsUp, List<FollowUpTestDto> followUps) {
    }

    /** {@code understood}: pairs with full points now; {@code total}: every pair (still ungraded ones included). */
    public record PairedPaperDto(Long attemptId, String quizTitle, List<PairDto> pairs, int understood, int total) {
    }

    /**
     * A question of the old paper and the one that stood in for it: numbers as on each paper, points then and now
     * ({@code newAwarded} {@code null} = not graded yet).
     */
    public record PairDto(String oldNumber, String oldStatement, int oldAwarded, int oldPoints, String newNumber,
                          Integer newAwarded, int newPoints) {
    }

    /**
     * A test of similar questions made from this paper, with the student's latest handed-in paper of it ({@code null}
     * = not written yet; then {@code understood} is 0 and {@code total} is how many questions it pairs).
     */
    public record FollowUpTestDto(Long quizId, String quizTitle, Long attemptId, QuizAttemptStatus status,
                                  int understood, int total) {
    }
}
