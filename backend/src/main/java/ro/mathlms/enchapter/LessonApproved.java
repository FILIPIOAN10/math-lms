package ro.mathlms.enchapter;

/** The teacher approved a chapter's written lesson. Published inside the transaction that approves it. */
public record LessonApproved(long chapterId) {
}
