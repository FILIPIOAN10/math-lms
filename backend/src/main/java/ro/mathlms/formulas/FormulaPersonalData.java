package ro.mathlms.formulas;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

/** What {@code formulas} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class FormulaPersonalData {

    @Bean
    @Order(140)
    public ExportSection formulaExport(FormulaSheetService formulaSheet) {
        return (userId, archive) -> archive.put("formulaSheet", formulaSheet.export(userId).stream()
                .map(e -> new FormulaEntry(e.chapterCode(), e.name(), e.latex(), e.note(), e.own(), e.box(),
                        e.dueOn() == null ? null : e.dueOn().toString()))
                .toList());
    }

    @Bean
    @Order(80)
    public ErasureStep formulaErasure(FormulaSheetService formulaSheet) {
        // 6.5: their sheet, own formulas and notes
        return erasure -> formulaSheet.eraseStudent(erasure.userId());
    }

    /** One formula of „Fișa mea de formule” (6.5); {@code own} = written by the student. */
    record FormulaEntry(String chapter, String name, String latex, String note, boolean own, int box, String dueOn) {
    }
}
