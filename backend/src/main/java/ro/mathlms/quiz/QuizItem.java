package ro.mathlms.quiz;

import ro.mathlms.content.Chapter;
import ro.mathlms.enchapter.EnChapter;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.SQLRestriction;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * One subiect within a {@link Quiz}. {@code position} fixes the order (s1, s2, s3…);
 * {@code type} decides how it is answered and graded. {@code statement} is LaTeX.
 * {@code points} is the maximum score for this item. {@code solution} is an optional
 * barem / reference answer (mainly for OPEN items the teacher grades by hand).
 */
@Entity
@Table(name = "quiz_items")
@SQLRestriction("deleted_at is null")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class QuizItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "quiz_id", nullable = false)
    private Quiz quiz;

    @Column(nullable = false)
    private int position;

    /** Set = deleted, still restorable for a while ("Anulează"); every read of the app skips it (V93). */
    @Column(name = "deleted_at")
    private java.time.Instant deletedAt;

    @Column(name = "deleted_by")
    private Long deletedBy;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private QuizItemType type;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String statement;

    @Column(nullable = false)
    private int points;

    @Column(columnDefinition = "TEXT")
    private String solution;

    /** Overrides the quiz's chapter for this question (E6 mastery map); {@code null} = the quiz's chapter. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "chapter_id")
    private Chapter chapter;

    /**
     * The EN chapter page chosen by the teacher for this question, or {@code null} = the default for its place on the
     * paper (see {@link EnChapterLinks}).
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "en_chapter_id")
    private EnChapter enChapter;

    /**
     * The heading this question sits under (EN style: "SUBIECTUL I", optionally followed on new lines by the
     * instruction under it), or {@code null}. Layout and numbering only - points and grading stay per question.
     */
    @Column(length = MAX_SECTION)
    private String section;

    /** The stored name of the picture shown under the statement, or {@code null}. */
    @Column(name = "image_key", length = 200)
    private String imageKey;

    /**
     * The part of the imported page around the figure (a stored file next to the pictures), kept so the figure can be
     * cut again after the page photos are deleted; null for a picture the teacher uploaded (V115).
     */
    @Column(name = "figure_source_key", length = 200)
    private String figureSourceKey;

    /** Where the picture was cut inside {@link #figureSourceKey}: "ymin,xmin,ymax,xmax" on 0-1000. */
    @Column(name = "figure_source_box", length = 40)
    private String figureSourceBox;

    /** The YouTube id of the explanation on video ({@link ro.mathlms.common.VideoLink}); part of the barem. Null = none. */
    @Column(name = "video_id", length = 20)
    private String videoId;

    /** Imported with "[imagine]" and still waiting for its picture; cleared when one is attached. */
    @Column(name = "image_required", nullable = false)
    private boolean imageRequired;

    /** The right answer of a NUMERIC question, as the teacher wrote it; compared by value ({@link NumericAnswer}). */
    @Column(name = "numeric_answer", length = NumericAnswer.MAX_LENGTH)
    private String numericAnswer;

    /** In a „Test asemănător” (V85): the question of the old paper this one stands in for; null = none. */
    @Column(name = "follow_up_of_item_id")
    private Long followUpOfItemId;

    /** Asked again in a later homework (V124): the older question this is a copy of; null = a question of its own. */
    @Column(name = "repeats_item_id")
    private Long repeatsItemId;

    /** The most characters a section heading (with its instruction) may have - the column's length. */
    public static final int MAX_SECTION = 300;

    /** The most hints one item may carry. */
    public static final int MAX_HINTS = 5;

    public QuizItem(Quiz quiz, int position, QuizItemType type, String statement,
                    int points, String solution) {
        this.quiz = Objects.requireNonNull(quiz, "quiz");
        this.type = Objects.requireNonNull(type, "type");
        this.statement = requireNonBlank(statement, "statement");
        this.position = position;
        this.points = requireNonNegative(points);
        this.solution = solution;
    }

    /** Updates the editable fields; the owning quiz and the type do not change here. */
    public void update(int position, String statement, int points, String solution) {
        this.position = position;
        this.statement = requireNonBlank(statement, "statement");
        this.points = requireNonNegative(points);
        this.solution = solution;
    }

    /** The clip that explains the solution, by its id; {@code null} takes it away. */
    public void explainOnVideo(String videoId) {
        this.videoId = videoId;
    }

    /**
     * Another kind of question with the same statement (a grilă turned into a problem, say). Only the service decides
     * when that is safe - a draft nobody took; a numeric answer does not outlive the numeric type.
     */
    public void changeType(QuizItemType type) {
        this.type = Objects.requireNonNull(type, "type");
        if (type != QuizItemType.NUMERIC) {
            this.numericAnswer = null;
        }
    }

    /** Sets the right answer of a NUMERIC question; only a number will do. */
    public void expectNumber(String answer) {
        if (type != QuizItemType.NUMERIC) {
            throw new IllegalStateException("Only a numeric question has a numeric answer, was " + type);
        }
        if (NumericAnswer.parse(answer).isEmpty()) {
            throw new IllegalArgumentException("not a number: " + answer);
        }
        this.numericAnswer = answer.strip();
    }

    /** A new place in the test, nothing else about the question changing. */
    public void moveTo(int position) {
        this.position = position;
    }

    /** Tags this question with its own chapter, or ({@code null}) lets it inherit the quiz's. */
    public void tagChapter(Chapter chapter) {
        this.chapter = chapter;
    }

    /** Points this question at an EN chapter page, or ({@code null}) back at the default for its place. */
    public void pointToEnChapter(EnChapter chapter) {
        this.enChapter = chapter;
    }

    /** Shows {@code key}'s picture under the statement; the question no longer waits for one. */
    public void attachImage(String key) {
        if (key == null || key.isBlank()) {
            throw new IllegalArgumentException("image key must not be blank");
        }
        this.imageKey = key;
        this.imageRequired = false;
    }

    /** Takes the picture away and returns its stored name (to delete the file), or null when there was none. */
    public String removeImage() {
        String old = imageKey;
        this.imageKey = null;
        return old;
    }

    /** Keeps the part of the page {@code key} the picture was cut from, and where in it ({@code box}, 0-1000). */
    public void keepFigureSource(String key, List<Integer> box) {
        if (key == null || key.isBlank()) {
            throw new IllegalArgumentException("figure source key must not be blank");
        }
        this.figureSourceKey = key;
        moveFigureBox(box);
    }

    /** The picture was cut again from the kept part, at {@code box}. */
    public void moveFigureBox(List<Integer> box) {
        if (box == null || box.size() != 4) {
            throw new IllegalArgumentException("a figure box has four numbers");
        }
        this.figureSourceBox = box.stream().map(String::valueOf).collect(Collectors.joining(","));
    }

    /** Forgets the kept part (the picture was replaced or removed); its stored name, to delete the file, or null. */
    public String removeFigureSource() {
        String old = figureSourceKey;
        this.figureSourceKey = null;
        this.figureSourceBox = null;
        return old;
    }

    /** Where the picture sits inside the kept part, or null when nothing was kept. */
    public List<Integer> getFigureSourceBox() {
        if (figureSourceKey == null || figureSourceBox == null) {
            return null;
        }
        return Arrays.stream(figureSourceBox.split(",")).map(Integer::valueOf).toList();
    }

    /** Marks a question that still needs its picture (import "[imagine]"). */
    public void requireImage(boolean required) {
        this.imageRequired = required && imageKey == null;
    }

    /** Stands in for this question of the paper the test follows up (V85). */
    public void standInFor(Long itemId) {
        this.followUpOfItemId = itemId;
    }

    /** This is {@code older} asked again: to the student the two are one question. */
    public void repeat(QuizItem older) {
        this.repeatsItemId = older.questionId();
    }

    /** The same for a question and for every time it was asked again. */
    public Long questionId() {
        return repeatsItemId != null ? repeatsItemId : id;
    }

    /** Each question once: of one asked again, only the latest copy. */
    public static Collection<QuizItem> once(Collection<QuizItem> items) {
        return items.stream().collect(Collectors.toMap(QuizItem::questionId, Function.identity(),
                (a, b) -> a.getId() > b.getId() ? a : b, LinkedHashMap::new)).values();
    }

    /** Puts this question under a heading; blank = no heading. */
    public void placeInSection(String section) {
        String trimmed = section == null ? null : section.strip();
        if (trimmed != null && trimmed.length() > MAX_SECTION) {
            throw new IllegalArgumentException("section must be at most " + MAX_SECTION + " characters");
        }
        this.section = trimmed == null || trimmed.isEmpty() ? null : trimmed;
    }

    private static int requireNonNegative(int points) {
        if (points < 0) {
            throw new IllegalArgumentException("points must not be negative");
        }
        return points;
    }

    private static String requireNonBlank(String value, String field) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(field + " must not be blank");
        }
        return value;
    }

    /** Out of every list and every score, but the row and its options stay until the purge. */
    public void softDelete(java.time.Instant at, Long by) {
        this.deletedAt = at;
        this.deletedBy = by;
    }

    public void restore() {
        this.deletedAt = null;
        this.deletedBy = null;
    }
}
