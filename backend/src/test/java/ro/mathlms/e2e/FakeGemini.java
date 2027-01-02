package ro.mathlms.e2e;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Collectors;

/**
 * Gemini, as far as the student's box goes, on this machine and with no AI: the meaning of a text is whether it has the
 * known word in it, and what is asked about a passage gets the known answer. The backend is pointed here by
 * docker-compose.e2e.yml and by test.ps1 (GEMINI_BASE_URL). While none is running, Google is simply down.
 */
class FakeGemini implements AutoCloseable {

    /** The same port as in docker-compose.e2e.yml and test.ps1. */
    private static final int PORT = 54331;
    private static final int DIMENSIONS = 1536;

    private final HttpServer server;
    private final List<String> asked = new CopyOnWriteArrayList<>();
    private final String word;
    private final String answer;

    FakeGemini(String word, String answer) throws IOException {
        this.word = word;
        this.answer = answer;
        // On Linux a container reaches this machine through Docker's bridge, not through localhost
        boolean linux = System.getProperty("os.name").toLowerCase().contains("linux");
        server = HttpServer.create(linux ? new InetSocketAddress(PORT)
                : new InetSocketAddress(InetAddress.getLoopbackAddress(), PORT), 0);
        server.createContext("/v1/projects/", this::handle);
        server.start();
    }

    /** Every request that reached it, as sent, oldest first. */
    List<String> asked() {
        return List.copyOf(asked);
    }

    /** Where a text with the known word in it stands, as pgvector reads it; the other texts are as far as can be. */
    static String vectorOfTheWord() {
        return Arrays.stream(vector(true)).mapToObj(String::valueOf).collect(Collectors.joining(",", "[", "]"));
    }

    @Override
    public void close() {
        server.stop(0);
    }

    private void handle(HttpExchange exchange) throws IOException {
        String body = new String(exchange.getRequestBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        asked.add(body);
        JsonNode request = JsonMapper.shared().readTree(body);
        boolean embedding = exchange.getRequestURI().getPath().endsWith(":predict");
        byte[] bytes = JsonMapper.shared().writeValueAsBytes(embedding ? embedded(request) : written(request));
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    private Map<String, Object> embedded(JsonNode request) {
        return Map.of("predictions", request.get("instances").valueStream()
                .map(text -> Map.of("embeddings", Map.of("values", vector(text.get("content").asString().contains(word)))))
                .toList());
    }

    /** A follow-up comes back as it was typed; a question gets the answer, from the first passage. */
    private Map<String, Object> written(JsonNode request) {
        String prompt = request.at("/contents/0/parts/0/text").asString();
        String text = prompt.startsWith("<conversation>")
                ? prompt.substring(prompt.indexOf("<message>") + 9, prompt.lastIndexOf("</message>")).strip()
                : JsonMapper.shared().writeValueAsString(Map.of("covered", true, "text", answer, "source_ids", List.of(1)));
        return Map.of("candidates", List.of(Map.of("finishReason", "STOP",
                "content", Map.of("role", "model", "parts", List.of(Map.of("text", text))))));
    }

    private static int[] vector(boolean known) {
        int[] values = new int[DIMENSIONS];
        values[known ? 0 : 1] = 1;
        return values;
    }
}
