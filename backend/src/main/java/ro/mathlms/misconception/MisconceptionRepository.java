package ro.mathlms.misconception;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import ro.mathlms.quiz.QuizOption;

import java.util.Collection;
import java.util.List;

public interface MisconceptionRepository extends JpaRepository<Misconception, Long> {

    @Query("select m from Misconception m left join fetch m.enChapter order by lower(m.name)")
    List<Misconception> findAllWithChapter();

    List<Misconception> findByNameIgnoreCase(String name);

    /** How many options each entry tags: rows of (misconception id, count). */
    @Query("select o.misconceptionId, count(o) from QuizOption o where o.misconceptionId is not null "
            + "group by o.misconceptionId")
    List<Object[]> countOptions();

    /** The tagged options of one test, for its statistics page. */
    @Query("select new ro.mathlms.misconception.MisconceptionDtos$OptionTagDto(o.id, o.misconceptionId) "
            + "from QuizOption o where o.item.quiz.id = :quizId and o.misconceptionId is not null")
    List<MisconceptionDtos.OptionTagDto> findTagsOfQuiz(@Param("quizId") Long quizId);

    /** Every question (not deleted) with an option tagged with one of these entries, once per entry. */
    @Query("select distinct new ro.mathlms.misconception.TaggedItem(o.misconceptionId, i.id, i.quiz.id, i.statement) "
            + "from QuizOption o join o.item i where o.misconceptionId in :ids and i.deletedAt is null")
    List<TaggedItem> findTaggedItems(@Param("ids") Collection<Long> misconceptionIds);

    /** The wrong options with an explanation but no tag yet: what the teacher groups into the catalogue. */
    @Query("select o from QuizOption o join fetch o.item i join fetch i.quiz "
            + "where o.mistake is not null and o.misconceptionId is null and o.correct = false and i.deletedAt is null")
    List<QuizOption> findUntaggedExplained();

    /**
     * The tagged wrong options these students chose in a test paper they handed in. Never a practice: it shows the right
     * option at once and lets the student switch to it, so what it keeps is neither a mistake nor a fix.
     */
    @Query("select new ro.mathlms.misconception.MisconceptionHit(a.student.id, o.misconceptionId, a.quiz.id, "
            + "a.submittedAt, true, r.confidence) "
            + "from ItemResponse r join r.attempt a join r.selectedOption o "
            + "where o.misconceptionId is not null and a.submittedAt is not null "
            + "and a.mode = ro.mathlms.quiz.AttemptMode.TEST and a.student.id in :studentIds")
    List<MisconceptionHit> findWrongHits(@Param("studentIds") Collection<Long> studentIds);

    /**
     * The right answers these students handed in, in a test (never a practice, as above), to questions that have a
     * tagged wrong option: mistakes avoided.
     */
    @Query("select distinct new ro.mathlms.misconception.MisconceptionHit(a.student.id, o.misconceptionId, a.quiz.id, "
            + "a.submittedAt, false, r.confidence) "
            + "from ItemResponse r join r.attempt a, QuizOption o "
            + "where o.item.id = r.item.id and o.misconceptionId is not null and r.correct = true "
            + "and a.submittedAt is not null and a.mode = ro.mathlms.quiz.AttemptMode.TEST "
            + "and a.student.id in :studentIds")
    List<MisconceptionHit> findRightHits(@Param("studentIds") Collection<Long> studentIds);

    /** Which of these statements the students already met in a test (any attempt): a catch-up gives others first. */
    @Query("select distinct r.item.statement from ItemResponse r "
            + "where r.attempt.student.id in :studentIds and r.item.statement in :statements")
    List<String> findStatementsSeenBy(@Param("studentIds") Collection<Long> studentIds,
                                      @Param("statements") Collection<String> statements);
}
