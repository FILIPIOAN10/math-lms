package ro.mathlms.content;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class SchoolYearTest {

    private static final LocalDate JUNE = LocalDate.of(2026, 6, 20);

    @ParameterizedTest
    @CsvSource({
            "2026-06-20, 2025–2026", // the end of the year
            "2026-09-14, 2025–2026", // tidied up after the new one began
            "2026-10-31, 2025–2026",
            "2026-11-01, 2026–2027", // by now it is a class of this year
            "2027-01-10, 2026–2027",
    })
    void aClassIsPutAwayWithTheSchoolYearThatEnds(LocalDate day, String year) {
        assertThat(SchoolYear.endingOn(day)).isEqualTo(year);
    }

    @Test
    void theArchivePutsTheYearNextToTheName() {
        assertThat(SchoolYear.archiveName("8A", JUNE, 1)).isEqualTo("8A (2025–2026)");
        assertThat(SchoolYear.archiveName("8A", JUNE, 2)).isEqualTo("8A (2025–2026) 2");
    }

    @ParameterizedTest
    @CsvSource({"8A 2025-2026", "8A 2025–2026", "8A (2025/26)", "2025 - 2026 8A"})
    void aNameThatSaysItsYearStaysAsItIs(String name) {
        assertThat(SchoolYear.archiveName(name, JUNE, 1)).isEqualTo(name);
        assertThat(SchoolYear.archiveName(name, JUNE, 2)).isEqualTo(name + " 2");
    }

    @Test
    void aVeryLongNameIsCutTheYearNever() {
        String name = SchoolYear.archiveName("Clasa ".repeat(20).strip(), JUNE, 12); // 119 characters

        assertThat(name).hasSizeLessThanOrEqualTo(SchoolYear.MAX_NAME).startsWith("Clasa Clasa").endsWith(" (2025–2026) 12")
                .doesNotContain("  ");
    }
}
