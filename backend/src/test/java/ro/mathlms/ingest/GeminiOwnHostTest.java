package ro.mathlms.ingest;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

/** GEMINI_BASE_URL, for the browser tests: every request goes there, also a region's, and never a real Google token. */
class GeminiOwnHostTest {

    @Test
    void everythingGoesToThatHostWithoutTheGoogleToken() throws Exception {
        List<String> seen = new CopyOnWriteArrayList<>();
        HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            seen.add(exchange.getRequestHeaders().getFirst("Authorization") + " " + exchange.getRequestURI().getPath());
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, 2);
            exchange.getResponseBody().write("{}".getBytes());
            exchange.close();
        });
        server.start();
        GoogleAccessTokens tokens = mock(GoogleAccessTokens.class);
        try {
            GeminiClient client = new GeminiClient(RestClient.builder(), tokens, "e2e", "global", "m",
                    "http://localhost:" + server.getAddress().getPort()).whileSomeoneWaits();

            client.generate(JsonMapper.shared().createObjectNode(), "m");
            client.generate(JsonMapper.shared().createObjectNode(), "m", "eu");
        } finally {
            server.stop(0);
        }

        assertThat(seen).containsExactly(
                "Bearer none /v1/projects/e2e/locations/global/publishers/google/models/m:generateContent",
                "Bearer none /v1/projects/e2e/locations/eu/publishers/google/models/m:generateContent");
        verifyNoInteractions(tokens);
    }
}
