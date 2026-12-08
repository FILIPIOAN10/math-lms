package ro.mathlms.ingest;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface AiImportRepository extends JpaRepository<AiImport, Long> {

    /**
     * Claims the oldest waiting import. {@code FOR UPDATE SKIP LOCKED} (like the outbox) lets two workers - two app
     * instances, or a tick that overlaps a slow one - never take the same row; the lock lasts until the caller's short
     * claim transaction marks it RUNNING.
     */
    @Query(value = """
            SELECT * FROM ai_imports
            WHERE status = 'QUEUED'
            ORDER BY id
            FOR UPDATE SKIP LOCKED
            LIMIT 1
            """, nativeQuery = true)
    Optional<AiImport> claimNext();

    Optional<AiImport> findByIdAndTeacherId(Long id, Long teacherId);

    /** The teacher's latest finished reading of exactly these pages, to reuse at no cost. */
    Optional<AiImport> findFirstByTeacherIdAndPagesHashAndStatusOrderByIdDesc(Long teacherId, String pagesHash,
                                                                            AiImportStatus status);

    /**
     * Anyone's latest finished AI reading of exactly these pages (app.ai.savings.share-readings): the same official
     * paper or textbook page uploaded by a second teacher costs nothing. Matching needs byte-identical pages. Readings
     * made from a PDF's text layer are not shared: that PDF comes from the browser next to the page images, and nothing
     * proves the two match, so one teacher must never be able to hand another a reading of different pages.
     */
    @Query("select a from AiImport a where a.pagesHash = :pagesHash and a.status = ro.mathlms.ingest.AiImportStatus.DONE "
            + "and (a.provider is null or a.provider <> '" + AiImport.TEXT_LAYER + "') order by a.id desc limit 1")
    Optional<AiImport> findSharedReading(@Param("pagesHash") String pagesHash);

    List<AiImport> findTop20ByTeacherIdOrderByIdDesc(Long teacherId);

    /**
     * Pages one teacher had read since {@code since} (the daily limit). Retries are not new pages; reuses and PDFs read
     * from their own text ({@link AiImport#TEXT_LAYER}) cost nothing.
     */
    @Query("select coalesce(sum(a.pageCount), 0) from AiImport a where a.teacherId = :teacherId and a.createdAt >= :since "
            + "and a.reusedFrom is null and (a.provider is null or a.provider <> '" + AiImport.TEXT_LAYER + "')")
    long pagesSince(@Param("teacherId") Long teacherId, @Param("since") Instant since);

    /** Worked on for too long: the app restarted (or hung) mid-read. */
    List<AiImport> findByStatusAndStartedAtBefore(AiImportStatus status, Instant before);

    /** Imports still holding page files older than {@code before} - not while being read. */
    @Query("""
            select a from AiImport a
            where a.pageKeys <> '[]' and a.createdAt < :before and a.status <> ro.mathlms.ingest.AiImportStatus.RUNNING
            """)
    List<AiImport> withPagesCreatedBefore(@Param("before") Instant before);
}
