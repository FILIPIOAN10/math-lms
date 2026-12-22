package ro.mathlms.formulas;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

/** What {@code formulas} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class FormulaPersonalData {

    @Bean
    @Order(80)
    public ErasureStep formulaErasure(FormulaSheetService formulaSheet) {
        // 6.5: their sheet, own formulas and notes
        return erasure -> formulaSheet.eraseStudent(erasure.userId());
    }
}
