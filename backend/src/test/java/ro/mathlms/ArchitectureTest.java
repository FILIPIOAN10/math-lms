package ro.mathlms;

import com.tngtech.archunit.core.domain.Dependency;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideOutsideOfPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.assertj.core.api.Assertions.assertThat;

/** Which package may depend on which (one package per domain). */
@AnalyzeClasses(packages = "ro.mathlms", importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

    @ArchTest
    static final ArchRule commonDependsOnNoModule = noClasses().that().resideInAPackage("ro.mathlms.common..")
            .should().dependOnClassesThat(resideInAPackage("ro.mathlms..")
                    .and(resideOutsideOfPackage("ro.mathlms.common..")));

    @ArchTest
    static final ArchRule contentDoesNotKnowTests = mustNotDependOn("content", "quiz");

    @ArchTest
    static final ArchRule authDoesNotKnowGdpr = mustNotDependOn("auth", "gdpr");

    @ArchTest
    static final ArchRule enChaptersDoNotKnowFormulas = mustNotDependOn("enchapter", "formulas");

    @ArchTest
    static final ArchRule notificationsDoNotKnowTests = mustNotDependOn("notification", "quiz");

    @ArchTest
    static final ArchRule feedbackDoesNotKnowTests = mustNotDependOn("feedback", "quiz");

    /**
     * The dependencies that still close a cycle between packages, each one or two classes (named at the right). Without
     * them the packages form no cycle; delete a line once its classes no longer need the other package.
     */
    private static final List<String> KNOWN_BACK_DEPENDENCIES = List.of(
            "cache -> quiz",             // CacheConfig
            "enchapter -> tutor",        // EnChapterLessonService, EnChapterWrittenLessonService
            "quiz -> messaging",         // UnfinishedAttempts
            "quiz -> paper",             // AttemptOrder, QuizAttempt
            "gamification -> studyplan", // EnBadges
            "mastery -> parent",         // EnMasteryController
            "mistakes -> parent",        // MistakeNotebookController
            "review -> gamification",    // ReviewService
            "invite -> auth",            // AdminInviteUsedEmailHandler
            "notification -> auth",      // NotificationService
            "notification -> push",      // NotificationService
            "teaching -> content",       // TeacherScope
            "ingest -> aigrading");      // BaremService, BaremWorker

    /**
     * Checked here rather than with ArchUnit's {@code slices().should().beFreeOfCycles()}: 1.5.1 reports the
     * aigrading - ingest cycle when it is given only those two packages, and misses it in the whole project.
     */
    @ArchTest
    static void noNewCycleBetweenPackages(JavaClasses classes) {
        Map<String, Set<String>> uses = packageDependencies(classes);
        for (String known : KNOWN_BACK_DEPENDENCIES) {
            String[] way = known.split(" -> ");
            assertThat(uses.getOrDefault(way[0], new HashSet<>()).remove(way[1]))
                    .as("%s is gone: delete it from KNOWN_BACK_DEPENDENCIES", known)
                    .isTrue();
        }
        List<String> inACycle = uses.keySet().stream().filter(name -> reachable(name, uses).contains(name))
                .sorted().toList();
        assertThat(inACycle).as("packages in a new dependency cycle").isEmpty();
    }

    private static ArchRule mustNotDependOn(String from, String to) {
        return noClasses().that().resideInAPackage("ro.mathlms." + from + "..")
                .should().dependOnClassesThat().resideInAPackage("ro.mathlms." + to + "..");
    }

    /** Package → the other packages its classes use. */
    private static Map<String, Set<String>> packageDependencies(JavaClasses classes) {
        Map<String, Set<String>> uses = new HashMap<>();
        for (JavaClass origin : classes) {
            for (Dependency dependency : origin.getDirectDependenciesFromSelf()) {
                String from = domain(origin);
                String to = domain(dependency.getTargetClass().getBaseComponentType());
                if (from != null && to != null && !from.equals(to)) {
                    uses.computeIfAbsent(from, key -> new HashSet<>()).add(to);
                }
            }
        }
        return uses;
    }

    /** Every package reached from {@code start} through one or more dependencies. */
    private static Set<String> reachable(String start, Map<String, Set<String>> uses) {
        Set<String> seen = new HashSet<>();
        Deque<String> next = new ArrayDeque<>(uses.getOrDefault(start, Set.of()));
        while (!next.isEmpty()) {
            String name = next.pop();
            if (seen.add(name)) {
                next.addAll(uses.getOrDefault(name, Set.of()));
            }
        }
        return seen;
    }

    /** {@code ro.mathlms.quiz} → {@code quiz}; {@code null} outside the domain packages. */
    private static String domain(JavaClass type) {
        String name = type.getPackageName();
        return name.startsWith("ro.mathlms.") ? name.substring("ro.mathlms.".length()).split("\\.")[0] : null;
    }
}
