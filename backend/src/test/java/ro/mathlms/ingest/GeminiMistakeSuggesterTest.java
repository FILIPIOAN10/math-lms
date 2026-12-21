package ro.mathlms.ingest;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import ro.mathlms.ingest.MistakeSuggester.Question;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** The Gemini mistake suggester against a mock server: the same prompt as OpenAI's; empty or broken answers refused. */
class GeminiMistakeSuggesterTest {

    private static final String URL = "https://aiplatform.googleapis.com/v1/projects/proj-1/locations/global"
            + "/publishers/google/models/gemini-3.8-flash:generateContent";
    private static final Question QUESTION = new Question("Cât face $2^3$?", "8", "6");

    private MockRestServiceServer server;
    private GeminiMistakeSuggester suggester;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        server = MockRestServiceServer.bindTo(builder).build();
        suggester = new GeminiMistakeSuggester(
                new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash"),
                new ObjectMapper());
    }

    private static String answer(String partsJson, String finishReason) {
        return """
                {"candidates": [{"content": {"role": "model", "parts": %s}, "finishReason": "%s"}],
                 "usageMetadata": {"promptTokenCount": 300, "candidatesTokenCount": 30}, "modelVersion": "gemini-3.8-flash"}
                """.formatted(partsJson, finishReason);
    }

    @Test
    void sendsTheSharedPromptAndKeepsTheVisibleTextOnly() throws Exception {
        server.expect(requestTo(URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer ya29.test"))
                .andExpect(jsonPath("$.systemInstruction.parts[0].text").value(MistakeReading.INSTRUCTIONS))
                .andExpect(jsonPath("$.contents[0].role").value("user"))
                .andExpect(jsonPath("$.contents[0].parts[0].text").value(MistakeReading.questionText(QUESTION)))
                .andExpect(jsonPath("$.generationConfig.maxOutputTokens").value(GeminiMistakeSuggester.MAX_OUTPUT_TOKENS))
                .andRespond(withSuccess(answer("""
                        [{"text": "mă gândesc", "thought": true}, {"text": " Ai înmulțit $2 \\\\cdot 3$. "}]""", "STOP"),
                        MediaType.APPLICATION_JSON));

        assertThat(suggester.suggest(QUESTION)).isEqualTo("Ai înmulțit $2 \\cdot 3$.");
        server.verify();
        assertThat(suggester.provider()).isEqualTo(GeminiPageExtractor.NAME);
    }

    @Test
    void aBlankAnswerIsUnreadable() {
        server.expect(requestTo(URL)).andRespond(withSuccess(answer("[{\"text\": \"   \"}]", "STOP"),
                MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> suggester.suggest(QUESTION)).hasMessage(PageReading.UNREADABLE_ANSWER);
    }

    @Test
    void noCandidatesIsUnreadable() {
        server.expect(requestTo(URL)).andRespond(withSuccess("{\"candidates\": []}", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> suggester.suggest(QUESTION)).hasMessage(PageReading.UNREADABLE_ANSWER);
    }

    @Test
    void aBlockedAnswerIsARefusalAndACutOffIsTooLong() {
        server.expect(requestTo(URL)).andRespond(withSuccess(answer("[]", "SAFETY"), MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> suggester.suggest(QUESTION)).hasMessage(PageReading.REFUSED);

        server.reset();
        server.expect(requestTo(URL)).andRespond(withSuccess(answer("[{\"text\": \"Ai\"}]", "MAX_TOKENS"),
                MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> suggester.suggest(QUESTION)).hasMessage(PageReading.TOO_LONG);
    }

    @Test
    void aRejectedRequestIsWordedForTheTeacher() {
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.BAD_REQUEST));

        assertThatThrownBy(() -> suggester.suggest(QUESTION)).isInstanceOf(ExtractionException.class)
                .hasMessage(GeminiClient.REJECTED);
    }
}
