package ro.mathlms.mistakes;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

/** What {@code mistakes} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class MistakePersonalData {

    @Bean
    @Order(90)
    public ErasureStep mistakeErasure(MistakeNotebookService mistakeNotebook) {
        // 6.1: the notebook, with their own notes on each mistake
        return erasure -> mistakeNotebook.eraseStudent(erasure.userId());
    }
}
