package ro.mathlms.ingest;

import dev.langchain4j.data.message.AiMessage;
import dev.langchain4j.data.message.ChatMessage;
import dev.langchain4j.data.message.SystemMessage;
import dev.langchain4j.data.message.UserMessage;
import dev.langchain4j.exception.LangChain4jException;
import dev.langchain4j.exception.UnsupportedFeatureException;
import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.model.chat.request.ChatRequest;
import dev.langchain4j.model.chat.request.ResponseFormatType;
import dev.langchain4j.model.chat.request.json.JsonRawSchema;
import dev.langchain4j.model.chat.response.ChatResponse;
import dev.langchain4j.model.output.FinishReason;
import dev.langchain4j.model.output.TokenUsage;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * {@link GeminiClient} as a LangChain4j {@link ChatModel}, for what is written in text only (no pictures, no tools): the
 * sign-in, the retries and the usage ledger stay those of the client. A failure is a {@link LangChain4jException} worded
 * for the teacher; an answer that came back cut or empty is an empty text, for the caller to judge like any other answer
 * that is not in the shape it asked for. Made by {@link GeminiChatModels}.
 */
final class GeminiChatModel implements ChatModel {

    private final GeminiClient gemini;
    private final ObjectMapper objectMapper;
    private final String model;
    private final String feature;

    GeminiChatModel(GeminiClient gemini, ObjectMapper objectMapper, String model, String feature) {
        this.gemini = gemini;
        this.objectMapper = objectMapper;
        this.model = model;
        this.feature = feature;
    }

    @Override
    public ChatResponse doChat(ChatRequest request) {
        GeminiClient.Reply reply;
        try {
            reply = gemini.reply(gemini.generate(body(request), model), feature);
        } catch (ExtractionException e) {
            if (TextWording.isBrokenAnswer(e)) {
                return ChatResponse.builder().aiMessage(AiMessage.from("")).finishReason(FinishReason.OTHER).build();
            }
            throw new LangChain4jException(TextWording.of(e), e);
        }
        return ChatResponse.builder()
                .aiMessage(AiMessage.from(reply.text()))
                .tokenUsage(new TokenUsage(reply.inputTokens(), reply.outputTokens()))
                .finishReason(FinishReason.STOP)
                .build();
    }

    private ObjectNode body(ChatRequest request) {
        ObjectNode body = objectMapper.createObjectNode();
        ArrayNode contents = body.putArray("contents");
        for (ChatMessage message : request.messages()) {
            switch (message) {
                case SystemMessage system ->
                        body.putObject("systemInstruction").putArray("parts").addObject().put("text", system.text());
                case UserMessage user -> turn(contents, "user", user.singleText());
                case AiMessage answer -> turn(contents, "model", answer.text());
                default -> throw new UnsupportedFeatureException("Only text messages, not " + message.type());
            }
        }
        ObjectNode config = body.putObject("generationConfig");
        if (request.maxOutputTokens() != null) {
            config.put("maxOutputTokens", request.maxOutputTokens());
        }
        if (request.responseFormat() != null && request.responseFormat().type() == ResponseFormatType.JSON) {
            if (!(request.responseFormat().jsonSchema().rootElement() instanceof JsonRawSchema schema)) {
                throw new UnsupportedFeatureException("Only a raw JSON schema");
            }
            config.put("responseMimeType", "application/json");
            config.set("responseJsonSchema", objectMapper.readTree(schema.schema()));
        }
        return body;
    }

    private static void turn(ArrayNode contents, String role, String text) {
        contents.addObject().put("role", role).putArray("parts").addObject().put("text", text);
    }
}
