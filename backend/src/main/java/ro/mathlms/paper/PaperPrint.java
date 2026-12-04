package ro.mathlms.paper;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

/**
 * 7.3 (V103): one printing of a test for a class — how many variants, the seed that orders them (a reprint is the same)
 * and the token in the QR code on every sheet.
 */
@Entity
@Table(name = "paper_prints")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PaperPrint {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "quiz_id", nullable = false)
    private Long quizId;

    @Column(name = "teacher_id", nullable = false)
    private Long teacherId;

    @Column(name = "school_class_id")
    private Long schoolClassId;

    @Column(nullable = false)
    private short variants;

    @Column(nullable = false)
    private long seed;

    @Column(nullable = false, length = 32, unique = true)
    private String token;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public PaperPrint(Long quizId, Long teacherId, Long schoolClassId, int variants, long seed, String token,
                      Instant createdAt) {
        PaperVariants.letters(variants); // 1, 2 or 4
        this.quizId = quizId;
        this.teacherId = teacherId;
        this.schoolClassId = schoolClassId;
        this.variants = (short) variants;
        this.seed = seed;
        this.token = token;
        this.createdAt = createdAt;
    }
}
