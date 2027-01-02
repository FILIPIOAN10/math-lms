package ro.mathlms.ingest;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** Gemini's embeddings against a mock server: the request the Python tutor sends, and every answer checked. */
class GeminiEmbeddingsTest {

    private static final String URL = "https://aiplatform.googleapis.com/v1/projects/proj-1/locations/global"
            + "/publishers/google/models/gemini-embedding-001:predict";

    private final List<String> recorded = new ArrayList<>();
    private MockRestServiceServer server;
    private GeminiEmbeddings embeddings;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        server = MockRestServiceServer.bindTo(builder).build();
        GeminiClient client = new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash");
        embeddings = new GeminiEmbeddings(client, new ObjectMapper(), (feature, model, in, out) ->
                recorded.add(feature + " " + model + " " + in + " " + out), "gemini-embedding-001");
    }

    private static String prediction(double first, int size, int tokens) {
        List<String> values = new ArrayList<>(Collections.nCopies(size, "0.5"));
        values.set(0, String.valueOf(first));
        return "{\"embeddings\": {\"values\": [" + String.join(",", values) + "], \"statistics\": {\"token_count\": "
                + tokens + ", \"truncated\": false}}}";
    }

    private static String answer(String... predictions) {
        return "{\"predictions\": [" + String.join(",", predictions) + "]}";
    }

    @Test
    void sendsTheTextsAsDocumentsAndKeepsTheirOrder() throws Exception {
        server.expect(requestTo(URL))
                .andExpect(header("Authorization", "Bearer ya29.test"))
                .andExpect(jsonPath("$.instances.length()").value(2))
                .andExpect(jsonPath("$.instances[0].content").value("unu"))
                .andExpect(jsonPath("$.instances[1].content").value("doi"))
                .andExpect(jsonPath("$.instances[1].task_type").value("RETRIEVAL_DOCUMENT"))
                .andExpect(jsonPath("$.parameters.outputDimensionality").value(1536))
                .andRespond(withSuccess(answer(prediction(0.25, 1536, 7), prediction(-0.75, 1536, 5)),
                        MediaType.APPLICATION_JSON));

        List<float[]> vectors = embeddings.embedDocuments(List.of("unu", "doi"));

        assertThat(vectors).hasSize(2);
        assertThat(vectors.get(0)).hasSize(1536).startsWith(0.25f, 0.5f);
        assertThat(vectors.get(1)).startsWith(-0.75f);
        assertThat(recorded).containsExactly("EMBEDDINGS gemini-embedding-001 12 0");
    }

    @Test
    void aQuestionIsSentAsAQuestion() throws Exception {
        server.expect(requestTo(URL))
                .andExpect(jsonPath("$.instances.length()").value(1))
                .andExpect(jsonPath("$.instances[0].content").value("Ce este un interval?"))
                .andExpect(jsonPath("$.instances[0].task_type").value("RETRIEVAL_QUERY"))
                .andRespond(withSuccess(answer(prediction(0.25, 1536, 7)), MediaType.APPLICATION_JSON));

        assertThat(embeddings.embedQuestion("Ce este un interval?")).hasSize(1536).startsWith(0.25f, 0.5f);
        assertThat(recorded).containsExactly("EMBEDDINGS gemini-embedding-001 7 0");
    }

    @Test
    void aMissingVectorOrAnotherSizeIsRefusedButStillOnTheBill() {
        server.expect(requestTo(URL)).andRespond(withSuccess(answer(prediction(1, 1536, 7)), MediaType.APPLICATION_JSON));
        server.expect(requestTo(URL)).andRespond(withSuccess(answer(prediction(1, 768, 3)), MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> embeddings.embedDocuments(List.of("unu", "doi")))
                .isInstanceOf(ExtractionException.class).hasMessage(PageReading.UNREADABLE_ANSWER);
        assertThatThrownBy(() -> embeddings.embedDocuments(List.of("unu")))
                .isInstanceOf(ExtractionException.class).hasMessage(PageReading.UNREADABLE_ANSWER);
        assertThat(recorded).hasSize(2);
    }

    @Test
    void aRefusalFromGoogleIsWordedLikeTheOtherCalls() {
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.FORBIDDEN));

        assertThatThrownBy(() -> embeddings.embedDocuments(List.of("unu"))).hasMessage(GeminiClient.NO_ACCESS);
    }

    @Test
    void aRequestStaysUnderGooglesLimits() {
        assertThat(GeminiEmbeddings.batches(List.of())).isEmpty();
        assertThat(GeminiEmbeddings.batches(Collections.nCopies(250, "scurt"))).extracting(List::size)
                .containsExactly(100, 100, 50);
        assertThat(GeminiEmbeddings.batches(Collections.nCopies(3, "x".repeat(14_000)))).extracting(List::size)
                .containsExactly(2, 1);
        assertThat(GeminiEmbeddings.batches(List.of("x".repeat(40_000), "scurt"))).extracting(List::size)
                .containsExactly(1, 1);
    }
}
