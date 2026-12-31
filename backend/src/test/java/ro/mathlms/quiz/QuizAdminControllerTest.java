package ro.mathlms.quiz;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.quiz.QuizDtos.ItemDto;
import ro.mathlms.quiz.QuizDtos.QuizSummaryDto;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class QuizAdminControllerTest {

    private final QuizAdminService service = mock(QuizAdminService.class);
    private final QuizItemService itemService = mock(QuizItemService.class);
    private final QuizAdminController controller = new QuizAdminController(service, itemService, new TeacherScope(null, org.mockito.Mockito.mock(ro.mathlms.audit.SecurityAuditLog.class)),
            new AnswerKeyChecks(mock(QuizStatsService.class)), mock(WhyWrongService.class));

    @Test
    void listMapsToSummaries() {
        when(service.listQuizzes()).thenReturn(List.of(new Quiz("Simulare EN", "d")));

        List<QuizSummaryDto> result = controller.list();

        assertThat(result).singleElement().satisfies(dto -> {
            assertThat(dto.title()).isEqualTo("Simulare EN");
            assertThat(dto.status()).isEqualTo(QuizStatus.DRAFT);
        });
    }

    @Test
    void summaryTellsWhichClassTheQuizIsFor() {
        Quiz forNinth = new Quiz("Simulare EN", "d");
        forNinth.assignToClass(new SchoolClass("Clasa a 9-a", null));
        when(service.listQuizzes()).thenReturn(List.of(forNinth, new Quiz("Pentru toți", null)));

        List<QuizSummaryDto> result = controller.list();

        assertThat(result).extracting(QuizSummaryDto::schoolClassName)
                .containsExactly("Clasa a 9-a", null);
    }

    @Test
    void createReturns201() {
        when(service.createQuiz(new QuizSettings("Simulare EN", "d", null, null, false, null, 2))).thenReturn(new Quiz("Simulare EN", "d"));

        ResponseEntity<QuizSummaryDto> response =
                controller.create(new QuizRequest("Simulare EN", "d", null, null, null, null, 2));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().title()).isEqualTo("Simulare EN");
    }

    @Test
    void addItemReturns201AndDelegates() {
        ItemRequest request = new ItemRequest(QuizItemType.OPEN, 1, "x", 10, null, null);
        ItemDto dto = new ItemDto(1L, 1, QuizItemType.OPEN, "x", 10, null, List.of(), List.of(), null, null, null, false, List.of(), null, null, null, null, null);
        when(itemService.addItem(3L, request)).thenReturn(dto);

        ResponseEntity<ItemDto> response = controller.addItem(3L, request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(response.getBody()).isEqualTo(dto);
    }

    @Test
    void moveItemDelegatesWithTheDirection() {
        assertThat(controller.moveItem(7L, true).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(service).moveItem(7L, true);
    }

    @Test
    void duplicateItemDelegates() {
        assertThat(controller.duplicateItem(7L).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(service).duplicateItem(7L);
    }

    @Test
    void deleteItemReturns204() {
        ResponseEntity<Void> response = controller.deleteItem(7L);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(itemService).deleteItem(7L);
    }

    @Test
    void summariesPassTheServiceRowsThrough() {
        QuizListSummaryDto row = new QuizListSummaryDto(7L, 3, 2, 7.42, null, 0);
        when(service.listSummaries()).thenReturn(List.of(row));

        assertThat(controller.summaries()).containsExactly(row);
    }
}
