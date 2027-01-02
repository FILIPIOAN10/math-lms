package ro.mathlms.tutor;

import dev.langchain4j.model.chat.ChatModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import ro.mathlms.ingest.GeminiChatModels;
import ro.mathlms.tutor.PassageSearch.Found;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Up to three levels of help for an exercise - a hint, a bigger hint, the full solution - written only from the passages
 * found for it, each level seeing the ones before, or "Nu am asta în manual." The Python tutor's {@code help_chain}.
 */
@Component
class HintWriter {

    static final String FEATURE = "tutor-hints";
    static final String NOT_IN_BOOK = "Nu am asta în manual.";
    private static final int MAX_TOKENS = 3_000;

    private final PassageSearch search;
    private final TutorModel model;

    @Autowired
    HintWriter(PassageSearch search, GeminiChatModels models) {
        this(search, models.forFeature(FEATURE));
    }

    /** For tests: any model. */
    HintWriter(PassageSearch search, ChatModel model) {
        this.search = search;
        this.model = new TutorModel(model);
    }

    /** Levels 1 to {@code levels}, in order; stops at the first one the passages do not cover. */
    TutorAnswers.Answer write(String statement, String slot, int levels) {
        Found found = search.find(statement, slot, null);
        List<TutorAnswers.Step> steps = new ArrayList<>();
        String refusal = found.usable() ? null : reason(found);
        int input = 0;
        int output = 0;
        for (int level = 1; level <= levels && refusal == null; level++) {
            TutorModel.Answer<Draft> answer = model.draft(TutorPrompt.HINT.with(Map.of(
                    "passages", TutorPrompt.numbered(found.passages()),
                    "previous", given(steps),
                    "statement", TutorPrompt.data(PassageText.strip(statement)),
                    "level", String.valueOf(level))), MAX_TOKENS);
            input += answer.inputTokens();
            output += answer.outputTokens();
            Draft.Checked draft = answer.value().checkedAgainst(found.passages());
            refusal = draft.refusal();
            if (refusal == null) {
                steps.add(new TutorAnswers.Step(level, draft.text(), draft.sources()));
            }
        }
        return new TutorAnswers.Answer(!steps.isEmpty(), steps, refusal(refusal),
                found.strategy().name().toLowerCase(Locale.ROOT), found.bestDistance(), input, output,
                TutorAnswers.costUsd(input, output));
    }

    private static String given(List<TutorAnswers.Step> steps) {
        List<String> lines = steps.stream().map(step -> "Treapta " + step.level() + ": " + step.text()).toList();
        return lines.isEmpty() ? "(nimic încă)" : TutorPrompt.data(String.join("\n", lines));
    }

    static String reason(Found found) {
        return found.refusal() == null ? "no_passages" : found.refusal().name().toLowerCase(Locale.ROOT);
    }

    static TutorAnswers.Refusal refusal(String reason) {
        return reason == null ? null : new TutorAnswers.Refusal(reason, NOT_IN_BOOK);
    }
}
