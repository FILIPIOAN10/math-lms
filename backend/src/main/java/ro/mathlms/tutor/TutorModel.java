package ro.mathlms.tutor;

import dev.langchain4j.data.message.ChatMessage;
import dev.langchain4j.exception.LangChain4jException;
import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.model.chat.request.ChatRequest;
import dev.langchain4j.model.chat.request.ResponseFormat;
import dev.langchain4j.model.chat.request.ResponseFormatType;
import dev.langchain4j.model.chat.request.json.JsonRawSchema;
import dev.langchain4j.model.chat.request.json.JsonSchema;
import dev.langchain4j.model.chat.response.ChatResponse;
import dev.langchain4j.model.output.TokenUsage;

import java.util.List;

/** The chat model as the tutor asks it: for a {@link Draft} in strict JSON, or for a short plain text. */
final class TutorModel {

    static final String NOT_JSON = "Modelul nu a întors JSON-ul așteptat.";

    /** The model answered, but not in the shape that was asked for. */
    static final class BrokenAnswer extends TutorException {
        BrokenAnswer() {
            super(NOT_JSON);
        }
    }

    record Answer<T>(T value, int inputTokens, int outputTokens) {
    }

    private static final ResponseFormat DRAFT = ResponseFormat.builder().type(ResponseFormatType.JSON)
            .jsonSchema(JsonSchema.builder().name("Draft").rootElement(JsonRawSchema.from(Draft.SCHEMA)).build()).build();

    private final ChatModel model;

    TutorModel(ChatModel model) {
        this.model = model;
    }

    /** @param maxTokens for the answer and the thinking before it */
    Answer<Draft> draft(List<ChatMessage> prompt, int maxTokens) {
        ChatResponse response = ask(ChatRequest.builder().messages(prompt).maxOutputTokens(maxTokens)
                .responseFormat(DRAFT).build());
        return answer(Draft.read(response.aiMessage().text()).orElseThrow(BrokenAnswer::new), response);
    }

    Answer<String> text(List<ChatMessage> prompt, int maxTokens) {
        ChatResponse response = ask(ChatRequest.builder().messages(prompt).maxOutputTokens(maxTokens).build());
        return answer(response.aiMessage().text(), response);
    }

    private ChatResponse ask(ChatRequest request) {
        if (Thread.currentThread().isInterrupted()) {
            throw new TutorException(TutorAnswers.TOO_SLOW); // nobody waits for it any more: do not pay for it
        }
        try {
            return model.chat(request);
        } catch (LangChain4jException e) {
            throw new TutorException(e.getMessage(), e);
        }
    }

    private static <T> Answer<T> answer(T value, ChatResponse response) {
        TokenUsage usage = response.tokenUsage();
        return new Answer<>(value, usage == null || usage.inputTokenCount() == null ? 0 : usage.inputTokenCount(),
                usage == null || usage.outputTokenCount() == null ? 0 : usage.outputTokenCount());
    }
}
