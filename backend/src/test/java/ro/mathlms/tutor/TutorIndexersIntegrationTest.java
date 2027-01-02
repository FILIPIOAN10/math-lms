package ro.mathlms.tutor;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.enchapter.EnArea;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterExample;
import ro.mathlms.enchapter.EnChapterExampleRepository;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.ingest.ExtractionException;
import ro.mathlms.ingest.TextEmbedder;
import ro.mathlms.tutor.TutorClient.IndexReport;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The two indexes on real Postgres + pgvector, with made-up vectors: only what is new or changed is embedded (each text
 * is paid for), what is taken back goes, and a failure loses nothing. The database is shared with other tests, so only
 * this test's own rows are looked at.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class TutorIndexersIntegrationTest {

    /** Counts what it is asked for; the first number of a vector is the length of its text. */
    private static final class FakeEmbedder implements TextEmbedder {
        private final List<String> embedded = new ArrayList<>();
        private String model = "fake-1";
        private boolean down;

        @Override
        public String model() {
            return model;
        }

        @Override
        public List<float[]> embedDocuments(List<String> texts) throws ExtractionException {
            if (down) {
                throw new ExtractionException("Google nu răspunde acum.");
            }
            embedded.addAll(texts);
            return texts.stream().map(text -> {
                float[] vector = new float[1536];
                vector[0] = text.length();
                return vector;
            }).toList();
        }

        @Override
        public float[] embedQuestion(String question) {
            throw new AssertionError("the indexes search for nothing");
        }
    }

    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate transaction;
    @Autowired private EnChapterRepository chapterRepository;
    @Autowired private EnChapterExampleRepository exampleRepository;

    private final FakeEmbedder embedder = new FakeEmbedder();
    private SimilarIndexer similar;
    private LessonIndexer lessons;
    private EnChapter chapter;

    @BeforeEach
    void setUp() {
        similar = new SimilarIndexer(jdbc, transaction, embedder);
        lessons = new LessonIndexer(jdbc, transaction, embedder);
        String base36 = "0000000" + Long.toString(System.nanoTime() / 100, 36).toUpperCase();
        chapter = chapterRepository.save(new EnChapter("A" + base36.substring(base36.length() - 7), "Ordinea operațiilor",
                EnArea.ALGEBRA, 971, null));
    }

    private long example(String statement) {
        return exampleRepository.save(new EnChapterExample(chapter, 1, statement, "rezolvare")).getId();
    }

    private List<String> similarRow(long exampleId) {
        return jdbc.queryForList("SELECT embedded_with || ' ' || content_hash FROM similar_index WHERE example_id = ?",
                String.class, exampleId);
    }

    @Test
    void onlyNewAndChangedStatementsAreEmbedded() {
        long id = example("  Calculează $2+3$. ![un desen](poza:7?x=0.1) ");
        similar.run();
        assertThat(embedder.embedded).contains("Calculează $2+3$. [figură: un desen]");
        assertThat(similarRow(id)).containsExactly("fake-1 " + PassageText.hash("Calculează $2+3$. [figură: un desen]"));

        embedder.embedded.clear();
        IndexReport again = similar.run();
        assertThat(again.inserted()).isZero();
        assertThat(again.removed()).isZero();
        assertThat(embedder.embedded).isEmpty();

        jdbc.update("UPDATE en_chapter_examples SET statement = 'Calculează $2+4$.' WHERE id = ?", id);
        assertThat(similar.run()).extracting(IndexReport::inserted, IndexReport::removed).containsExactly(1, 1);
        assertThat(embedder.embedded).containsExactly("Calculează $2+4$.");
        assertThat(similarRow(id)).containsExactly("fake-1 " + PassageText.hash("Calculează $2+4$."));
    }

    @Test
    void aBlankStatementLeavesAndAnotherModelEmbedsAgain() {
        long id = example("Aflați $x$.");
        similar.run();
        embedder.model = "fake-2";
        similar.run();
        assertThat(similarRow(id)).containsExactly("fake-2 " + PassageText.hash("Aflați $x$."));

        jdbc.update("UPDATE en_chapter_examples SET statement = '  ' WHERE id = ?", id);
        similar.run();
        assertThat(similarRow(id)).isEmpty();
    }

    @Test
    void whileGoogleIsDownAChangedStatementKeepsItsOldRow() {
        long id = example("Aflați $y$.");
        similar.run();
        jdbc.update("UPDATE en_chapter_examples SET statement = 'Aflați $z$.' WHERE id = ?", id);
        embedder.down = true;

        assertThatThrownBy(similar::run).isInstanceOf(TutorException.class).hasMessage("Google nu răspunde acum.");

        assertThat(similarRow(id)).containsExactly("fake-1 " + PassageText.hash("Aflați $y$."));
    }

    private void lesson(String status, boolean shown, String markdown) {
        jdbc.update("""
                INSERT INTO en_chapter_lessons (chapter_id, markdown, claims_json, sources_json, status)
                VALUES (?, ?, '[]', '[]', ?)
                ON CONFLICT (chapter_id) DO UPDATE SET markdown = excluded.markdown, status = excluded.status""",
                chapter.getId(), markdown, status);
        jdbc.update("UPDATE en_chapters SET lesson_published = ? WHERE id = ?", shown, chapter.getId());
    }

    private List<String> lessonRows() {
        return jdbc.queryForList("""
                SELECT position || ' ' || content FROM tutor_chunks
                WHERE chapter_id = ? AND source = 'LESSON' ORDER BY position""", String.class, chapter.getId());
    }

    @Test
    void onlyAnApprovedAndShownLessonIsIndexedAndItLeavesWhenTakenBack() {
        lesson("draft", true, "## Ideea\nText.");
        lessons.run();
        lesson("approved", false, "## Ideea\nText.");
        lessons.run();
        assertThat(lessonRows()).isEmpty();

        lesson("approved", true, "## Ideea\nText.\n## Recapitulare\nFinal.");
        lessons.run();
        assertThat(lessonRows()).containsExactly("1 Ideea\n\nText.", "2 Recapitulare\n\nFinal.");
        assertThat(embedder.embedded).contains("Ordinea operațiilor\n\nIdeea\n\nText.");

        lesson("approved", false, "## Ideea\nText.");
        embedder.down = true;  // taking a lesson back needs no model
        lessons.run();
        assertThat(lessonRows()).isEmpty();
    }

    @Test
    void anEditedLessonEmbedsOnlyItsNewPassagesAndMovesTheOthers() {
        lesson("approved", true, "## Ideea\nText.\n## Recapitulare\nFinal.");
        lessons.run();
        embedder.embedded.clear();

        lesson("approved", true, "## Noutate\nÎnceput.\n## Recapitulare\nFinal.\n## Ideea\nText.");
        lessons.run();

        assertThat(embedder.embedded).containsExactly("Ordinea operațiilor\n\nNoutate\n\nÎnceput.");
        assertThat(lessonRows()).containsExactly("1 Noutate\n\nÎnceput.", "2 Recapitulare\n\nFinal.", "3 Ideea\n\nText.");
    }
}
