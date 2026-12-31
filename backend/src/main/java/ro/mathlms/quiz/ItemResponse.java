package ro.mathlms.quiz;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MapKeyColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * One student's answer to a single {@link QuizItem} within a {@link QuizAttempt}. At most one
 * response per (attempt, item). Shape depends on the item type:
 * <ul>
 *   <li>{@link QuizItemType#SINGLE_CHOICE} — {@link #selectedOption}; auto-graded via {@link #gradeAuto}.</li>
 *   <li>{@link QuizItemType#OPEN} — {@link #photos}: the photographed rezolvare, up to {@link #MAX_PHOTOS} pages in the
 *       order taken (S2); the teacher scores it via {@link #gradeManual(int)}.</li>
 *   <li>{@link QuizItemType#NUMERIC} — {@link #numericAnswer}, as typed; auto-graded via {@link #gradeAuto}.</li>
 * </ul>
 * {@link #awardedPoints} and {@link #correct} stay null until the response is graded.
 */
@Entity
@Table(name = "item_responses", uniqueConstraints =
        @UniqueConstraint(name = "uk_item_responses_attempt_item",
                columnNames = {"attempt_id", "item_id"}))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ItemResponse {

    /** The most pages one open answer may have (S2). */
    public static final int MAX_PHOTOS = 5;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "attempt_id", nullable = false)
    private QuizAttempt attempt;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "item_id", nullable = false)
    private QuizItem item;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "selected_option_id")
    private QuizOption selectedOption;

    /** The number typed (NUMERIC items only), as the student wrote it; null = no answer. */
    @Column(name = "numeric_answer", length = NumericAnswer.MAX_LENGTH)
    private String numericAnswer;

    /**
     * The photographed rezolvare (OPEN items only), oldest first - a page taken again keeps the time of the first one,
     * so it stays in its place. The legacy image_key column is frozen since V28.
     */
    @OneToMany(mappedBy = "response", cascade = jakarta.persistence.CascadeType.ALL, orphanRemoval = true)
    @OrderBy("createdAt ASC, id ASC")
    private List<ResponsePhoto> photos = new ArrayList<>();

    /** Points awarded for this item; null until graded. */
    @Column(name = "awarded_points")
    private Integer awardedPoints;

    /** How many of the item's hints the student revealed (practice mode only; always 0 in a graded test). */
    @Column(name = "hints_used", nullable = false)
    private int hintsUsed;

    /** Whether the choice was right (SINGLE_CHOICE only); null until graded or for OPEN items. */
    @Column
    private Boolean correct;

    /** V142: what correcting this wrong answer earned, beside the grade; null = not tried. */
    @Column(name = "corrected_points")
    private Integer correctedPoints;

    @Column(name = "corrected_at")
    private Instant correctedAt;

    /** The teacher's written comment on a graded OPEN answer; null = none. */
    @Column(name = "teacher_comment", length = TeacherComment.MAX_LENGTH)
    private String teacherComment;

    /** V139: the teacher's spoken comment, as the name of its file; null = none. */
    @Column(name = "teacher_audio_key")
    private String teacherAudioKey;

    /** The browser that sent the stored choice, and its counter then (V31); null for answers from older clients. */
    @Column(name = "client_id")
    private UUID clientId;

    @Column(name = "client_seq")
    private Long clientSeq;

    /**
     * How sure the student said they were of the option chosen (V117); null = not said. It belongs to that choice:
     * the next choice replaces it. Never part of a grade, and never kept on a timed test (the service drops it).
     */
    @Enumerated(EnumType.STRING)
    @Column(length = 10)
    private Confidence confidence;

    /**
     * The teacher's points per requirement (EN "(2p) a)", "(3p) b)") of a problem that has them, by part id (V32).
     * {@link #awardedPoints} is their sum once every requirement has points, null before.
     */
    @ElementCollection
    @CollectionTable(name = "response_part_points", joinColumns = @JoinColumn(name = "response_id"))
    @MapKeyColumn(name = "part_id")
    @Column(name = "points")
    private Map<Long, Integer> partPoints = new HashMap<>();

    /**
     * The final result the student typed for a requirement that asks for one, by part id, as written (V72). Never
     * points: {@link ResultCheck} only compares it with the barem's result, for the teacher who grades the photo.
     */
    @ElementCollection
    @CollectionTable(name = "response_part_answers", joinColumns = @JoinColumn(name = "response_id"))
    @MapKeyColumn(name = "part_id")
    @Column(name = "answer", length = NumericAnswer.MAX_LENGTH)
    private Map<Long, String> partAnswers = new HashMap<>();

    public ItemResponse(QuizAttempt attempt, QuizItem item) {
        this.attempt = Objects.requireNonNull(attempt, "attempt");
        this.item = Objects.requireNonNull(item, "item");
    }

    /** Records the picked option for a SINGLE_CHOICE item. The option must belong to this item. */
    public void answerSingleChoice(QuizOption option) {
        answerSingleChoice(option, null, null);
    }

    /**
     * Records the picked option unless it is an older retry from the same browser: a browser retries unsent answers, so
     * "B" sent at 10:01 can arrive after "C" sent at 10:02. Applied when it carries no browser id or counter (older
     * clients), comes from another browser (another device: the last to arrive wins), or has a higher counter than the
     * stored answer. Returns whether it was applied.
     */
    public boolean answerSingleChoice(QuizOption option, UUID fromClient, Long seq) {
        return answerSingleChoice(option, fromClient, seq, null);
    }

    /** ...and how sure the student said they were of it ({@code confidence} null = not said), with the same late-retry rule. */
    public boolean answerSingleChoice(QuizOption option, UUID fromClient, Long seq, Confidence confidence) {
        requireType(QuizItemType.SINGLE_CHOICE);
        Objects.requireNonNull(option, "option");
        if (!Objects.equals(option.getItem().getId(), item.getId())) {
            throw new IllegalArgumentException("option does not belong to this item");
        }
        if (isStale(fromClient, seq)) {
            return false;
        }
        this.selectedOption = option;
        this.confidence = confidence;
        this.clientId = fromClient;
        this.clientSeq = fromClient == null ? null : seq;
        return true;
    }

    /** Records the number typed for a NUMERIC item (blank takes it back), with the same late-retry rule as a choice. */
    public boolean answerNumeric(String value, UUID fromClient, Long seq) {
        requireType(QuizItemType.NUMERIC);
        if (isStale(fromClient, seq)) {
            return false;
        }
        String trimmed = value == null ? null : value.strip();
        this.numericAnswer = trimmed == null || trimmed.isEmpty() ? null : trimmed;
        this.clientId = fromClient;
        this.clientSeq = fromClient == null ? null : seq;
        return true;
    }

    /**
     * Records the final results typed for an OPEN problem's requirements. {@code values} is the whole set, by part id:
     * a requirement left out, or blank, has no result any more. The whole set and not one result at a time, so the
     * one late-retry rule of a choice holds here too (two results of the same problem never race each other). Only a
     * requirement of this problem that asks for a result may have one. Returns whether it was applied.
     */
    public boolean answerParts(List<QuizItemPart> parts, Map<Long, String> values, UUID fromClient, Long seq) {
        requireType(QuizItemType.OPEN);
        Objects.requireNonNull(values, "values");
        for (Map.Entry<Long, String> typed : values.entrySet()) {
            QuizItemPart part = parts.stream().filter(p -> Objects.equals(p.getId(), typed.getKey())).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("part " + typed.getKey() + " is not one of this item's"));
            if (!part.asksResult()) {
                throw new IllegalArgumentException("part " + part.label() + " asks for no result");
            }
            if (typed.getValue() != null && typed.getValue().strip().length() > NumericAnswer.MAX_LENGTH) {
                throw new IllegalArgumentException("a result has at most " + NumericAnswer.MAX_LENGTH + " characters");
            }
        }
        if (isStale(fromClient, seq)) {
            return false;
        }
        partAnswers.clear();
        values.forEach((partId, value) -> {
            String written = value == null ? "" : value.strip();
            if (!written.isEmpty()) {
                partAnswers.put(partId, written);
            }
        });
        this.clientId = fromClient;
        this.clientSeq = fromClient == null ? null : seq;
        return true;
    }

    /** Whether the student typed the result of some requirement (with or without a photo yet). */
    public boolean hasPartAnswers() {
        return !partAnswers.isEmpty();
    }

    private boolean isStale(UUID fromClient, Long seq) {
        return fromClient != null && seq != null && fromClient.equals(clientId) && clientSeq != null && seq <= clientSeq;
    }

    /** Whether there is an answer here: a row may exist only because the student asked for a hint. */
    public boolean isAnswered() {
        return selectedOption != null || numericAnswer != null || hasPhotos();
    }

    /** The teacher's words about the wrong option chosen here; null when right, unanswered, or not written. */
    public String mistakeExplained() {
        return selectedOption == null || selectedOption.isCorrect() ? null : selectedOption.getMistake();
    }

    /** Adds one page of the rezolvare to an OPEN item's answer; refused once it has {@link #MAX_PHOTOS}. */
    public ResponsePhoto addPhoto(String imageKey, Instant at) {
        requireType(QuizItemType.OPEN);
        if (photos.size() >= MAX_PHOTOS) {
            throw new IllegalStateException("An answer has at most " + MAX_PHOTOS + " photos");
        }
        ResponsePhoto photo = new ResponsePhoto(this, requireNonBlank(imageKey, "imageKey"), at);
        photos.add(photo);
        return photo;
    }

    /** A page photographed again: the new photo takes the place of the old one, whose stored file name it returns. */
    public String retakePhoto(Long photoId, String imageKey) {
        ResponsePhoto old = photos.stream().filter(p -> Objects.equals(p.getId(), photoId)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Not a photo of this answer: " + photoId));
        photos.set(photos.indexOf(old),
                new ResponsePhoto(this, requireNonBlank(imageKey, "imageKey"), old.getCreatedAt()));
        return old.getImageKey();
    }

    /** Takes one page off the answer; returns its stored file name, or empty when it is not this answer's photo. */
    public Optional<String> removePhoto(Long photoId) {
        Optional<ResponsePhoto> photo = photos.stream().filter(p -> Objects.equals(p.getId(), photoId)).findFirst();
        photo.ifPresent(photos::remove);
        return photo.map(ResponsePhoto::getImageKey);
    }

    /** The stored file of one of this answer's photos, by id. */
    public Optional<String> photoKey(Long photoId) {
        return photos.stream().filter(p -> Objects.equals(p.getId(), photoId)).map(ResponsePhoto::getImageKey).findFirst();
    }

    public boolean hasPhotos() {
        return !photos.isEmpty();
    }

    /** The stored files of the photos, in the order taken (what the AI grading reads). */
    public List<String> photoKeys() {
        return photos.stream().map(ResponsePhoto::getImageKey).toList();
    }

    /** The photos' ids in the order taken - what the pages use to show and delete them. */
    public List<Long> photoIds() {
        return photos.stream().map(ResponsePhoto::getId).toList();
    }

    /** What the teacher wrote on the photos, by photo id; a photo without any is left out. */
    Map<Long, List<PhotoInk.Line>> photoInk() {
        Map<Long, List<PhotoInk.Line>> ink = new LinkedHashMap<>();
        for (ResponsePhoto photo : photos) {
            if (photo.getTeacherInk() != null) {
                ink.put(photo.getId(), PhotoInk.fromJson(photo.getTeacherInk()));
            }
        }
        return ink;
    }

    /** The same for the student and their parent: like the points, only once the paper has its final grade. */
    Map<Long, List<PhotoInk.Line>> photoInkForStudent() {
        return teacherStillGrading() ? Map.of() : photoInk();
    }

    /** The teacher's recording for this answer (the stored file's name), in place of any other; null = none any more. */
    void commentAloud(String audioKey) {
        this.teacherAudioKey = audioKey;
    }

    /** The recording as the student may have it: like the points, only once the paper has its final grade. */
    String teacherAudioForStudent() {
        return teacherStillGrading() ? null : teacherAudioKey;
    }

    /** Records that hint number {@code number} (1-based) was revealed; asking for an earlier one never lowers the count. */
    public void revealHint(int number) {
        if (number < 1) {
            throw new IllegalArgumentException("hint numbers start at 1, was " + number);
        }
        this.hintsUsed = Math.max(this.hintsUsed, number);
    }

    /** Auto-grades a SINGLE_CHOICE or NUMERIC response: correct answers earn the item's points, wrong ones zero. */
    public void gradeAuto(boolean correct, int awardedPoints) {
        if (item.getType() == QuizItemType.OPEN) {
            throw new IllegalStateException("an open answer is graded by the teacher");
        }
        this.correct = correct;
        this.awardedPoints = requireNonNegative(awardedPoints);
    }

    /** V142: the one try at a wrong answer is spent; {@code points} earned (0 = still wrong). The grade stays as it is. */
    public void recordCorrection(int points, Instant at) {
        if (item.getType() == QuizItemType.OPEN || !Boolean.FALSE.equals(correct) || correctedAt != null) {
            throw new IllegalStateException("only a wrong automatic answer is corrected, once");
        }
        this.correctedPoints = requireNonNegative(points);
        this.correctedAt = Objects.requireNonNull(at, "at");
    }

    /**
     * After the answer key changed: an answer that is right now needs no correction, and a try lost against the old key
     * is given back. Points already earned stay.
     */
    void reviewCorrection() {
        if (Boolean.TRUE.equals(correct) || Integer.valueOf(0).equals(correctedPoints)) {
            this.correctedPoints = null;
            this.correctedAt = null;
        }
    }

    /** The paper's score with what its corrections earned; null = nothing earned (or no score yet). */
    static Integer correctedScore(Integer score, java.util.Collection<ItemResponse> responses) {
        int earned = responses.stream().map(ItemResponse::getCorrectedPoints).filter(Objects::nonNull)
                .mapToInt(Integer::intValue).sum();
        return score == null || earned == 0 ? null : (Integer) (score + earned);
    }

    /** Records the teacher's score for an OPEN response, without a comment. */
    public void gradeManual(int awardedPoints) {
        gradeManual(awardedPoints, null);
    }

    /** Records the teacher's score and comment for an OPEN response; a blank comment clears it. */
    public void gradeManual(int awardedPoints, String comment) {
        requireType(QuizItemType.OPEN);
        this.awardedPoints = requireNonNegative(awardedPoints);
        this.teacherComment = TeacherComment.normalize(comment);
    }

    /**
     * Records the teacher's points for some of an OPEN problem's requirements (null takes them away) and the comment on
     * the whole answer. The answer's points become the sum once every requirement of {@code parts} has some - until
     * then they stay null, so the paper cannot be finalised half graded.
     */
    public void gradeParts(List<QuizItemPart> parts, Map<Long, Integer> grades, String comment) {
        requireType(QuizItemType.OPEN);
        for (Map.Entry<Long, Integer> grade : grades.entrySet()) {
            QuizItemPart part = parts.stream().filter(p -> Objects.equals(p.getId(), grade.getKey())).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("part " + grade.getKey() + " is not one of this item's"));
            Integer points = grade.getValue();
            if (points == null) {
                partPoints.remove(part.getId());
            } else if (points < 0 || points > part.getPoints()) {
                throw new IllegalArgumentException("part " + part.label() + " is worth 0.." + part.getPoints());
            } else {
                partPoints.put(part.getId(), points);
            }
        }
        boolean complete = parts.stream().allMatch(p -> partPoints.containsKey(p.getId()));
        this.awardedPoints = complete ? parts.stream().mapToInt(p -> partPoints.get(p.getId())).sum() : null;
        this.teacherComment = TeacherComment.normalize(comment);
    }

    /**
     * The points as the student and their parent may see them: the teacher's only once the paper has its final grade.
     * Before that - the first grading, or a paper reopened - they may still change. Automatic points always show.
     */
    public Integer pointsForStudent() {
        return teacherStillGrading() ? null : awardedPoints;
    }

    /** The same for the points per requirement; none while the teacher may still change them. */
    Map<Long, Integer> partPointsForStudent() {
        return teacherStillGrading() ? Map.of() : partPoints;
    }

    private boolean teacherStillGrading() {
        return item.getType() == QuizItemType.OPEN && attempt.getStatus() != QuizAttemptStatus.GRADED;
    }

    private void requireType(QuizItemType expected) {
        if (item.getType() != expected) {
            throw new IllegalStateException(
                    "expected a " + expected + " item, was " + item.getType());
        }
    }

    private static int requireNonNegative(int points) {
        if (points < 0) {
            throw new IllegalArgumentException("awardedPoints must not be negative");
        }
        return points;
    }

    private static String requireNonBlank(String value, String field) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(field + " must not be blank");
        }
        return value;
    }
}
