package ro.mathlms.quiz;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface QuizItemRepository extends JpaRepository<QuizItem, Long> {

    // --- deleted questions (V93): native, the entity's restriction hides them from every JPQL query ---

    /** A question deleted a moment ago, for "Anulează"; empty if it was never deleted (or is gone for good). */
    @Query(value = "select * from quiz_items where id = :id and deleted_at is not null", nativeQuery = true)
    java.util.Optional<QuizItem> findDeleted(@Param("id") Long id);

    @Query(value = "select id from quiz_items where deleted_at is not null and deleted_at < :before", nativeQuery = true)
    List<Long> findDeletedBefore(@Param("before") java.time.Instant before);

    @Query(value = "select id from quiz_items where quiz_id = :quizId and deleted_at is not null", nativeQuery = true)
    List<Long> findDeletedOfQuiz(@Param("quizId") Long quizId);

    /** Every file the questions hold: their pictures and the parts of pages kept to cut a figure again (V115). */
    @Query(value = "select image_key from quiz_items where id in :ids and image_key is not null "
            + "union all select figure_source_key from quiz_items where id in :ids and figure_source_key is not null",
            nativeQuery = true)
    List<String> imageKeysOf(@Param("ids") Collection<Long> ids);

    @Modifying
    @Query(value = "delete from quiz_options where item_id in :ids", nativeQuery = true)
    int purgeOptions(@Param("ids") Collection<Long> ids);

    @Modifying
    @Query(value = "delete from quiz_item_hints where item_id in :ids", nativeQuery = true)
    int purgeHints(@Param("ids") Collection<Long> ids);

    @Modifying
    @Query(value = "delete from quiz_item_parts where item_id in :ids", nativeQuery = true)
    int purgeParts(@Param("ids") Collection<Long> ids);

    /** Only rows already marked deleted: a live question can never go this way. */
    @Modifying
    @Query(value = "delete from quiz_items where id in :ids and deleted_at is not null", nativeQuery = true)
    int purgeItems(@Param("ids") Collection<Long> ids);

    long countByQuizId(Long quizId);

    /** How many questions of a quiz are of one kind: the OPEN ones are solved on paper and photographed. */
    long countByQuizIdAndType(Long quizId, QuizItemType type);

    /** Which of these chapters have exercises: only those are worth a link from a result. */
    @Query("select distinct e.chapter.id from Exercise e where e.chapter.id in :chapterIds")
    java.util.Set<Long> findChaptersWithExercises(@Param("chapterIds") Collection<Long> chapterIds);

    List<QuizItem> findByQuizIdOrderByPosition(Long quizId);

    /**
     * Maximum score per quiz for a set of quizzes in ONE query (no per-quiz lookups). A quiz without
     * items is simply absent from the result.
     */
    @Query("select new ro.mathlms.quiz.QuizMaxScore(i.quiz.id, sum(i.points))"
            + " from QuizItem i where i.quiz.id in :quizIds group by i.quiz.id")
    List<QuizMaxScore> sumPointsByQuiz(@Param("quizIds") Collection<Long> quizIds);

    /** All items of these quizzes, in one query (the mastery map, E6). */
    List<QuizItem> findByQuizIdIn(Collection<Long> quizIds);

    /** A problem of a test: where it is and its words. */
    interface ProblemStatement {
        Long getQuizId();
        String getStatement();
    }

    /** The problems (questions solved on paper) of these tests. */
    @Query("select i.quiz.id as quizId, i.statement as statement from QuizItem i"
            + " where i.type = ro.mathlms.quiz.QuizItemType.OPEN and i.quiz.id in :quizIds")
    List<ProblemStatement> findProblemsOf(@Param("quizIds") Collection<Long> quizIds);

    /**
     * The problems of every test the students of these classes have or may still get: the classes' own and those for
     * everyone (their homework is always one of these), drafts too. {@code classIds} must not be empty.
     */
    @Query("select q.id as quizId, i.statement as statement from QuizItem i join i.quiz q left join q.schoolClass c"
            + " where i.type = ro.mathlms.quiz.QuizItemType.OPEN and (c is null or c.id in :classIds)")
    List<ProblemStatement> findProblemsForClasses(@Param("classIds") Collection<Long> classIds);

    interface QuizItemCount {
        Long getQuizId();
        long getTotal();
    }

    /** How many items each of these quizzes has, in one query (quizzes with none are missing). */
    @Query("select i.quiz.id as quizId, count(i) as total from QuizItem i where i.quiz.id in :quizIds group by i.quiz.id")
    List<QuizItemCount> countItemsByQuizIds(@Param("quizIds") Collection<Long> quizIds);
}
