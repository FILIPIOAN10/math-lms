package ro.mathlms.tutor;

import org.junit.jupiter.api.Test;
import ro.mathlms.tutor.PassageSearch.Passage;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The model's JSON, with the LaTeX it breaks; the same cases as the Python tutor's test_model_json.py. */
class DraftTest {

    private static String text(String answer) {
        return Draft.read(answer).orElseThrow().text();
    }

    @Test
    void anUnknownLatexEscapeIsRepairedInsteadOfFailingTheAnswer() {
        Draft draft = Draft.read("""
                {"covered": true, "text": "Unghiul are $70^\\circ$, nu $120^\\circ$.", "source_ids": [1]}""").orElseThrow();

        assertThat(draft).isEqualTo(new Draft(true, "Unghiul are $70^\\circ$, nu $120^\\circ$.", List.of(1)));
    }

    @Test
    void doubledBackslashesAndRealLineEndsStayAsTheyAre() {
        assertThat(text("""
                {"covered": true, "text": "$\\\\frac{1}{2}$ și $\\neq$ și $\\circ$\\nRândul doi", "source_ids": [2]}"""))
                .isEqualTo("$\\frac{1}{2}$ și $\\neq$ și $\\circ$\nRândul doi");
    }

    @Test
    void aLatexCommandEatenAsAJsonEscapeGetsItsBackslashBack() {
        assertThat(text("{\"covered\": true, \"text\": \"$2 \\times 8$ și $\\frac{1}{2}$\", \"source_ids\": [1]}"))
                .isEqualTo("$2 \\times 8$ și $\\frac{1}{2}$");
    }

    @Test
    void aFencedAnswerIsReadAndAnythingElseIsNot() {
        assertThat(text("```json\n{\"covered\": true, \"text\": \"Da.\", \"source_ids\": []}\n```")).isEqualTo("Da.");
        assertThat(Draft.read("Nu pot răspunde.")).isEmpty();
        assertThat(Draft.read("")).isEmpty();
        assertThat(Draft.read("{\"covered\": true, \"text\": \"tăiat")).isEmpty();
        assertThat(Draft.read("{\"covered\": true, \"text\": \"Fără surse.\"}")).isEmpty();
    }

    @Test
    void onlyPassagesThatWereGivenCanBeCitedEachOnce() {
        List<Passage> passages = List.of(new Passage(1, "A1", "Ordinea operațiilor", 12, 7, "text", 0.2),
                new Passage(2, "A2", "Proporții · Lecția", 0, 8, "text", 0.3));

        Draft.Checked shown = new Draft(true, " Întâi paranteza. ", List.of(2, 9, 1, 2)).checkedAgainst(passages);
        assertThat(shown.text()).isEqualTo("Întâi paranteza.");
        assertThat(shown.refusal()).isNull();
        assertThat(shown.sources()).containsExactly(new TutorAnswers.Source(2, "A2", "Proporții · Lecția", 0),
                new TutorAnswers.Source(1, "A1", "Ordinea operațiilor", 12));

        assertThat(new Draft(true, "Ceva.", List.of(9)).checkedAgainst(passages).refusal()).isEqualTo("no_citation");
        assertThat(new Draft(false, "Ceva.", List.of(1)).checkedAgainst(passages).refusal()).isEqualTo("not_covered");
        assertThat(new Draft(true, "  ", List.of(1)).checkedAgainst(passages).refusal()).isEqualTo("not_covered");
    }

    @Test
    void theSchemaIsJson() {
        assertThat(new ObjectMapper().readTree(Draft.SCHEMA).get("required").size()).isEqualTo(3);
    }
}
