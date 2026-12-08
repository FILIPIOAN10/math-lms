package ro.mathlms.content;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface EnrollmentRepository extends JpaRepository<Enrollment, Long> {
    List<Enrollment> findBySchoolClassId(Long schoolClassId);

    List<Enrollment> findByStudentId(Long studentId);

    /**
     * A student's enrollments with the class eagerly fetched (open-in-view is off, so the DTO
     * mapping after the transaction closes must not trigger lazy loads). Ordered by class name.
     */
    @Query("select e from Enrollment e join fetch e.schoolClass"
            + " where e.student.id = :studentId order by e.schoolClass.name")
    List<Enrollment> findByStudentIdFetchClass(@Param("studentId") Long studentId);

    /** Just the ids of the classes a student attends — cheap input for visibility checks. */
    @Query("select e.schoolClass.id from Enrollment e where e.student.id = :studentId")
    List<Long> findClassIdsByStudentId(@Param("studentId") Long studentId);

    boolean existsByStudentIdAndSchoolClassId(Long studentId, Long schoolClassId);

    /** Does the teacher own or co-teach (7.5 {@code class_teachers}) a class the student is enrolled in? */
    @Query(value = """
            select exists (select 1 from enrollments e join school_classes c on c.id = e.school_class_id
                            where e.student_id = :studentId
                              and (c.teacher_id = :teacherId or exists (select 1 from class_teachers ct
                                    where ct.school_class_id = c.id and ct.teacher_id = :teacherId)))
            """, nativeQuery = true)
    boolean studentHasTeacher(@Param("studentId") Long studentId, @Param("teacherId") Long teacherId);

    /** The same for any child of the parent. */
    @Query(value = """
            select exists (select 1 from enrollments e join users s on s.id = e.student_id
                             join school_classes c on c.id = e.school_class_id
                            where s.parent_id = :parentId
                              and (c.teacher_id = :teacherId or exists (select 1 from class_teachers ct
                                    where ct.school_class_id = c.id and ct.teacher_id = :teacherId)))
            """, nativeQuery = true)
    boolean childHasTeacher(@Param("parentId") Long parentId, @Param("teacherId") Long teacherId);

    /** Is any student linked to this parent enrolled in the class? (the parent's right to read it) */
    boolean existsByStudentParentIdAndSchoolClassId(Long parentId, Long schoolClassId);

    /** The classes attended by the children of one parent, each once, ordered by name. */
    @Query("select distinct sc from Enrollment e join e.schoolClass sc"
            + " where e.student.parent.id = :parentId order by sc.name")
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

    /** Every student's class names, for the list of students (a row per enrollment, classes in name order). */
    @Query("select e.student.id as studentId, e.schoolClass.name as className from Enrollment e"
            + " where e.student.erased = false order by e.schoolClass.name")
    List<StudentClassRow> findAllStudentClasses();

    /** {@link #findAllStudentClasses} for these students only (a teacher's list), filtered in the query. */
    @Query("select e.student.id as studentId, e.schoolClass.name as className from Enrollment e"
            + " where e.student.erased = false and e.student.id in :studentIds order by e.schoolClass.name")
    List<StudentClassRow> findStudentClassesOf(@Param("studentIds") java.util.Collection<Long> studentIds);

    interface StudentClassRow {
        Long getStudentId();

        String getClassName();
    }
}
