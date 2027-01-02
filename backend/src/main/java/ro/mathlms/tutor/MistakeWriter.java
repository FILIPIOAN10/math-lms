package ro.mathlms.tutor;

import dev.langchain4j.model.chat.ChatModel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import ro.mathlms.ingest.GeminiChatModels;
import ro.mathlms.tutor.PassageSearch.Found;

import java.util.List;
import java.util.Map;

/**
 * „De ce am greșit?": a draft, for the teacher, of why one wrong option is wrong, only from the passages. The rules the
 * exercise needs are named first and searched next to it: a long scanned statement is near other exercises, its rules are
 * near the definition. The Python tutor's {@code mistake}.
 */
@Component
class MistakeWriter {

    static final String FEATURE = "tutor-mistake";
    private static final Logger log = LoggerFactory.getLogger(MistakeWriter.class);
    private static final int MAX_TOKENS = 3_000;
    private static final int RULES_MAX_TOKENS = 1_000;
    private static final int RULES_MAX_CHARS = 300;

    private final PassageSearch search;
    private final TutorModel model;

    @Autowired
    MistakeWriter(PassageSearch search, GeminiChatModels models) {
        this(search, models.forFeature(FEATURE));
    }

    /** For tests: any model. */
    MistakeWriter(PassageSearch search, ChatModel model) {
        this.search = search;
        this.model = new TutorModel(model);
    }

    /** @param correct the right option, or null when it is not known */
    TutorAnswers.MistakeDraft write(String statement, String slot, String chosen, String correct) {
        String exercise = TutorPrompt.data(PassageText.strip(statement));
        TutorModel.Answer<String> rules = rules(exercise);
        Found found = search.find(statement, slot, rules.value());
        if (!found.usable()) {
            return result(new Draft.Checked("", List.of(), HintWriter.reason(found)), rules.inputTokens(),
                    rules.outputTokens());
        }
        Map<String, String> values = Map.of(
                "passages", TutorPrompt.numbered(found.passages()),
                "statement", exercise,
                "chosen", TutorPrompt.data(PassageText.strip(chosen)),
                "correct", correct == null || PassageText.strip(correct).isEmpty() ? "(necunoscut)"
                        : TutorPrompt.data(PassageText.strip(correct)));
        TutorModel.Answer<Draft> answer;
        try {
            answer = model.draft(TutorPrompt.MISTAKE.with(values), MAX_TOKENS);
        } catch (TutorModel.BrokenAnswer e) {
            // About one answer in forty is JSON that does not load even repaired: one more try, not a refusal.
            answer = model.draft(TutorPrompt.MISTAKE.with(values), MAX_TOKENS);
        }
        return result(answer.value().checkedAgainst(found.passages()), rules.inputTokens() + answer.inputTokens(),
                rules.outputTokens() + answer.outputTokens());
    }

    /** Without them the statement alone is searched: a failed hint for the search is no reason to refuse the draft. */
    private TutorModel.Answer<String> rules(String exercise) {
        try {
            TutorModel.Answer<String> named =
                    model.text(TutorPrompt.RULES.with(Map.of("statement", exercise)), RULES_MAX_TOKENS);
            String line = PassageText.strip(named.value().replaceAll("(?U)\\s+", " "));
            return new TutorModel.Answer<>(line.substring(0, Math.min(RULES_MAX_CHARS, line.length())),
                    named.inputTokens(), named.outputTokens());
        } catch (TutorException e) {
            log.warn("The rules of the exercise were not named: {}", e.getMessage());
            return new TutorModel.Answer<>("", 0, 0);
        }
    }

    private static TutorAnswers.MistakeDraft result(Draft.Checked draft, int input, int output) {
        return new TutorAnswers.MistakeDraft(draft.refusal() == null, draft.text(), draft.sources(),
                HintWriter.refusal(draft.refusal()), input, output, TutorAnswers.costUsd(input, output));
    }
}
