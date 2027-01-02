package ro.mathlms.tutor;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A lesson is cut exactly as the Python tutor cuts it: {@code tutor/lesson-passages.json} is what its
 * {@code lesson_chunks}, {@code content_hash} and {@code _without_figure_links} gave for a made-up lesson with paragraphs
 * over the limit, a no-break space and symbols that take two Java characters. Change one side and the other together.
 */
class PassageTextTest {

    @Test
    void cutsAndHashesALessonAsThePythonTutorDoes() throws Exception {
        JsonNode expected = new ObjectMapper().readTree(
                new ClassPathResource("tutor/lesson-passages.json").getInputStream());

        List<String> passages = PassageText.lessonPassages(expected.get("markdown").asString());

        assertThat(passages).containsExactlyElementsOf(all(expected, "text"));
        assertThat(passages.stream().map(PassageText::hash)).containsExactlyElementsOf(all(expected, "hash"));
        assertThat(passages.stream().map(PassageText::withoutFigureLinks))
                .containsExactlyElementsOf(all(expected, "embedded"));
    }

    private static List<String> all(JsonNode expected, String field) {
        return StreamSupport.stream(expected.get("passages").spliterator(), false)
                .map(passage -> passage.get(field).asString()).toList();
    }

    @Test
    void theOptionsOfAGrilaAreNotSearchedFor() {
        assertThat(PassageText.withoutOptions("Produsul din $[1,4]$ este:\n \nVariante: a) $24$; b) $10$\nAlege."))
                .isEqualTo("Produsul din $[1,4]$ este:\n\nAlege.");
        assertThat(PassageText.withoutOptions("Calculează $2+3$.\na) primul pas")).isEqualTo("Calculează $2+3$.\na) primul pas");
        assertThat(PassageText.withoutOptions("Variante: a) $24$")).isEqualTo("Variante: a) $24$");
    }

    @Test
    void anEmptyLessonHasNoPassages() {
        assertThat(PassageText.lessonPassages("")).isEmpty();
        assertThat(PassageText.lessonPassages("## Doar un titlu\n\n")).isEmpty();
    }
}
