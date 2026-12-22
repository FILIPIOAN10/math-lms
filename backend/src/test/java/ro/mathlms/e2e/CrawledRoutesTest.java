package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Not a browser test (no "e2e" tag), so it runs on every push: the page crawl opens every page of App.tsx, and nothing
 * that is no longer there. A new page fails here until it is added to {@link CrawledRoutes}.
 */
class CrawledRoutesTest {

    private static final Path APP = Path.of("..", "frontend", "src", "App.tsx");

    @Test
    void everyPageOfTheAppIsInTheCrawl() throws IOException {
        Set<String> pages = new TreeSet<>();
        Matcher path = Pattern.compile("path=\"([^\"]+)\"").matcher(Files.readString(APP));
        while (path.find()) {
            pages.add(path.group(1));
        }
        assertThat(pages).as("App.tsx still names its pages as path=\"…\"").hasSizeGreaterThan(50);
        pages.remove("*"); // „Pagina nu există”: LoginPageE2eTest

        assertThat(new TreeSet<>(CrawledRoutes.all())).isEqualTo(pages);
    }
}
