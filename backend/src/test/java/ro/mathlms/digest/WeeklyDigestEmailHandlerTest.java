package ro.mathlms.digest;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.UnsubscribeLinks;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * One weekly-summary email: to the student (link to /saptamana) or to the parent (link to the child's week), each
 * with their own unsubscribe token; nothing goes to someone who switched the emails off, was erased, has no parent,
 * or whose summary is gone; a mail failure throws so the outbox retries.
 */
class WeeklyDigestEmailHandlerTest {

    private static final LocalDate WEEK = LocalDate.of(2026, 11, 30);

    private final OutboxPayloadCodec codec = new OutboxPayloadCodec();
    private final WeeklyDigestService digests = mock(WeeklyDigestService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final EmailService email = mock(EmailService.class);
    private final UnsubscribeLinks links = mock(UnsubscribeLinks.class);
    private final WeeklyDigestEmailHandler handler = new WeeklyDigestEmailHandler(codec, digests, users, email, links,
            new ConsentPolicy(false));

    private User parent;
    private User ana;
    private final WeeklyDigestDto digest = new WeeklyDigestDto(WEEK, WEEK.plusDays(6), "Ana Pop", 12, 35, 3, 2,
            List.of(new WeeklyDigestDto.Grade("Fracții", 8, 10)), List.of("Prima serie"), 1, 4, false);

    @BeforeEach
    void setUp() {
        parent = withId(new User("maria@scoala.ro", "Maria Pop", Role.PARENT), 1L);
        ana = withId(new User("ana@scoala.ro", "Ana Pop", Role.STUDENT), 2L);
        ana.linkParent(parent);
        when(users.findById(2L)).thenReturn(Optional.of(ana));
        when(digests.of(2L, WEEK)).thenReturn(Optional.of(digest));
        when(links.tokenFor("ana@scoala.ro")).thenReturn("tok-ana");
        when(links.tokenFor("maria@scoala.ro")).thenReturn("tok-maria");
    }

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }

    private String payload(WeeklyDigestPayload.Audience audience) {
        return codec.serialize(new WeeklyDigestPayload(2L, WEEK, audience));
    }

    @Test
    void nothingGoesOutAboutAStudentWithoutTheAgreementForTheirAccount() {
        WeeklyDigestEmailHandler strict = new WeeklyDigestEmailHandler(codec, digests, users, email, links, new ConsentPolicy(true));

        strict.handle(payload(WeeklyDigestPayload.Audience.STUDENT));
        strict.handle(payload(WeeklyDigestPayload.Audience.PARENT));

        verifyNoInteractions(email);
    }

    @Test
    void handlesTheWeeklyDigestEventType() {
        assertThat(handler.eventType()).isEqualTo(OutboxEventTypes.WEEKLY_DIGEST_EMAIL);
    }

    @Test
    void theStudentGetsTheirWeekWithTheirOwnUnsubscribeLink() {
        handler.handle(payload(WeeklyDigestPayload.Audience.STUDENT));

        ArgumentCaptor<String> lines = ArgumentCaptor.forClass(String.class);
        verify(email).sendWeeklyDigest(eq("ana@scoala.ro"), eq("Săptămâna ta la mate (30 noiembrie - 6 decembrie)"),
                lines.capture(), eq("/saptamana"), eq("tok-ana"));
        assertThat(lines.getValue()).startsWith("Salut, Ana Pop!\n\nSăptămâna ta (30 noiembrie - 6 decembrie):")
                .contains("- 12 întrebări, 2 teste predate, 3 zile cu lucru.")
                .contains("- cam 35 de minute de lucru")
                .contains("- nota la „Fracții”: 8 / 10 p")
                .contains("- insignă nouă: Prima serie")
                .contains("- 1 temă nepredată la termen")
                .endsWith("- seria la recapitulare: 4 zile");
    }

    @Test
    void theParentGetsTheChildsWeekWithALinkToTheChildsPage() {
        handler.handle(payload(WeeklyDigestPayload.Audience.PARENT));

        ArgumentCaptor<String> lines = ArgumentCaptor.forClass(String.class);
        verify(email).sendWeeklyDigest(eq("maria@scoala.ro"), eq("Săptămâna lui Ana Pop (30 noiembrie - 6 decembrie)"),
                lines.capture(), eq("/parent/children/2/saptamana"), eq("tok-maria"));
        assertThat(lines.getValue()).startsWith("Bună!\n\nSăptămâna lui Ana Pop (30 noiembrie - 6 decembrie):");
    }

    @Test
    void anUnsubscribedRecipientGetsNothing() {
        parent.setWeeklyDigestEnabled(false);
        handler.handle(payload(WeeklyDigestPayload.Audience.PARENT));
        ana.setWeeklyDigestEnabled(false);
        handler.handle(payload(WeeklyDigestPayload.Audience.STUDENT));

        verifyNoInteractions(email);
    }

    @Test
    void aStudentWithoutAParentSendsNothingToTheParent() {
        User alone = withId(new User("ion@scoala.ro", "Ion", Role.STUDENT), 3L);
        when(users.findById(3L)).thenReturn(Optional.of(alone));
        when(digests.of(3L, WEEK)).thenReturn(Optional.of(digest));

        handler.handle(codec.serialize(new WeeklyDigestPayload(3L, WEEK, WeeklyDigestPayload.Audience.PARENT)));

        verifyNoInteractions(email);
    }

    @Test
    void anErasedStudentOrParentGetsNothing() {
        parent.erase("anon-p@x", "Anonim");
        handler.handle(payload(WeeklyDigestPayload.Audience.PARENT));
        ana.erase("anon-a@x", "Anonim");
        handler.handle(payload(WeeklyDigestPayload.Audience.STUDENT));

        verifyNoInteractions(email);
    }

    @Test
    void aSummaryOrAccountGoneMeanwhileSendsNothing() {
        when(digests.of(2L, WEEK)).thenReturn(Optional.empty());
        handler.handle(payload(WeeklyDigestPayload.Audience.STUDENT));
        when(users.findById(2L)).thenReturn(Optional.empty());
        handler.handle(payload(WeeklyDigestPayload.Audience.STUDENT));

        verifyNoInteractions(email);
    }

    @Test
    void aMailFailureThrowsSoTheOutboxRetries() {
        doThrow(new IllegalStateException("smtp down")).when(email)
                .sendWeeklyDigest(anyString(), anyString(), anyString(), anyString(), anyString());

        assertThatThrownBy(() -> handler.handle(payload(WeeklyDigestPayload.Audience.STUDENT)))
                .hasMessageContaining("smtp down");
    }

    @Test
    void aQuietWeekAcrossTwoMonthsReadsGently() {
        LocalDate lastWeekOfYear = LocalDate.of(2026, 12, 28);
        WeeklyDigestDto quiet = new WeeklyDigestDto(lastWeekOfYear, lastWeekOfYear.plusDays(6), "Ana Pop", 0, 0, 0, 0,
                List.of(), List.of(), 0, 0, true);

        assertThat(DigestText.week(quiet)).isEqualTo("28 decembrie - 3 ianuarie");
        assertThat(DigestText.lines(quiet, false)).isEqualTo("Salut, Ana Pop!\n\nSăptămâna ta (28 decembrie - 3 ianuarie):"
                + "\n- Nicio întrebare și niciun test săptămâna trecută.");
        assertThat(DigestText.count(1, "minut", "minute")).isEqualTo("1 minut");
        assertThat(DigestText.count(101, "zi", "zile")).isEqualTo("101 zile");
        assertThat(DigestText.count(120, "zi", "zile")).isEqualTo("120 de zile");
    }
}
