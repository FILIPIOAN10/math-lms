package ro.mathlms.ingest;

import dev.langchain4j.data.message.SystemMessage;
import dev.langchain4j.data.message.UserMessage;
import dev.langchain4j.exception.LangChain4jException;
import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.model.chat.request.ChatRequest;
import dev.langchain4j.model.chat.request.ResponseFormat;
import dev.langchain4j.model.chat.request.ResponseFormatType;
import dev.langchain4j.model.chat.request.json.JsonRawSchema;
import dev.langchain4j.model.chat.request.json.JsonSchema;
import dev.langchain4j.model.chat.response.ChatResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** GeminiClient behind LangChain4j's ChatModel, against a mock server. */
class GeminiChatModelTest {

    private static final String URL = "https://aiplatform.googleapis.com/v1/projects/proj-1/locations/global"
            + "/publishers/google/models/gemini-3.8-flash:generateContent";
    private static final ChatRequest PLAIN = ChatRequest.builder()
            .messages(SystemMessage.from("reguli"), UserMessage.from("exercițiu")).maxOutputTokens(1000).build();

    private final List<String> recorded = new ArrayList<>();
    private MockRestServiceServer server;
    private ChatModel model;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        server = MockRestServiceServer.bindTo(builder).build();
        GeminiClient client = new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "other-model");
        client.setUsageRecorder((feature, name, in, out) -> recorded.add(feature + " " + name + " " + in + " " + out));
        model = new GeminiChatModels(client, new ObjectMapper(), "gemini-3.8-flash").forFeature("tutor-hints");
    }

    private static String answer(String text, String finish) {
        return "{\"candidates\": [{\"content\": {\"parts\": [{\"text\": \"" + text + "\"}]}, \"finishReason\": \"" + finish
                + "\"}], \"usageMetadata\": {\"promptTokenCount\": 40, \"candidatesTokenCount\": 5, \"thoughtsTokenCount\": 7},"
                + " \"modelVersion\": \"gemini-3.8-flash\"}";
    }

    @Test
    void sendsTheRulesAndTheExerciseAndNotesTheCallForItsFeature() {
        server.expect(requestTo(URL))
                .andExpect(jsonPath("$.systemInstruction.parts[0].text").value("reguli"))
                .andExpect(jsonPath("$.contents.length()").value(1))
                .andExpect(jsonPath("$.contents[0].role").value("user"))
                .andExpect(jsonPath("$.contents[0].parts[0].text").value("exercițiu"))
                .andExpect(jsonPath("$.generationConfig.maxOutputTokens").value(1000))
                .andExpect(jsonPath("$.generationConfig.responseMimeType").doesNotExist())
                .andRespond(withSuccess(answer("bine", "STOP"), MediaType.APPLICATION_JSON));

        ChatResponse response = model.chat(PLAIN);

        assertThat(response.aiMessage().text()).isEqualTo("bine");
        assertThat(response.tokenUsage().inputTokenCount()).isEqualTo(40);
        assertThat(response.tokenUsage().outputTokenCount()).isEqualTo(12);
        assertThat(recorded).containsExactly("tutor-hints gemini-3.8-flash 40 12");
    }

    @Test
    void aJsonSchemaIsSentAsItIs() {
        server.expect(requestTo(URL))
                .andExpect(jsonPath("$.generationConfig.responseMimeType").value("application/json"))
                .andExpect(jsonPath("$.generationConfig.responseJsonSchema.properties.ok.type").value("boolean"))
                .andRespond(withSuccess(answer("{}", "STOP"), MediaType.APPLICATION_JSON));

        model.chat(PLAIN.toBuilder().responseFormat(ResponseFormat.builder().type(ResponseFormatType.JSON)
                .jsonSchema(JsonSchema.builder().name("x").rootElement(JsonRawSchema.from(
                        "{\"type\": \"object\", \"properties\": {\"ok\": {\"type\": \"boolean\"}}}")).build()).build()).build());
        server.verify();
    }

    @Test
    void anAnswerCutAtTheLimitIsEmptyButOnTheBill() {
        server.expect(requestTo(URL)).andRespond(withSuccess(answer("jumă", "MAX_TOKENS"), MediaType.APPLICATION_JSON));

        assertThat(model.chat(PLAIN).aiMessage().text()).isEmpty();
        assertThat(recorded).hasSize(1);
    }

    @Test
    void aFailureDoesNotSpeakOfPhotosNobodySent() {
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.BAD_REQUEST));
        server.expect(requestTo(URL)).andRespond(withSuccess(answer("x", "SAFETY"), MediaType.APPLICATION_JSON));
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.FORBIDDEN));

        for (String words : List.of(TextWording.BUSY, TextWording.FAILED, TextWording.REFUSED, GeminiClient.NO_ACCESS)) {
            assertThatThrownBy(() -> model.chat(PLAIN)).isInstanceOf(LangChain4jException.class).hasMessage(words);
        }
    }
}
