package ro.mathlms.mistakes;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

import java.util.Objects;

/** What {@code mistakes} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class MistakePersonalData {

    @Bean
    @Order(150)
    public ExportSection mistakeExport(MistakeNotebookService mistakeNotebook) {
        return (userId, archive) -> archive.put("mistakeNotebook", mistakeNotebook.export(userId).stream()
                .map(e -> new MistakeEntry(e.id(), e.itemId(), e.source(), e.firstAttemptId(),
                        e.firstWrongAt().toString(), e.lastWrongAt().toString(), e.correctStreak(),
                        Objects.toString(e.lastCorrectOn(), null), Objects.toString(e.learnedAt(), null),
                        e.studentNote()))
                .toList());
    }

    @Bean
    @Order(90)
    public ErasureStep mistakeErasure(MistakeNotebookService mistakeNotebook) {
        // 6.1: the notebook, with their own notes on each mistake
        return erasure -> mistakeNotebook.eraseStudent(erasure.userId());
    }

    /** One entry of the mistake notebook („Caiet de greșeli”), with the student's note. */
    record MistakeEntry(Long id, Long itemId, String source, Long firstAttemptId, String firstWrongAt,
                        String lastWrongAt, int correctStreak, String lastCorrectOn, String learnedAt,
                        String studentNote) {
    }
}
