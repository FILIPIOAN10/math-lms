package ro.mathlms.reports;

import org.junit.jupiter.api.Test;
import ro.mathlms.reports.ProgressReportDtos.ChapterRow;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ProgressReportBuilderTest {

    @Test
    void chaptersComeByAreaThenNumber() {
        List<ChapterRow> rows = List.of(new ChapterRow("A10", "x", 1, 1), new ChapterRow("G1", "x", 1, 1),
                new ChapterRow("A2", "x", 1, 1));
        assertThat(rows.stream().sorted(ProgressReportBuilder.BY_CODE).map(ChapterRow::code))
                .containsExactly("A2", "A10", "G1");
    }

    @Test
    void theLongestStreakCountsConsecutiveDays() {
        LocalDate d = LocalDate.of(2026, 10, 1);
        assertThat(ProgressReportBuilder.longestStreak(List.of())).isZero();
        assertThat(ProgressReportBuilder.longestStreak(List.of(d, d.plusDays(1), d.plusDays(2), d.plusDays(5), d.plusDays(6))))
                .isEqualTo(3);
    }
}
