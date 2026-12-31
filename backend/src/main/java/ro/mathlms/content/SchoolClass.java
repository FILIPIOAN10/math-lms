package ro.mathlms.content;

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
 * Top of the content hierarchy: a class / study year (e.g. "Clasa a 9-a"). Students
 * enroll into a {@code SchoolClass}; it groups the {@code Book}s taught at that level.
 * Named {@code SchoolClass} rather than {@code Class} to avoid clashing with
 * {@link java.lang.Class}.
 */
@Entity
@Table(name = "school_classes")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class SchoolClass {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 120)
    private String name;

    @Column(length = 500)
    private String description;

    /** The teacher who owns the class (sees and changes it); null = only ADMINs see it until it is given to someone. */
    @Column(name = "teacher_id")
    private Long teacherId;

    /** Set once the school year is over and the class is in the archive: only its teachers still read it (V125). */
    @Column(name = "archived_at")
    private Instant archivedAt;

    /** What the class was called before the archive put the school year next to its name; null outside the archive. */
    @Column(name = "name_before_archive", length = 120)
    private String nameBeforeArchive;

    /** V140: a teacher's „Clasă de probă", with made-up students only; it goes with them (demo/DemoClassService). */
    @Column(nullable = false, updatable = false)
    private boolean demo;

    public SchoolClass(String name, String description) {
        this.name = requireNonBlank(name, "name");
        this.description = description;
    }

    static SchoolClass demo(String name, String description) {
        SchoolClass schoolClass = new SchoolClass(name, description);
        schoolClass.demo = true;
        return schoolClass;
    }

    /** Hands the class to another teacher (an ADMIN's decision); null leaves it to the ADMINs. */
    public void assignTeacher(Long teacherId) {
        this.teacherId = teacherId;
    }

    /** Updates the editable fields (name stays unique across classes). */
    public void update(String name, String description) {
        this.name = requireNonBlank(name, "name");
        this.description = description;
    }

    public boolean isArchived() {
        return archivedAt != null;
    }

    /** Puts the class in the archive under a name that says its year, so the plain one is free for next year's class. */
    void archive(String archiveName, Instant now) {
        if (isArchived()) {
            throw new IllegalStateException("The class is already in the archive");
        }
        nameBeforeArchive = name;
        name = requireNonBlank(archiveName, "archiveName");
        archivedAt = now;
    }

    /** Takes the class out of the archive under this name. */
    void restore(String name) {
        this.name = requireNonBlank(name, "name");
        nameBeforeArchive = null;
        archivedAt = null;
    }

    private static String requireNonBlank(String value, String field) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(field + " must not be blank");
        }
        return value;
    }
}
