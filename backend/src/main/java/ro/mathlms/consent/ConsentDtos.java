package ro.mathlms.consent;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import ro.mathlms.user.ConsentState;

import java.time.Instant;
import java.util.List;

/** What the agreement pages show and send. */
public final class ConsentDtos {

    private ConsentDtos() {
    }

    /**
     * What the privacy page cannot know by itself: who runs this installation, and which of the optional functions send a
     * pupil's own words ({@code aiQuestions}) or photos ({@code aiPhotos}) to an AI provider here.
     */
    public record PrivacyDto(String operator, String contact, String version, boolean aiQuestions, boolean aiPhotos) {
    }

    /**
     * The student's own view. {@code linkedParent} is the name of the parent account linked to them (null = none, so
     * they are asked for an address); {@code parentEmail} is where the request went.
     */
    public record MyConsentDto(ConsentState state, String linkedParent, String parentEmail, Instant sentAt,
                               AnsweredBy answeredBy, Instant answeredAt, boolean ai) {
    }

    /** What the parent's page from the email shows before any answer. */
    public record ParentRequestDto(String studentName, List<String> classes, ConsentState state, AnsweredBy answeredBy,
                                   Instant answeredAt, boolean ai) {
    }

    /** One child on the parent's own pages. */
    public record ChildConsentDto(Long studentId, String studentName, ConsentState state, AnsweredBy answeredBy,
                                  Instant answeredAt, boolean ai) {
    }

    /** One student on the teacher's list. */
    public record StudentConsentDto(Long studentId, ConsentState state, String parentEmail, Instant sentAt,
                                    AnsweredBy answeredBy, Instant answeredAt, String parentName, boolean ai,
                                    boolean erasureRequested) {
    }

    /** The separate, optional agreement for the functions that send a pupil's own work to an AI provider. */
    public record AiChoice(boolean ai) {
    }

    /** Where to send the request; ignored when a parent's account is linked (it goes there). */
    public record AskParentRequest(@Email @Size(max = 255) String parentEmail) {
    }

    public record LinkRequest(@NotBlank @Size(max = 40) String code) {
    }

    /**
     * A parent's answer. To agree they also say they are the child's parent or legal guardian ({@code guardian}).
     * {@code erase}: they refuse and want the child's data deleted.
     */
    public record ParentAnswer(boolean agree, boolean guardian, boolean ai, boolean erase) {
    }

    public record LinkAnswerRequest(@NotBlank @Size(max = 40) String code, @Size(max = 120) String parentName,
                                    boolean agree, boolean guardian, boolean ai, boolean erase) {

        ParentAnswer answer() {
            return new ParentAnswer(agree, guardian, ai, erase);
        }
    }

    /** The answers the teacher confirms: whose, and which one ({@code answeredAt}) was on their screen. */
    public record ConfirmConsentsRequest(@NotEmpty @Size(max = 500) List<@NotNull @Valid SeenAnswer> answers) {
    }

    public record SeenAnswer(@NotNull Long studentId, @NotNull Instant answeredAt) {
    }

    /** Agreements the teacher holds on paper. */
    public record PaperConsentRequest(@NotEmpty @Size(max = 500) List<@NotNull Long> studentIds, boolean ai) {
    }
}
