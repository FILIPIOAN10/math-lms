package ro.mathlms.ingest;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import ro.mathlms.ingest.ChapterSuggester.Question;
import ro.mathlms.ingest.ChapterSuggester.Suggestion;

import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class LocalChapterMatcherTest {

    private static final Set<String> ALL = EnChapterClues.BY_CODE.keySet();

    @ParameterizedTest
    @CsvSource(delimiter = ';', textBlock = """
            Calculați volumul cubului cu muchia de 3 cm.; G8
            Un triunghi dreptunghic are catetele de 6 cm și 8 cm. Aflați ipotenuza.; G4
            Rezolvați ecuația de gradul al doilea x^2 - 5x + 6 = 0.; A14
            Care este probabilitatea să extragem o bilă roșie?; A15
            Aflați 20% din 150.; A3
            Calculați aria secțiunii axiale a conului.; G10
            """)
    void placesAStatementWhoseWordsPointOneWay(String statement, String code) {
        assertThat(LocalChapterMatcher.match(statement, ALL).code()).isEqualTo(code);
    }

    @Test
    void wordsThatPointTwoWaysAreLeftForTheAi() {
        // a percentage (A3) and a function (A11): neither implies the other
        LocalChapterMatcher.Result result = LocalChapterMatcher.match("Prețul crește cu 10%. Funcția f(x) = 2x + 1.", ALL);
        assertThat(result.confident()).isFalse();
        assertThat(result.ambiguous()).isTrue();
    }

    @Test
    void aStatementWithNoTellingWordsIsNotGuessed() {
        assertThat(LocalChapterMatcher.match("Calculați.", ALL)).isEqualTo(LocalChapterMatcher.Result.NONE);
    }

    @Test
    void aRequirementWithNoTellingWordsTakesTheQuestionsChapter() {
        Question q = new Question("SUBIECTUL al III-lea", "Figura alăturată reprezintă un cub ABCDA'B'C'D'.", List.of(),
                List.of("Calculează aria.", "Arată că distanța de la A la planul (BCD) este 4 cm."));
        Optional<Suggestion> s = ChapterSuggestionService.local(q, ALL);
        assertThat(s).isPresent();
        assertThat(s.get().code()).isEqualTo("G8");
        assertThat(s.get().parts().get(0).code()).isEqualTo("G8");
        assertThat(s.get().parts().get(1).code()).isEqualTo("G9");
    }

    @Test
    void anAmbiguousRequirementSendsTheWholeQuestionToTheAi() {
        Question q = new Question(null, "Se consideră cubul ABCDA'B'C'D'.", List.of(),
                List.of("Prețul vopselei crește cu 10%. Funcția f(x) dă costul."));
        assertThat(ChapterSuggestionService.local(q, ALL)).isEmpty();
    }
}
