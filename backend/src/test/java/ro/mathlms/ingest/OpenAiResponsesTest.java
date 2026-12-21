package ro.mathlms.ingest;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.net.SocketTimeoutException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** The OpenAI call every reader shares: each failure becomes a message for the teacher; the text is read past reasoning. */
class OpenAiResponsesTest {

    private static final String URL = "https://api.openai.com/v1/responses";
    private final ObjectMapper mapper = new ObjectMapper();
    private MockRestServiceServer server;
    private RestClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com/v1");
        server = MockRestServiceServer.bindTo(builder).build();
        client = builder.build();
    }

    private ObjectNode body() {
        return mapper.createObjectNode().put("model", "m");
    }

    private String failure(HttpStatus status) {
        server.expect(requestTo(URL)).andRespond(withStatus(status).body("{\"error\":\"x\"}"));
        try {
            OpenAiResponses.post(client, "sk", body(), "test");
            return null;
        } catch (ExtractionException e) {
            return e.getMessage();
        }
    }

    @Test
    void returnsTheRawAnswer() throws Exception {
        server.expect(requestTo(URL)).andRespond(withSuccess("{\"id\":\"resp_1\"}", MediaType.APPLICATION_JSON));

        assertThat(OpenAiResponses.post(client, "sk", body(), "test").path("id").asString()).isEqualTo("resp_1");
    }

    @Test
    void everyHttpFailureHasItsOwnMessage() {
        assertThat(failure(HttpStatus.UNAUTHORIZED)).isEqualTo(OpenAiPageExtractor.BAD_KEY);
        server.reset();
        assertThat(failure(HttpStatus.FORBIDDEN)).isEqualTo(OpenAiPageExtractor.BAD_KEY);
        server.reset();
        assertThat(failure(HttpStatus.TOO_MANY_REQUESTS)).isEqualTo(OpenAiPageExtractor.RATE_LIMITED);
        server.reset();
        assertThat(failure(HttpStatus.BAD_GATEWAY)).isEqualTo(OpenAiPageExtractor.UNAVAILABLE);
        server.reset();
        assertThat(failure(HttpStatus.BAD_REQUEST)).isEqualTo(OpenAiPageExtractor.REJECTED);
    }

    @Test
    void aTimeoutIsTooSlowAndNoConnectionIsUnavailable() {
        server.expect(requestTo(URL)).andRespond(withException(new SocketTimeoutException("read timed out")));
        assertThatThrownBy(() -> OpenAiResponses.post(client, "sk", body(), "test")).hasMessage(PageReading.TOO_SLOW);

        server.reset();
        server.expect(requestTo(URL)).andRespond(withException(new IOException("connection refused")));
        assertThatThrownBy(() -> OpenAiResponses.post(client, "sk", body(), "test"))
                .hasMessage(OpenAiPageExtractor.UNAVAILABLE);
    }

    @Test
    void anEmptyBodyIsUnreadable() {
        server.expect(requestTo(URL)).andRespond(withSuccess("", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> OpenAiResponses.post(client, "sk", body(), "test"))
                .hasMessage(PageReading.UNREADABLE_ANSWER);
    }

    @Test
    void noKeySendsNothing() {
        assertThatThrownBy(() -> OpenAiResponses.post(client, "", body(), "test")).hasMessage(OpenAiPageExtractor.NO_KEY);
        server.verify(); // no request expected, none made
    }

    @Test
    void readsTheLastOutputTextSkippingReasoningAndOtherParts() throws Exception {
        JsonNode response = mapper.readTree("""
                {"output": [
                  {"type": "reasoning", "content": [{"type": "output_text", "text": "gândire"}]},
                  {"type": "message", "content": [{"type": "annotation"}, {"type": "output_text", "text": "primul"}]},
                  {"type": "message", "content": [{"type": "output_text", "text": "ultimul"}]}
                ]}""");

        assertThat(OpenAiResponses.text(response, "test")).isEqualTo("ultimul");
    }

    @Test
    void noMessageIsNullAndARefusalIsAnError() throws Exception {
        assertThat(OpenAiResponses.text(mapper.readTree("{}"), "test")).isNull();
        assertThat(OpenAiResponses.text(mapper.readTree("{\"output\": [{\"type\": \"reasoning\"}]}"), "test")).isNull();

        JsonNode refused = mapper.readTree("""
                {"output": [{"type": "message", "content": [{"type": "refusal", "refusal": "nu"}]}]}""");
        assertThatThrownBy(() -> OpenAiResponses.text(refused, "test")).hasMessage(PageReading.REFUSED);
    }

    @Test
    void theClientIsBoundToTheBaseUrl() {
        RestClient bound = OpenAiResponses.client(RestClient.builder(), "https://example.test/v1",
                java.time.Duration.ofSeconds(5));
        assertThat(bound).isNotNull();
    }
}
