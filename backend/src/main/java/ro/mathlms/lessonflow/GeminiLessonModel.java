package ro.mathlms.lessonflow;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import ro.mathlms.ingest.ExtractionException;
import ro.mathlms.ingest.GeminiClient;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.time.Duration;
import java.util.Optional;

/**
 * Writes and reviews lessons with Gemini's strong model, thinking HIGH: never with the cheap one, which writes worse
 * lessons. An answer that is not the JSON asked for is asked again once; every answer is on the AI bill.
 */
@Component
class GeminiLessonModel implements LessonModel {

    /** Writing a whole chapter takes minutes. */
    static final Duration TIMEOUT = Duration.ofMinutes(15);
    /** A whole chapter and the model's thinking, billed in the same budget. */
    static final int MAX_OUTPUT_TOKENS = 60_000;
    static final String FEATURE = "LESSONS";
    private static final int ATTEMPTS = 2;
    private static final String NO_ANSWER = "Modelul nu a dat un răspuns care se poate citi. Încearcă din nou.";

    private final GeminiClient client;
    private final ObjectMapper objectMapper;
    private final String model;

    GeminiLessonModel(GeminiClient client, ObjectMapper objectMapper,
                      @Value("${app.ai.gemini.strong-model:gemini-4-argon}") String model) {
        this.client = client.withReadTimeout(TIMEOUT);
        this.objectMapper = objectMapper;
        this.model = model;
    }

    @Override
    public Answer ask(String system, String text, String schema) throws ExtractionException {
        ObjectNode body = request(system, text, schema);
        for (int attempt = 0; attempt < ATTEMPTS; attempt++) {
            GeminiClient.Reply reply = client.reply(client.generate(body, model), FEATURE);
            Optional<ObjectNode> json = ModelJson.read(reply.text());
            if (json.isPresent()) {
                return new Answer(json.get(), reply.model());
            }
        }
        throw new ExtractionException(NO_ANSWER);
    }

    private ObjectNode request(String system, String text, String schema) {
        ObjectNode body = objectMapper.createObjectNode();
        body.putObject("systemInstruction").putArray("parts").addObject().put("text", system);
        body.putArray("contents").addObject().put("role", "user").putArray("parts").addObject().put("text", text);
        ObjectNode config = body.putObject("generationConfig");
        config.put("maxOutputTokens", MAX_OUTPUT_TOKENS);
        config.put("temperature", 1.0);
        config.put("responseMimeType", "application/json");
        config.set("responseJsonSchema", objectMapper.readTree(schema));
        GeminiClient.thinkingLevel(config, "HIGH");
        return body;
    }
}
