package ro.mathlms.feedback;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import ro.mathlms.user.Role;

import java.time.Instant;

public final class FeedbackDtos {

    private FeedbackDtos() {
    }

    public record SendFeedbackRequest(@NotBlank @Size(max = Feedback.MAX_MESSAGE) String message,
                                      @Size(max = Feedback.MAX_PAGE) String page) {
    }

    public record FeedbackStatusRequest(@NotNull Feedback.Status status) {
    }

    public record FeedbackReplyRequest(@NotBlank @Size(max = Feedback.MAX_MESSAGE) String reply) {
    }

    /** What the author sees of a message they sent; {@code reply} null = no answer yet. */
    public record MyFeedbackDto(Long id, Instant createdAt, String message, Feedback.Status status, String reply,
                                Instant repliedAt) {

        static MyFeedbackDto from(Feedback feedback) {
            return new MyFeedbackDto(feedback.getId(), feedback.getCreatedAt(), feedback.getMessage(),
                    feedback.getStatus(), feedback.getReply(), feedback.getRepliedAt());
        }
    }

    /** {@code author} null = the account no longer exists. */
    public record FeedbackDto(Long id, Instant createdAt, String author, Role role, String page, String message,
                              String userAgent, Feedback.Status status, String reply, Instant repliedAt) {

        static FeedbackDto from(Feedback feedback) {
            return new FeedbackDto(feedback.getId(), feedback.getCreatedAt(),
                    feedback.getUser() == null ? null : feedback.getUser().getFullName(), feedback.getRole(),
                    feedback.getPage(), feedback.getMessage(), feedback.getUserAgent(), feedback.getStatus(),
                    feedback.getReply(), feedback.getRepliedAt());
        }
    }
}
