package ro.mathlms.ingest;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.quiz.InvalidQuizException;
import ro.mathlms.quiz.QuestionImageService;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Cutting a figure again from its kept page. There is no model call here (the plan named one): the failures are a bad
 * box, a kept page that cannot be read and bytes that are not an image.
 */
class FigureRecutServiceTest {

    private final QuestionImageService images = mock(QuestionImageService.class);
    private final FigureRecutService service = new FigureRecutService(images);

    private static byte[] page() throws IOException {
        BufferedImage image = new BufferedImage(400, 300, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 400, 300);
        g.setColor(Color.BLACK);
        g.drawLine(50, 50, 350, 250);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    @Test
    void cutsTheKeptPageAndReplacesTheFigureWithTheBox() throws Exception {
        when(images.loadFigureSource(5L)).thenReturn(new ByteArrayResource(page()));
        List<Integer> box = List.of(0, 0, 500, 500);

        service.recut(5L, box);

        ArgumentCaptor<MultipartFile> upload = ArgumentCaptor.forClass(MultipartFile.class);
        verify(images).replaceFigure(eq(5L), upload.capture(), eq(box));
        BufferedImage cut = ImageIO.read(new ByteArrayInputStream(upload.getValue().getBytes()));
        assertThat(cut).isNotNull();
        assertThat(upload.getValue().getContentType()).isIn("image/png", "image/jpeg");
    }

    @Test
    void aBoxThatIsNotARectangleInsideThePageIsRefusedBeforeAnythingIsRead() {
        for (List<Integer> bad : List.of(List.of(0, 0, 500), List.of(0, 0, 500, 1001), List.of(-1, 0, 500, 500),
                List.of(500, 0, 500, 900), List.of(0, 600, 500, 100), Arrays.asList(0, null, 500, 500))) {
            assertThatThrownBy(() -> service.recut(5L, bad)).as(String.valueOf(bad))
                    .isInstanceOf(InvalidQuizException.class);
        }
        assertThatThrownBy(() -> service.recut(5L, null)).isInstanceOf(InvalidQuizException.class);
        verifyNoInteractions(images);
    }

    @Test
    void aKeptPageThatCannotBeReadIsAnErrorAndNothingIsReplaced() {
        Resource broken = new ByteArrayResource(new byte[0]) {
            @Override
            public InputStream getInputStream() throws IOException {
                throw new IOException("disk gone");
            }

            @Override
            public byte[] getContentAsByteArray() throws IOException {
                throw new IOException("disk gone");
            }
        };
        when(images.loadFigureSource(5L)).thenReturn(broken);

        assertThatThrownBy(() -> service.recut(5L, List.of(0, 0, 500, 500)))
                .isInstanceOf(UncheckedIOException.class).hasMessage("Nu am putut citi pagina desenului");
        verify(images, never()).replaceFigure(any(), any(), anyList());
    }

    @Test
    void bytesThatAreNotAnImageAreAnErrorAndNothingIsReplaced() {
        when(images.loadFigureSource(5L)).thenReturn(new ByteArrayResource("not a picture".getBytes()));

        assertThatThrownBy(() -> service.recut(5L, List.of(0, 0, 500, 500)))
                .isInstanceOf(UncheckedIOException.class).hasMessage("Nu am putut decupa desenul");
        verify(images, never()).replaceFigure(any(), any(), anyList());
    }
}
