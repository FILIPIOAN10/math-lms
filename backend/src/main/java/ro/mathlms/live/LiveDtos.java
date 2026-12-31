package ro.mathlms.live;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import ro.mathlms.quiz.QuizItemType;

import java.time.Instant;
import java.util.List;

/** 7.1: what the live mode endpoints take and give. */
public final class LiveDtos {

    private LiveDtos() {
    }

    public enum Phase { LOBBY, QUESTION, REVEAL, ENDED }

    /** {@code timerSeconds}: null = no countdown. */
    public record StartRequest(@NotNull Long quizId, @NotNull Long classId,
                               @Min(10) @Max(600) Integer timerSeconds) {
    }

    /** „Bilet de ieșire”: three questions on a chapter the class has just had, picked by the app. */
    public record ExitTicketRequest(@NotNull Long classId, @NotNull Long enChapterId,
                                    @Min(10) @Max(600) Integer timerSeconds) {
    }

    public record StartedDto(Long sessionId, String code) {
    }

    /** A session the teacher started and nobody ended yet. */
    public record RunningDto(Long sessionId, String quizTitle, Long classId, String className, Instant startedAt) {
    }

    public record JoinRequest(@NotNull @Pattern(regexp = "[0-9]{6}") String code) {
    }

    public record JoinedDto(Long sessionId) {
    }

    /** One of {@code optionId} (a grilă) or {@code value} (a number). */
    public record AnswerRequest(@NotNull Long itemId, Long optionId, @Size(max = 200) String value) {
    }

    public record AcceptedDto(boolean accepted) {
    }

    /** An option as everyone sees it: never whether it is right. */
    public record OptionDto(Long id, String letter, String text) {
    }

    /** The question as everyone sees it: the statement and the options, never the answer. */
    public record QuestionDto(Long id, QuizItemType type, String statement, String imageKey, List<OptionDto> options) {
    }

    /** The student's own answer; {@code correct} only once revealed. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record MyAnswerDto(Long optionId, String value, Boolean correct) {
    }

    /**
     * What a student's phone shows. Nulls are left out, so before the reveal nothing in it even names the answer.
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record StudentStateDto(Long sessionId, String quizTitle, Phase phase, int index, int total,
                                  QuestionDto question, Long deadline, MyAnswerDto myAnswer, Long correctOptionId,
                                  String correctValue, Long nextAt, boolean needsHelp) {
    }

    /** „Nu am înțeles” pressed ({@code on}) or taken back. */
    public record HelpRequest(boolean on) {
    }

    public record OptionCountDto(Long optionId, String letter, String text, int count, boolean correct) {
    }

    public record ValueCountDto(String value, int count) {
    }

    /** The reveal on the projector: how the answers split, the five most common wrong numbers, the right answer. */
    public record RevealDto(Long itemId, int answered, int correct, Long correctOptionId, String correctValue,
                            List<OptionCountDto> options, List<ValueCountDto> wrongValues) {
    }

    /**
     * What the projector shows. {@code reveal} only in the REVEAL phase; {@code helpNames}: who pressed „Nu am înțeles”
     * at this question.
     */
    public record TeacherStateDto(Long sessionId, String code, String className, String quizTitle, Phase phase,
                                  int index, int total, QuestionDto question, Long deadline, Integer timerSeconds,
                                  List<String> joined, int answered, RevealDto reveal, Long nextAt,
                                  List<String> helpNames) {
    }

    public record QuestionReportDto(Long itemId, String statement, int answered, int correct) {
    }

    public record StudentReportDto(Long studentId, String name, int answered, int correct) {
    }

    /** {@code exitTicket}: the page then groups the students into who understood and who needs it again. */
    public record ReportDto(Long sessionId, String quizTitle, Long classId, String className, boolean exitTicket, int total,
                            List<QuestionReportDto> questions, List<StudentReportDto> students) {
    }
}
