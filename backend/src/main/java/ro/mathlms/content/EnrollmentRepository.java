package ro.mathlms.content;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

/**
 * Who is in which class. A class in the archive keeps its list of students, for its teachers to read; for the students
 * and their parents it is as if they had left it, so whatever asks "what may they see" goes through the queries that say
 * "attends" or "now" - the plain {@code findBySchoolClassId...} ones are the class's own list.
 */
public interface EnrollmentRepository extends JpaRepository<Enrollment, Long> {
    List<Enrollment> findBySchoolClassId(Long schoolClassId);

    List<Enrollment> findByStudentId(Long studentId);

    /**
     * The student's enrollments in the classes they attend now, with the class eagerly fetched (open-in-view is off, so
     * the DTO mapping after the transaction closes must not trigger lazy loads). Ordered by class name.
     */
    @Query("select e from Enrollment e join fetch e.schoolClass"
            + " where e.student.id = :studentId and e.schoolClass.archivedAt is null order by e.schoolClass.name")
    List<Enrollment> findByStudentIdFetchClass(@Param("studentId") Long studentId);

    /** Just the ids of the classes a student attends now — cheap input for visibility checks. */
    @Query("select e.schoolClass.id from Enrollment e"
            + " where e.student.id = :studentId and e.schoolClass.archivedAt is null")
    List<Long> findClassIdsByStudentId(@Param("studentId") Long studentId);

    /** Does the student attend the class now? Not once the class is in the archive. */
    @Query("select count(e) > 0 from Enrollment e"
            + " where e.student.id = :studentId and e.schoolClass.id = :classId and e.schoolClass.archivedAt is null")
    boolean attends(@Param("studentId") Long studentId, @Param("classId") Long classId);

    /** Is the student on the class's list, in the archive or not? (the teacher's reading; one enrollment per class) */
    boolean existsByStudentIdAndSchoolClassId(Long studentId, Long schoolClassId);

    /**
     * Were they in a class, and is every one of them in the archive by now? They left, or the school year is over and the
     * next one has not begun.
     */
    @Query(value = """
            select count(*) > 0 and count(*) filter (where c.archived_at is null) = 0
              from enrollments e join school_classes c on c.id = e.school_class_id where e.student_id = :studentId
            """, nativeQuery = true)
    boolean hasOnlyArchivedClasses(@Param("studentId") Long studentId);

    /** Does the teacher own or co-teach (7.5 {@code class_teachers}) a class the student attends now? */
    @Query(value = """
            select exists (select 1 from enrollments e join school_classes c on c.id = e.school_class_id
                            where e.student_id = :studentId and c.archived_at is null
                              and (c.teacher_id = :teacherId or exists (select 1 from class_teachers ct
                                    where ct.school_class_id = c.id and ct.teacher_id = :teacherId)))
            """, nativeQuery = true)
    boolean studentHasTeacher(@Param("studentId") Long studentId, @Param("teacherId") Long teacherId);

    /** {@link #studentHasTeacher}, or did in a class that is in the archive by now. */
    @Query(value = """
            select exists (select 1 from enrollments e join school_classes c on c.id = e.school_class_id
                            where e.student_id = :studentId
                              and (c.teacher_id = :teacherId or exists (select 1 from class_teachers ct
                                    where ct.school_class_id = c.id and ct.teacher_id = :teacherId)))
            """, nativeQuery = true)
    boolean studentHasOrHadTeacher(@Param("studentId") Long studentId, @Param("teacherId") Long teacherId);

    /** Does any student linked to this parent attend the class now? (the parent's right to read it) */
    @Query("select count(e) > 0 from Enrollment e"
            + " where e.student.parent.id = :parentId and e.schoolClass.id = :classId and e.schoolClass.archivedAt is null")
    boolean childAttends(@Param("parentId") Long parentId, @Param("classId") Long classId);

    /** The classes the children of one parent attend now, each once, ordered by name. */
    @Query("select distinct sc from Enrollment e join e.schoolClass sc"
            + " where e.student.parent.id = :parentId and sc.archivedAt is null order by sc.name")
    List<SchoolClass> findClassesOfChildrenOf(@Param("parentId") Long parentId);

    /** GDPR erasure: drop which classes a student attended (personal, not retained). */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Enrollment e where e.student.id = :userId")
    void deleteByStudentId(@Param("userId") Long userId);

    /**
     * Roster of a class with the student eagerly fetched, so the DTO mapping can read the
     * student's name/email after the transaction closes (open-in-view is off). Ordered by name.
     */
    @Query("select e from Enrollment e join fetch e.student"
            + " where e.schoolClass.id = :classId order by e.student.fullName")
    List<Enrollment> findBySchoolClassIdFetchStudent(@Param("classId") Long classId);

    /** {@link #findBySchoolClassIdFetchStudent} for several classes in one query - the homework list's rosters. */
    @Query("select e from Enrollment e join fetch e.student"
            + " where e.schoolClass.id in :classIds order by e.student.fullName")
    List<Enrollment> findBySchoolClassIdInFetchStudent(@Param("classIds") java.util.Collection<Long> classIds);

    /** The classes every student attends now, by name, for the list of students (a row per enrollment, in name order). */
    @Query("select e.student.id as studentId, e.schoolClass.name as className from Enrollment e"
            + " where e.student.erased = false and e.schoolClass.archivedAt is null order by e.schoolClass.name")
    List<StudentClassRow> findAllStudentClasses();

    /** {@link #findAllStudentClasses} for these students only (a teacher's list), filtered in the query. */
    @Query("select e.student.id as studentId, e.schoolClass.name as className from Enrollment e"
            + " where e.student.erased = false and e.student.id in :studentIds and e.schoolClass.archivedAt is null"
            + " order by e.schoolClass.name")
    List<StudentClassRow> findStudentClassesOf(@Param("studentIds") java.util.Collection<Long> studentIds);

    interface StudentClassRow {
        Long getStudentId();

        String getClassName();
    }
}
