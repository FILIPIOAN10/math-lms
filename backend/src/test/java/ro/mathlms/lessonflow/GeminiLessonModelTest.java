package ro.mathlms.lessonflow;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;
import ro.mathlms.ingest.ExtractionException;
import ro.mathlms.ingest.GeminiClient;
import ro.mathlms.ingest.GoogleAccessTokens;
import tools.jackson.databind.JsonNode;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

/** What is sent for a lesson, and that every try is billed; Google is a server of our own. */
class GeminiLessonModelTest {

    private final Deque<String> answers = new ArrayDeque<>();
    private final List<JsonNode> requests = new CopyOnWriteArrayList<>();
    private final List<String> paths = new CopyOnWriteArrayList<>();
    private final List<String> billed = new CopyOnWriteArrayList<>();
    private HttpServer google;
    private GeminiLessonModel model;

    @BeforeEach
    void setUp() throws Exception {
        google = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        google.createContext("/", exchange -> {
            paths.add(exchange.getRequestURI().getPath());
            requests.add(ModelJson.JSON.readTree(exchange.getRequestBody().readAllBytes()));
            byte[] body = ModelJson.JSON.writeValueAsString(Map.of(
                    "candidates", List.of(Map.of("content", Map.of("parts",
                            List.of(Map.of("text", answers.removeFirst()))), "finishReason", "STOP")),
                    "modelVersion", "strong-001", "usageMetadata", Map.of("promptTokenCount", 10, "candidatesTokenCount", 5)))
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        google.start();
        GeminiClient client = new GeminiClient(RestClient.builder(), mock(GoogleAccessTokens.class), "p", "global", "flash",
                "http://localhost:" + google.getAddress().getPort());
        client.setUsageRecorder((feature, usedModel, input, output) -> billed.add(feature + " " + usedModel));
        model = new GeminiLessonModel(client, ModelJson.JSON, "strong");
    }

    @AfterEach
    void stop() {
        google.stop(0);
    }

    @Test
    void asksTheStrongModelForTheLessonsShape() throws Exception {
        answers.add("{\"idea\": \"$\\\\frac{1}{2}$\"}");

        LessonModel.Answer answer = model.ask(LessonPrompts.WRITE, "sursele", LessonPrompts.LESSON_SCHEMA);

        assertThat(answer.json().get("idea").asString()).isEqualTo("$\\frac{1}{2}$");
        assertThat(answer.model()).isEqualTo("strong-001");
        assertThat(paths.getFirst()).endsWith("/models/strong:generateContent");
        JsonNode sent = requests.getFirst();
        assertThat(sent.at("/systemInstruction/parts/0/text").asString()).isEqualTo(LessonPrompts.WRITE);
        assertThat(sent.at("/contents/0/parts/0/text").asString()).isEqualTo("sursele");
        assertThat(sent.at("/generationConfig/responseJsonSchema/type").asString()).isEqualTo("object");
        assertThat(sent.at("/generationConfig/maxOutputTokens").asInt()).isEqualTo(60_000);
        assertThat(billed).containsExactly("LESSONS strong-001");
    }

    @Test
    void asksOnceMoreAfterAnAnswerThatIsNotJsonThenGivesUp() {
        answers.addAll(List.of("nu pot", "tot nu"));

        assertThatThrownBy(() -> model.ask("s", "t", LessonPrompts.REVIEW_SCHEMA)).isInstanceOf(ExtractionException.class);
        assertThat(billed).hasSize(2);
    }
}
