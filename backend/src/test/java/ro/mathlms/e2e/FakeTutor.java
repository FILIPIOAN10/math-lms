package ro.mathlms.e2e;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * The tutor service (tutor/), as far as the student's box goes, on this machine and with no AI: a question with the
 * known word in it gets the known answer and its page, any other one "not in the lessons". The backend is pointed here
 * by docker-compose.e2e.yml and by test.ps1. While none is running, the tutor is simply down.
 */
class FakeTutor implements AutoCloseable {

    /** The same port as in docker-compose.e2e.yml and test.ps1. */
    private static final int PORT = 54331;

    private final HttpServer server;
    private final List<JsonNode> asked = new CopyOnWriteArrayList<>();
    private final String word;
    private final Map<String, Object> answer;

    /** Knows one thing: a question containing {@code word} is answered with {@code text}, from this page of the lesson. */
    FakeTutor(String word, String text, String lessonCode, int page) throws IOException {
        this.word = word;
        this.answer = Map.of("answered", true, "text", text,
                "sources", List.of(Map.of("n", 1, "code", lessonCode, "title", "Lecție E2E", "book_page", page)),
                "rewritten", false, "input_tokens", 0, "output_tokens", 0, "cost_usd", 0);
        // On Linux a container reaches this machine through Docker's bridge, not through localhost
        boolean linux = System.getProperty("os.name").toLowerCase().contains("linux");
        server = HttpServer.create(linux ? new InetSocketAddress(PORT)
                : new InetSocketAddress(InetAddress.getLoopbackAddress(), PORT), 0);
        server.createContext("/explain", this::explain);
        // What the backend asks by itself after a lesson changes
        server.createContext("/lesson-index", exchange -> json(exchange, Map.of("inserted", 0, "unchanged", 0, "removed", 0)));
        server.start();
    }

    /** Every question that reached the service, as sent, oldest first. */
    List<JsonNode> asked() {
        return List.copyOf(asked);
    }

    @Override
    public void close() {
        server.stop(0);
    }

    private void explain(HttpExchange exchange) throws IOException {
        String token = exchange.getRequestHeaders().getFirst("X-Tutor-Token");
        if (token == null || token.isBlank()) {
            exchange.sendResponseHeaders(401, -1);
            exchange.close();
            return;
        }
        JsonNode request = JsonMapper.shared().readTree(exchange.getRequestBody().readAllBytes());
        asked.add(request);
        String question = request.get("question").asString();
        json(exchange, question.contains(word) ? answer : Map.of("answered", false, "sources", List.of(),
                "refusal", Map.of("reason", "not_covered", "message", "Nu am asta în manual."), "question", question,
                "rewritten", false, "input_tokens", 0, "output_tokens", 0, "cost_usd", 0));
    }

    private static void json(HttpExchange exchange, Map<String, Object> body) throws IOException {
        byte[] bytes = JsonMapper.shared().writeValueAsBytes(body);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }
}
