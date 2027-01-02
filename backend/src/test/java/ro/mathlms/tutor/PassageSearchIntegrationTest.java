package ro.mathlms.tutor;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.ingest.ExtractionException;
import ro.mathlms.ingest.TextEmbedder;
import ro.mathlms.tutor.PassageSearch.Found;
import ro.mathlms.tutor.PassageSearch.Passage;
import ro.mathlms.tutor.PassageSearch.Refusal;
import ro.mathlms.tutor.PassageSearch.Strategy;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.assertj.core.api.Assertions.within;

/**
 * The search on real Postgres + pgvector. Every vector is one angle, so a passage is as far from the question as its
 * angle is from 0: the distances are chosen, not hoped for. Each test rolls back what it did to the shared database.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@Transactional
class PassageSearchIntegrationTest {

    private static final String SLOT = "I.2";

    /** The question is at distance 0; a text that says "regula" is at the angle of the rules' own passages. */
    private final TextEmbedder embedder = new TextEmbedder() {
        @Override
        public String model() {
            return "fake";
        }

        @Override
        public List<float[]> embedDocuments(List<String> texts) {
            throw new AssertionError("the search stores nothing");
        }

        @Override
        public float[] embedQuestion(String question) throws ExtractionException {
            if (question.equals("cade")) {
                throw new ExtractionException("Google nu răspunde acum.");
            }
            return vector(question.contains("regula") ? 1.0 : 0.0);
        }
    };

    @Autowired private JdbcTemplate jdbc;
    private PassageSearch search;

    @BeforeEach
    void emptyBook() {
        jdbc.update("DELETE FROM tutor_chunks");
        jdbc.update("DELETE FROM en_chapter_slots");
        search = new PassageSearch(jdbc, embedder, 4, 0.48);
    }

    private static float[] vector(double distance) {
        double cosine = 1 - distance;
        float[] vector = new float[1536];
        vector[0] = (float) cosine;
        vector[1] = (float) Math.sqrt(1 - cosine * cosine);
        return vector;
    }

    private long page(String code) {
        List<Long> known = jdbc.queryForList("SELECT id FROM en_chapters WHERE code = ?", Long.class, code);
        return known.isEmpty() ? jdbc.queryForObject("""
                INSERT INTO en_chapters (code, title, area, position) VALUES (?, ?, 'ALGEBRA', 990) RETURNING id""",
                Long.class, code, "Pagina " + code) : known.getFirst();
    }

    private void chunk(String code, String source, double distance, String content) {
        StringBuilder literal = new StringBuilder("[");
        for (float value : vector(distance)) {
            literal.append(literal.length() == 1 ? "" : ",").append(value);
        }
        jdbc.update("""
                INSERT INTO tutor_chunks (chapter_id, kind, position, content, content_hash, embedded_with, embedding,
                                          source, source_name, book_page)
                VALUES (?, 'THEORY', 1, ?, ?, 'fake', ?::vector, ?, 'Manual clasa a VI-a', 7)""",
                page(code), content, PassageText.hash(content), literal.append("]").toString(), source);
    }

    private void slotLinksTo(String code) {
        jdbc.update("INSERT INTO en_chapter_slots (slot, chapter_id) VALUES (?, ?)", SLOT, page(code));
    }

    private static List<String> contents(Found found) {
        return found.passages().stream().map(Passage::content).toList();
    }

    @Test
    void theNearestPassagesComeFirstAndOnlyAsManyAsAsked() {
        chunk("Z1", "PHOTO", 0.30, "al treilea");
        chunk("Z2", "PHOTO", 0.10, "primul");
        chunk("Z1", "PHOTO", 0.20, "al doilea");
        chunk("Z1", "PHOTO", 0.40, "al patrulea");
        chunk("Z1", "PHOTO", 0.45, "al cincilea");

        Found found = search.find("întrebare", null, null);

        assertThat(contents(found)).containsExactly("primul", "al doilea", "al treilea", "al patrulea");
        assertThat(found.passages()).extracting(Passage::n).containsExactly(1, 2, 3, 4);
        assertThat(found.strategy()).isEqualTo(Strategy.VECTOR);
        assertThat(found.bestDistance()).isCloseTo(0.10, within(1e-6));
        assertThat(found.usable()).isTrue();
    }

    @Test
    void anEmptyBookAndAFarPassageAreRefusedEachWithItsReason() {
        assertThat(search.find("întrebare", SLOT, null))
                .isEqualTo(new Found(Strategy.VECTOR, List.of(), null, Refusal.NO_PASSAGES));

        chunk("Z1", "PHOTO", 0.50, "departe");
        Found far = search.find("întrebare", null, null);
        assertThat(far.refusal()).isEqualTo(Refusal.TOO_FAR);
        assertThat(far.usable()).isFalse();
    }

    @Test
    void aTrustedExamPositionGivesTheFirstTwoPassagesEvenOfAPageBelow() {
        slotLinksTo("ZS5");
        chunk("ZS5P1", "PHOTO", 0.14, "pagina, 1");
        chunk("ZS5", "PHOTO", 0.15, "pagina, 2");
        chunk("ZS5", "PHOTO", 0.16, "pagina, 3");
        chunk("ZI", "PHOTO", 0.10, "alt capitol");
        chunk("ZS51", "PHOTO", 0.12, "alta cu nume asemănător");

        Found found = search.find("întrebare", SLOT, null);

        assertThat(found.strategy()).isEqualTo(Strategy.SLOT);
        assertThat(contents(found)).containsExactly("pagina, 1", "pagina, 2", "alt capitol", "alta cu nume asemănător");
        assertThat(found.bestDistance()).isNull();
        assertThat(found.passages()).extracting(Passage::distance).containsOnlyNulls();
        assertThat(found.usable()).isTrue();
    }

    @Test
    void anExamPositionAboutSomethingElseOrWithoutTextIsNotTrusted() {
        slotLinksTo("Z1");
        chunk("Z2", "PHOTO", 0.10, "potrivit");
        assertThat(search.find("întrebare", SLOT, null).strategy()).isEqualTo(Strategy.VECTOR);

        chunk("Z1", "PHOTO", 0.16, "pagina poziției");
        Found found = search.find("întrebare", SLOT, null);
        assertThat(found.strategy()).isEqualTo(Strategy.VECTOR);
        assertThat(contents(found)).containsExactly("potrivit", "pagina poziției");
        assertThat(search.find("întrebare", "III.9", null).strategy()).isEqualTo(Strategy.VECTOR);
    }

    @Test
    void atMostTwoApprovedLessonsComeFirstWhenTheyAreAboutAsNear() {
        chunk("Z1", "PHOTO", 0.10, "carte");
        chunk("Z1", "LESSON", 0.11, "lecția 1");
        chunk("Z1", "LESSON", 0.12, "lecția 2");
        chunk("Z1", "LESSON", 0.125, "lecția 3");
        assertThat(contents(search.find("întrebare", null, null)))
                .containsExactly("lecția 1", "lecția 2", "carte", "lecția 3");

        jdbc.update("DELETE FROM tutor_chunks WHERE source = 'LESSON'");
        chunk("Z1", "LESSON", 0.14, "lecția departe");
        assertThat(contents(search.find("întrebare", null, null))).containsExactly("carte", "lecția departe");
    }

    @Test
    void theRulesTakeTurnsWithTheStatementAndDoNotChangeTheDistance() {
        chunk("Z1", "PHOTO", 0.10, "enunț 1");
        chunk("Z1", "PHOTO", 0.20, "enunț 2");
        chunk("Z1", "PHOTO", 0.30, "enunț 3");
        chunk("Z1", "PHOTO", 0.40, "enunț 4");
        chunk("Z2", "PHOTO", 1.00, "regulă");

        Found found = search.find("întrebare", null, " regula triunghiului ");

        assertThat(contents(found)).containsExactly("enunț 1", "regulă", "enunț 2", "enunț 4");
        assertThat(found.bestDistance()).isCloseTo(0.10, within(1e-6));
        assertThat(contents(search.find("întrebare", null, "  "))).doesNotContain("regulă");
    }

    @Test
    void onlyAPageOfTheChaptersOwnLessonIsLinked() {
        chunk("Z1", "PHOTO", 0.10, "poza");
        chunk("Z1", "MANUAL", 0.20, "manual");
        chunk("Z1", "LESSON", 0.30, "lecție");

        assertThat(search.find("întrebare", null, null).passages()).extracting(Passage::title, Passage::bookPage)
                .containsExactly(
                        tuple("Pagina Z1", 7),
                        tuple("Pagina Z1 · Manual clasa a VI-a, pagina 7", 0),
                        tuple("Pagina Z1 · Lecția", 0));
    }

    @Test
    void aFailureAtGoogleIsATutorFailure() {
        assertThatThrownBy(() -> search.find("cade", null, null))
                .isInstanceOf(TutorException.class).hasMessage("Google nu răspunde acum.");
    }
}
