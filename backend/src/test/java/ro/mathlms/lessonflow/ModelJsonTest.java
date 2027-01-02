package ro.mathlms.lessonflow;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ModelJsonTest {

    private static String text(String json) {
        return ModelJson.read(json).orElseThrow().get("t").asString();
    }

    @Test
    void putsBackTheLatexThatJsonAte() {
        assertThat(text("{\"t\": \"$a \\neq 0$, $f: A \\to B$, $\\frac{1}{2} \\cdot 90^\\circ$\"}"))
                .isEqualTo("$a \\neq 0$, $f: A \\to B$, $\\frac{1}{2} \\cdot 90^\\circ$");
    }

    @Test
    void leavesGoodTextAlone() {
        assertThat(text("{\"t\": \"un rând\\nalt rând, $\\\\sqrt{2}$, „\\\"citat\\\"”\"}"))
                .isEqualTo("un rând\nalt rând, $\\sqrt{2}$, „\"citat\"”");
    }

    @Test
    void whatIsNotAnObjectIsNoAnswer() {
        assertThat(ModelJson.read("[1]")).isEmpty();
        assertThat(ModelJson.read("{\"t\": ")).isEmpty();
        assertThat(ModelJson.read("")).isEmpty();
    }
}
