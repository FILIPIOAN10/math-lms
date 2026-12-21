package ro.mathlms.ingest;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import ro.mathlms.aiusage.AiUsageRecorder;
import ro.mathlms.ingest.MistakeSuggester.Question;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** The OpenAI mistake suggester against a mock server: the prompt sent, the text kept, empty answers refused. */
class OpenAiMistakeSuggesterTest {

    private static final String URL = "https://api.openai.com/v1/responses";
    private static final Question QUESTION = new Question(" Cât face $\\frac{1}{2} + \\frac{1}{3}$? ", "$\\frac{5}{6}$",
            "$\\frac{2}{5}$");

    private MockRestServiceServer server;
    private OpenAiMistakeSuggester suggester;
    private final List<String> billed = new ArrayList<>();

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com/v1");
        server = MockRestServiceServer.bindTo(builder).build();
        suggester = new OpenAiMistakeSuggester(builder.build(), new ObjectMapper(), " sk-test ", "gpt-6-luna");
        suggester.setUsageRecorder((feature, model, in, out) -> billed.add(feature + " " + model + " " + in + "/" + out));
    }

    private static String answer(String text) {
        return """
                {"model": "gpt-6-luna-2026", "usage": {"input_tokens": 210, "output_tokens": 40},
                 "output": [{"type": "reasoning", "summary": []},
                            {"type": "message", "content": [{"type": "output_text", "text": %s}]}]}
                """.formatted(new ObjectMapper().valueToTree(text).toString());
    }

    @Test
    void sendsTheQuestionWithTheWrongOptionAndKeepsTheTrimmedText() throws Exception {
        server.expect(requestTo(URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer sk-test"))
                .andExpect(jsonPath("$.model").value("gpt-6-luna"))
                .andExpect(jsonPath("$.store").value(false))
                .andExpect(jsonPath("$.max_output_tokens").value(OpenAiMistakeSuggester.MAX_OUTPUT_TOKENS))
                .andExpect(jsonPath("$.instructions").value(MistakeReading.INSTRUCTIONS))
                .andExpect(jsonPath("$.input[0].content[0].type").value("input_text"))
                .andExpect(jsonPath("$.input[0].content[0].text").value(containsString("Varianta greșită aleasă: $\\frac{2}{5}$")))
                .andExpect(jsonPath("$.input[0].content[0].text").value(containsString("Răspunsul corect: $\\frac{5}{6}$")))
                .andRespond(withSuccess(answer("  Ai adunat numărătorii și numitorii.  "), MediaType.APPLICATION_JSON));

        String mistake = suggester.suggest(QUESTION);

        server.verify();
        assertThat(mistake).isEqualTo("Ai adunat numărătorii și numitorii.");
        assertThat(billed).containsExactly(AiUsageRecorder.MISTAKES + " gpt-6-luna-2026 210/40");
    }

    @Test
    void anUnmarkedCorrectAnswerIsSaidSo() throws Exception {
        server.expect(requestTo(URL))
                .andExpect(jsonPath("$.input[0].content[0].text").value(containsString("Răspunsul corect: (nemarcat)")))
                .andRespond(withSuccess(answer("Verifică semnul."), MediaType.APPLICATION_JSON));

        assertThat(suggester.suggest(new Question("x?", null, "-1"))).isEqualTo("Verifică semnul.");
    }

    @Test
    void aLongAnswerIsCutToTheColumn() throws Exception {
        server.expect(requestTo(URL)).andRespond(withSuccess(answer("a".repeat(900)), MediaType.APPLICATION_JSON));

        assertThat(suggester.suggest(QUESTION)).hasSize(MistakeReading.MAX_LENGTH);
    }

    @Test
    void anEmptyAnswerIsAnErrorNotAnEmptyBox() {
        server.expect(requestTo(URL)).andRespond(withSuccess(answer("   "), MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> suggester.suggest(QUESTION)).hasMessage(PageReading.UNREADABLE_ANSWER);
    }

    @Test
    void anAnswerWithNoMessageIsAnErrorButIsStillBilled() {
        server.expect(requestTo(URL)).andRespond(withSuccess("""
                {"usage": {"input_tokens": 5, "output_tokens": 0}, "output": [{"type": "reasoning"}]}""",
                MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> suggester.suggest(QUESTION)).hasMessage(PageReading.UNREADABLE_ANSWER);
        assertThat(billed).containsExactly(AiUsageRecorder.MISTAKES + " gpt-6-luna 5/0");
    }

    @Test
    void aBadKeyIsWordedForTheTeacher() {
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        assertThatThrownBy(() -> suggester.suggest(QUESTION)).isInstanceOf(ExtractionException.class)
                .hasMessage(OpenAiPageExtractor.BAD_KEY);
    }

    @Test
    void withoutAKeyNothingIsSent() {
        OpenAiMistakeSuggester noKey = new OpenAiMistakeSuggester(RestClient.create(), new ObjectMapper(), null, "m");

        assertThatThrownBy(() -> noKey.suggest(QUESTION)).hasMessage(OpenAiPageExtractor.NO_KEY);
        assertThat(noKey.provider()).isEqualTo(OpenAiPageExtractor.NAME);
    }
}
