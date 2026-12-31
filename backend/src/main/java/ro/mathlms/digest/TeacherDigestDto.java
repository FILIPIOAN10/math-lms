package ro.mathlms.digest;

import java.time.LocalDate;
import java.util.List;

/** „Săptămâna trecută” for a teacher: one entry per class they teach now, by name. */
public record TeacherDigestDto(LocalDate weekStart, LocalDate weekEnd, List<ClassWeek> classes) {

    /**
     * One class: the papers that waited for the teacher when the week ended, the students who had homework due that week
     * and handed in none of it, and the chapter the class is weakest at (null = too few answers).
     */
    public record ClassWeek(Long classId, String className, int toGrade, List<StudentRef> noHomework,
                            WeakChapter weakest) {
    }

    public record StudentRef(Long studentId, String fullName) {
    }

    /** {@code percent}: the mean of the students' levels at the chapter. */
    public record WeakChapter(String title, int percent) {
    }
}
