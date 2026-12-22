package ro.mathlms;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideOutsideOfPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.freeze.FreezingArchRule.freeze;

/**
 * Which package may depend on which (one package per domain). Each rule is written over code that breaks it today: those
 * violations are recorded in src/test/resources/archunit_store, and only new ones fail.
 */
@AnalyzeClasses(packages = "ro.mathlms", importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

    @ArchTest
    static final ArchRule commonDependsOnNoModule = freeze(noClasses().that().resideInAPackage("ro.mathlms.common..")
            .should().dependOnClassesThat(resideInAPackage("ro.mathlms..")
                    .and(resideOutsideOfPackage("ro.mathlms.common.."))));

    @ArchTest
    static final ArchRule contentDoesNotKnowTests = freeze(mustNotDependOn("content", "quiz"));

    @ArchTest
    static final ArchRule authDoesNotKnowGdpr = freeze(mustNotDependOn("auth", "gdpr"));

    @ArchTest
    static final ArchRule enChaptersDoNotKnowFormulas = freeze(mustNotDependOn("enchapter", "formulas"));

    @ArchTest
    static final ArchRule notificationsDoNotKnowTests = freeze(mustNotDependOn("notification", "quiz"));

    private static ArchRule mustNotDependOn(String from, String to) {
        return noClasses().that().resideInAPackage("ro.mathlms." + from + "..")
                .should().dependOnClassesThat().resideInAPackage("ro.mathlms." + to + "..");
    }
}
