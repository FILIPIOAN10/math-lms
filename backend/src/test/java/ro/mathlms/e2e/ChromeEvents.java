package ro.mathlms.e2e;

import org.openqa.selenium.HasCapabilities;
import org.openqa.selenium.WebDriver;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * What Chrome itself reports about the open page (its DevTools), for what no page can see. Straight over its own
 * connection: Selenium's needs a library for each Chrome version, and its plain commands bring no events back.
 */
class ChromeEvents implements AutoCloseable {

    private final HttpClient http = HttpClient.newHttpClient();
    private final List<JsonNode> received = new CopyOnWriteArrayList<>();
    private final WebSocket socket;
    private int commands;

    ChromeEvents(WebDriver driver) {
        Map<?, ?> chrome = (Map<?, ?>) ((HasCapabilities) driver).getCapabilities().getCapability("goog:chromeOptions");
        socket = http.newWebSocketBuilder().buildAsync(
                URI.create("ws://" + chrome.get("debuggerAddress") + "/devtools/page/" + driver.getWindowHandle()),
                new WebSocket.Listener() {
                    private final StringBuilder message = new StringBuilder();

                    @Override
                    public CompletionStage<?> onText(WebSocket from, CharSequence part, boolean last) {
                        message.append(part);
                        if (last) {
                            received.add(JsonMapper.shared().readTree(message.toString()));
                            message.setLength(0);
                        }
                        from.request(1);
                        return null;
                    }
                }).join();
    }

    void send(String method, Map<String, Object> params) {
        socket.sendText(JsonMapper.shared().writeValueAsString(
                Map.of("id", ++commands, "method", method, "params", params)), true).join();
    }

    /** What came with every event of this name so far; a command Chrome refused fails the test. */
    List<JsonNode> of(String event) {
        for (JsonNode message : received) {
            if (message.has("error")) {
                throw new IllegalStateException("Chrome refused: " + message);
            }
        }
        return received.stream().filter(m -> event.equals(m.path("method").asString(""))).map(m -> m.get("params")).toList();
    }

    @Override
    public void close() {
        socket.abort();
        http.close();
    }
}
