package ro.mathlms.misconception;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import ro.mathlms.enchapter.EnChapter;

import java.time.Instant;

/**
 * One typical mistake of the shared catalogue (V118): a short name ("Adună numărătorii și numitorii"), what to know
 * instead, and the EN chapter where it is learned. Wrong options of many questions point at it
 * ({@code quiz_options.misconception_id}), so the same mistake is followed across tests.
 */
@Entity
@Table(name = "misconceptions")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Misconception {

    public static final int MAX_NAME = 120;
    public static final int MAX_EXPLANATION = 500;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = MAX_NAME)
    private String name;

    @Column(length = MAX_EXPLANATION)
    private String explanation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "en_chapter_id")
    private EnChapter enChapter;

    /** Who added it: they (and an admin) may change or delete it. Null = an erased account. */
    @Column(name = "created_by")
    private Long createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public Misconception(String name, String explanation, EnChapter enChapter, Long createdBy) {
        describe(name, explanation, enChapter);
        this.createdBy = createdBy;
        this.createdAt = Instant.now();
    }

    /** Renames it, rewrites what to know instead (blank = none) and moves it to a chapter (null = none). */
    public void describe(String name, String explanation, EnChapter enChapter) {
        this.name = cleanName(name);
        String text = explanation == null ? "" : explanation.strip();
        if (text.length() > MAX_EXPLANATION) {
            throw new IllegalArgumentException("explanation must be at most " + MAX_EXPLANATION + " characters");
        }
        this.explanation = text.isEmpty() ? null : text;
        this.enChapter = enChapter;
    }

    /** The name as stored: trimmed, inner runs of spaces made one (so two spellings of one mistake meet). */
    public static String cleanName(String name) {
        String clean = name == null ? "" : name.strip().replaceAll("\\s+", " ");
        if (clean.isEmpty()) {
            throw new IllegalArgumentException("name must not be blank");
        }
        if (clean.length() > MAX_NAME) {
            throw new IllegalArgumentException("name must be at most " + MAX_NAME + " characters");
        }
        return clean;
    }
}
