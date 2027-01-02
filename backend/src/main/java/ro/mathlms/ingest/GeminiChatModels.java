package ro.mathlms.ingest;

import dev.langchain4j.model.chat.ChatModel;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** Gives each feature that writes text its {@link ChatModel}, so that the AI bill says who asked. */
@Component
public class GeminiChatModels {

    private final GeminiClient gemini;
    private final ObjectMapper objectMapper;
    private final String model;

    public GeminiChatModels(GeminiClient gemini, ObjectMapper objectMapper,
                            @Value("${app.tutor.chat-model:gemini-3.8-flash}") String model) {
        this.gemini = gemini.whileSomeoneWaits();
        this.objectMapper = objectMapper;
        this.model = model;
    }

    public ChatModel forFeature(String feature) {
        return new GeminiChatModel(gemini, objectMapper, model, feature);
    }
}
