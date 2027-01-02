package ro.mathlms.tutor;

import dev.langchain4j.model.chat.ChatModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import ro.mathlms.ingest.GeminiChatModels;
import ro.mathlms.tutor.PassageSearch.Found;
import ro.mathlms.tutor.TutorAnswers.Turn;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * The student's "Nu înțeleg…" box: two or three sentences only from the passages, never a solved exercise. A short
 * follow-up ("și dacă x < 0?") is first rewritten into a full question with the last messages, because passages are
 * searched by meaning and it has none of its own. The Python tutor's {@code explain}. Nothing here is logged: the text
 * is a pupil's. Who may ask, and whether the box is open at all, is for {@link StudentTutorService}.
 */
@Component
class ExplanationWriter {

    static final String FEATURE = "tutor-explain";
    private static final int MAX_TOKENS = 1_500;
    private static final int FOLLOW_UP_MAX_TOKENS = 500;
    /** How many of the last messages, the student's and the answers together, are sent again. */
    static final int HISTORY = 6;
    /** A longer message is a question of its own, not a follow-up. */
    static final int FOLLOW_UP_MAX_CHARS = 200;
    /** What of an earlier message is sent: enough to know what was asked. */
    private static final int CLIP_STUDENT = 600;
    private static final int CLIP_ANSWER = 300;

    private final PassageSearch search;
    private final TutorModel model;

    @Autowired
    ExplanationWriter(PassageSearch search, GeminiChatModels models) {
        this(search, models.forFeature(FEATURE));
    }

    /** For tests: any model. */
    ExplanationWriter(PassageSearch search, ChatModel model) {
        this.search = search;
        this.model = new TutorModel(model);
    }

    /** @param history what was said before, oldest first */
    TutorAnswers.Explanation write(String typed, List<Turn> history) {
        String question = PassageText.strip(typed);
        int input = 0;
        int output = 0;
        String standalone = question;
        if (!history.isEmpty() && length(question) <= FOLLOW_UP_MAX_CHARS) {
            TutorModel.Answer<String> rewritten = model.text(TutorPrompt.FOLLOW_UP.with(Map.of(
                    "conversation", TutorPrompt.data(conversation(history)),
                    "message", TutorPrompt.data(question))), FOLLOW_UP_MAX_TOKENS);
            input = rewritten.inputTokens();
            output = rewritten.outputTokens();
            String text = PassageText.strip(rewritten.value());
            standalone = text.isEmpty() ? question : text;
        }
        Found found = search.find(standalone, null, null); // a student's question has no exam position
        Draft.Checked draft;
        if (found.usable()) {
            TutorModel.Answer<Draft> answer = model.draft(TutorPrompt.EXPLAIN.with(Map.of(
                    "passages", TutorPrompt.numbered(found.passages()),
                    "question", TutorPrompt.data(standalone))), MAX_TOKENS);
            input += answer.inputTokens();
            output += answer.outputTokens();
            draft = answer.value().checkedAgainst(found.passages());
        } else {
            draft = new Draft.Checked("", List.of(), HintWriter.reason(found));
        }
        return new TutorAnswers.Explanation(draft.refusal() == null, draft.text(), draft.sources(),
                HintWriter.refusal(draft.refusal()), standalone, !standalone.equals(question), input, output,
                TutorAnswers.costUsd(input, output));
    }

    private static String conversation(List<Turn> history) {
        return history.subList(Math.max(0, history.size() - HISTORY), history.size()).stream()
                .map(turn -> turn.role().equals("user") ? "Elev: " + clip(turn.text(), CLIP_STUDENT)
                        : "Tutor: " + clip(turn.text(), CLIP_ANSWER))
                .collect(Collectors.joining("\n"));
    }

    private static String clip(String text, int limit) {
        return length(text) <= limit ? text : text.substring(0, text.offsetByCodePoints(0, limit)).stripTrailing() + "…";
    }

    /** In characters as Python counts them: a symbol such as 𝑥 is one. */
    private static int length(String text) {
        return text.codePointCount(0, text.length());
    }
}
