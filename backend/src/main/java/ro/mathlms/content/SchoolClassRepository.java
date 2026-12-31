package ro.mathlms.content;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/** "Current" = not in the archive: the classes of this school year. */
public interface SchoolClassRepository extends JpaRepository<SchoolClass, Long> {
    /** The classes of this school year. */
    List<SchoolClass> findByArchivedAtIsNull();

    /** The archive. */
    List<SchoolClass> findByArchivedAtIsNotNull();

    /** The ids of every current class (an ADMIN's calendar), without loading the classes. */
    @Query("select c.id from SchoolClass c where c.archivedAt is null")
    List<Long> findCurrentIds();

    /** The ids of the current classes a teacher owns. */
    @Query("select c.id from SchoolClass c where c.teacherId = :teacherId and c.archivedAt is null")
    List<Long> findCurrentIdsOf(@Param("teacherId") Long teacherId);

    /** 7.5: the current classes a teacher owns or co-teaches, by name. */
    @Query(value = """
            select c.* from school_classes c
             where c.archived_at is null
               and (c.teacher_id = :teacherId or exists (select 1 from class_teachers ct
                     where ct.school_class_id = c.id and ct.teacher_id = :teacherId))
             order by c.name
            """, nativeQuery = true)
    List<SchoolClass> findCurrentTaughtBy(@Param("teacherId") Long teacherId);

    /** 7.5: a new class goes in its creator's school (none if they have none). */
    @Modifying(flushAutomatically = true)
    @Query(value = "update school_classes set school_id = (select school_id from users where id = :teacherId)"
            + " where id = :classId", nativeQuery = true)
    int placeInSchoolOf(@Param("classId") Long classId, @Param("teacherId") Long teacherId);

    /** 7.5: a class handed over goes to its new teacher's school; it stays where it is if they have none (an ADMIN). */
    @Modifying(flushAutomatically = true)
    @Query(value = "update school_classes c set school_id = u.school_id from users u"
            + " where c.id = :classId and u.id = :teacherId and u.school_id is not null", nativeQuery = true)
    int moveToSchoolOf(@Param("classId") Long classId, @Param("teacherId") Long teacherId);

    /** 7.5: a class's co-teachers (not its owner). */
    @Query(value = "select teacher_id from class_teachers where school_class_id = :classId order by teacher_id",
            nativeQuery = true)
    List<Long> findCoTeacherIds(@Param("classId") Long classId);

    /**
     * A new school year: the next class stays in the school of the one it follows and keeps its settings (the
     * leaderboard, who grades the simulations and how many a week).
     */
    @Modifying(flushAutomatically = true)
    @Query(value = """
            update school_classes next
               set school_id = old.school_id, leaderboard_enabled = old.leaderboard_enabled,
                   simulation_grading = old.simulation_grading, simulations_per_week = old.simulations_per_week
              from school_classes old where old.id = :fromId and next.id = :toId
            """, nativeQuery = true)
    int copySettings(@Param("fromId") Long fromId, @Param("toId") Long toId);

    /** ... and its co-teachers, each with their right. */
    @Modifying(flushAutomatically = true)
    @Query(value = "insert into class_teachers (school_class_id, teacher_id, permission)"
            + " select :toId, teacher_id, permission from class_teachers where school_class_id = :fromId", nativeQuery = true)
    int copyCoTeachers(@Param("fromId") Long fromId, @Param("toId") Long toId);

    /** ... and its students (not the erased accounts); answers how many. */
    @Modifying(flushAutomatically = true)
    @Query(value = "insert into enrollments (student_id, school_class_id)"
            + " select e.student_id, :toId from enrollments e join users u on u.id = e.student_id"
            + " where e.school_class_id = :fromId and u.role = 'STUDENT' and u.erased_at is null", nativeQuery = true)
    int copyStudents(@Param("fromId") Long fromId, @Param("toId") Long toId);

    /** The demo classes of a teacher (at most one, unless an ADMIN hands them another's). */
    List<SchoolClass> findByTeacherIdAndDemoTrue(Long teacherId);

    Optional<SchoolClass> findByName(String name);

    boolean existsByName(String name);

    /** Whether this account still owns a class (it must hand it over before erasing itself). */
    boolean existsByTeacherId(Long teacherId);

    @Query("select count(b) from Book b where b.schoolClass.id = :classId")
    long countBooks(@Param("classId") Long classId);

    /** Quizzes reserved for this class (a quiz "for everyone" has no class and does not count). */
    @Query("select count(q) from Quiz q where q.schoolClass.id = :classId")
    long countQuizzes(@Param("classId") Long classId);

    /** The tests reserved for this class (not the ones open to everybody). */
    @Query("select q.id from Quiz q where q.schoolClass.id = :classId")
    List<Long> findQuizIds(@Param("classId") Long classId);

    /** „Șterge cu tot conținutul": the exercises, then the chapters, then the books of the class - bulk, in order. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Exercise e where e.chapter.id in"
            + " (select c.id from Chapter c where c.book.id in (select b.id from Book b where b.schoolClass.id = :classId))")
    int deleteExercises(@Param("classId") Long classId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Chapter c where c.book.id in (select b.id from Book b where b.schoolClass.id = :classId)")
    int deleteChapters(@Param("classId") Long classId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Book b where b.schoolClass.id = :classId")
    int deleteBooks(@Param("classId") Long classId);

    /** Bulk, so it runs before the class row is deleted in the same transaction. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Enrollment e where e.schoolClass.id = :classId")
    void deleteEnrollments(@Param("classId") Long classId);

    /**
     * One row per class for the teacher's class list: how many students are enrolled, how many tests are reserved for
     * it, and the mean 1–10 grade of its graded tests, each student counted once per test with their highest grade
     * (practice has no grade; a test worth no points is skipped). The grade is the Romanian one the app shows everywhere:
     * 1 + 9 × the share of points.
     */
    @Query(nativeQuery = true, value = """
            select c.id as classId,
                   (select count(*) from enrollments e where e.school_class_id = c.id) as students,
                   (select count(*) from quizzes q where q.school_class_id = c.id and not q.exit_ticket) as quizzes,
                   (select avg(1 + 9.0 * best.score / m.total)
                      from (select a.quiz_id, max(a.score) as score
                              from quiz_attempts a
                              join quizzes q on q.id = a.quiz_id
                             where q.school_class_id = c.id and a.status = 'GRADED' and a.mode = 'TEST'
                               and a.score is not null
                             group by a.quiz_id, a.student_id) best
                      join (select quiz_id, sum(points) as total from quiz_items where deleted_at is null group by quiz_id) m on m.quiz_id = best.quiz_id
                     where m.total > 0) as average
              from school_classes c
            """)
    List<ClassSummaryRow> summaries();

    interface ClassSummaryRow {
        Long getClassId();

        Long getStudents();

        Long getQuizzes();

        /** Null while the class has no graded test. */
        Double getAverage();
    }
}
