package ro.mathlms.tutor;

import dev.langchain4j.data.message.ChatMessage;
import dev.langchain4j.data.message.SystemMessage;
import dev.langchain4j.data.message.UserMessage;
import org.springframework.core.io.ClassPathResource;
import ro.mathlms.tutor.PassageSearch.Passage;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * One prompt of the tutor: the rules ({@code resources/tutor/<name>-system.txt}) and what is filled in for an exercise
 * ({@code <name>-human.txt}, with {@code {names}}). The same texts as the Python tutor's; its
 * {@code test_backend_prompts.py} fails when one side changes alone.
 */
record TutorPrompt(String system, String human) {

    static final TutorPrompt HINT = load("hint");
    static final TutorPrompt MISTAKE = load("mistake");
    /** Names the rules an exercise needs, to search with. */
    static final TutorPrompt RULES = load("rules");

    /** The student's box. */
    static final TutorPrompt EXPLAIN = load("explain");
    /** Makes a full question of a student's short follow-up. */
    static final TutorPrompt FOLLOW_UP = load("follow-up");

    private static final Pattern NAME = Pattern.compile("\\{(\\w+)}");
    private static final Pattern OUR_TAGS = Pattern.compile(
            "</?\\s*(theory|already_given|exercises?|conversation|message|chosen|correct|steps|answers)\\s*>",
            Pattern.CASE_INSENSITIVE);

    private static TutorPrompt load(String name) {
        return new TutorPrompt(text(name + "-system.txt"), text(name + "-human.txt"));
    }

    private static String text(String file) {
        try {
            // A checkout on Windows may have turned the line ends into CRLF.
            return new ClassPathResource("tutor/" + file).getContentAsString(StandardCharsets.UTF_8).replace("\r\n", "\n");
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Filled in one pass: a {@code {name}} inside an exercise stays as the exercise has it. */
    List<ChatMessage> with(Map<String, String> values) {
        String filled = NAME.matcher(human).replaceAll(name -> Matcher.quoteReplacement(values.get(name.group(1))));
        return List.of(SystemMessage.from(system), UserMessage.from(filled));
    }

    /** Text that is data must not be able to close the section it sits in. */
    static String data(String text) {
        return OUR_TAGS.matcher(text).replaceAll("[tag]");
    }

    /** The numbered passages, each with the lesson and the page it comes from. */
    static String numbered(List<Passage> passages) {
        return passages.stream().map(p -> "[" + p.n() + "] " + p.title()
                        + (p.bookPage() > 0 ? " (pagina " + p.bookPage() + " din manual)" : "") + "\n" + data(p.content()))
                .collect(Collectors.joining("\n\n"));
    }
}
