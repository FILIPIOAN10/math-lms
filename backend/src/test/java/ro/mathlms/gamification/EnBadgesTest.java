package ro.mathlms.gamification;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.enchapter.EnArea;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.EnMasteryService.EnChapterMasteryDto;
import ro.mathlms.mastery.EnPredictionService;
import ro.mathlms.studyplan.EnGoalService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The nightly EN badges: a chapter at 80%+ over at least five questions (not one with too few questions, a lower
 * level or no level yet), the estimated grade reaching the target (not without an estimate or without a target), and
 * nothing new on a second night because BadgeService gives each badge once.
 */
class EnBadgesTest {

    private final BadgeService badges = mock(BadgeService.class);
    private final EnMasteryService mastery = mock(EnMasteryService.class);
    private final EnPredictionService prediction = mock(EnPredictionService.class);
    private final EnGoalService goals = mock(EnGoalService.class);
    private final EnBadges enBadges = new EnBadges(badges, mastery, prediction, goals);

    private final User ana = new User("ana@scoala.ro", "Ana", Role.STUDENT);

    private static EnChapterMasteryDto chapter(long id, String code, Integer percent, int questions) {
        return new EnChapterMasteryDto(id, code, "Capitol " + code, EnArea.ALGEBRA, 0, 0, percent, questions, true);
    }

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(ana, "id", 2L);
        when(mastery.forStudent(ana)).thenReturn(List.of(
                chapter(1L, "A1", 90, 10),   // mastered
                chapter(2L, "A2", 85, 3),    // too few questions
                chapter(3L, "A3", 70, 20),   // under 80%
                chapter(4L, "A4", null, 0))); // never met
        when(prediction.examPoints()).thenReturn(Map.of("A1", 45.0, "A3", 45.0));
        when(badges.award(any(), any(), any(), anyString())).thenReturn(true, true, false, false);
    }

    @Test
    void aMasteredChapterAndAReachedTargetEachGiveOneBadgeAndASecondNightNothing() {
        when(goals.goal(2L)).thenReturn(Optional.of(new EnGoalService.Goal(5.0, null, LocalDate.of(2026, 11, 1))));

        assertThat(enBadges.check(ana)).isEqualTo(2);
        verify(badges).award(ana, BadgeCode.CHAPTER_MASTERED, "1", "Capitol A1");
        verify(badges, never()).award(eq(ana), eq(BadgeCode.CHAPTER_MASTERED), eq("2"), anyString());
        verify(badges, never()).award(eq(ana), eq(BadgeCode.CHAPTER_MASTERED), eq("3"), anyString());
        verify(badges, never()).award(eq(ana), eq(BadgeCode.CHAPTER_MASTERED), eq("4"), anyString());
        verify(badges).award(eq(ana), eq(BadgeCode.GOAL_REACHED), isNull(), startsWith("Nota estimată "));

        assertThat(enBadges.check(ana)).isZero(); // BadgeService refuses the repeats
    }

    @Test
    void aTargetAboveTheEstimateGivesNoGoalBadge() {
        when(goals.goal(2L)).thenReturn(Optional.of(new EnGoalService.Goal(10.0, null, LocalDate.of(2026, 11, 1))));

        assertThat(enBadges.check(ana)).isEqualTo(1);
        verify(badges, never()).award(any(), eq(BadgeCode.GOAL_REACHED), any(), anyString());
    }

    @Test
    void withoutATargetOrWithTooFewAnswersThereIsNoGoalBadge() {
        when(goals.goal(2L)).thenReturn(Optional.empty());
        assertThat(enBadges.check(ana)).isEqualTo(1);

        when(mastery.forStudent(ana)).thenReturn(List.of(chapter(1L, "A1", 100, 6))); // under 20 answers: no estimate
        when(goals.goal(2L)).thenReturn(Optional.of(new EnGoalService.Goal(2.0, null, LocalDate.of(2026, 11, 1))));
        enBadges.check(ana);

        verify(badges, never()).award(any(), eq(BadgeCode.GOAL_REACHED), any(), anyString());
    }
}
