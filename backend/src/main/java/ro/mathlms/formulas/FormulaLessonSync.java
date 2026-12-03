package ro.mathlms.formulas;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * At every start, the formulas of the approved lessons are read again with the current rules (6.5): a lesson approved
 * before a rule changed offers its formulas to students without a new approval. Idempotent and cheap (one row per EN
 * chapter). A failure is logged, never stops the app: the next approval syncs that lesson anyway.
 */
@Component
public class FormulaLessonSync implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(FormulaLessonSync.class);

    private final FormulaSheetService formulas;

    public FormulaLessonSync(FormulaSheetService formulas) {
        this.formulas = formulas;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            log.info("Formulele din lecții: {} lecții aprobate sincronizate.", formulas.syncApprovedLessons());
        } catch (RuntimeException e) {
            log.warn("Formulele din lecții nu s-au putut sincroniza la pornire.", e);
        }
    }
}
