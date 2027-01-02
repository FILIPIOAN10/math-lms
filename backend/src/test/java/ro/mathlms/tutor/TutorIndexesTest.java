package ro.mathlms.tutor;

import org.junit.jupiter.api.Test;
import ro.mathlms.tutor.TutorClient.IndexReport;
import ro.mathlms.tutor.TutorIndexes.Engine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** The switch between the two writers of the indexes: the one not chosen is never asked. */
class TutorIndexesTest {

    private final TutorClient client = mock(TutorClient.class);
    private final SimilarIndexer similar = mock(SimilarIndexer.class);
    private final LessonIndexer lessons = mock(LessonIndexer.class);

    @Test
    void javaDoesNotAskTheTutorService() {
        when(similar.run()).thenReturn(new IndexReport(1, 2, 3));
        when(lessons.run()).thenReturn(new IndexReport(4, 5, 6));
        TutorIndexes indexes = new TutorIndexes(Engine.JAVA, client, similar, lessons);

        assertThat(indexes.indexSimilar()).isEqualTo(new IndexReport(1, 2, 3));
        assertThat(indexes.indexLessons()).isEqualTo(new IndexReport(4, 5, 6));
        verifyNoInteractions(client);
    }

    @Test
    void pythonLeavesItToTheTutorService() {
        when(client.indexSimilar()).thenReturn(new IndexReport(1, 2, 3));
        when(client.indexLessons()).thenReturn(new IndexReport(4, 5, 6));
        TutorIndexes indexes = new TutorIndexes(Engine.PYTHON, client, similar, lessons);

        assertThat(indexes.indexSimilar()).isEqualTo(new IndexReport(1, 2, 3));
        assertThat(indexes.indexLessons()).isEqualTo(new IndexReport(4, 5, 6));
        verifyNoInteractions(similar, lessons);
    }
}
