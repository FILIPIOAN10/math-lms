package ro.mathlms.enchapter;

import ro.mathlms.storage.StorageProperties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.storage.FileService;

import java.io.IOException;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class EnChapterImagesTest {

    private static final byte[] PNG = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");

    private final FileService files = mock(FileService.class);
    private final EnChapterImages images = new EnChapterImages(files, new StorageProperties(null, null, "en-chapters", null, null));

    @AfterEach
    void endTransaction() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    private static void finish(int status) {
        for (TransactionSynchronization sync : TransactionSynchronizationManager.getSynchronizations()) {
            if (status == TransactionSynchronization.STATUS_COMMITTED) {
                sync.afterCommit();
            }
            sync.afterCompletion(status);
        }
    }

    @Test
    void anEmptyUploadIsRefused() {
        assertThatThrownBy(() -> images.store(new MockMultipartFile("file", new byte[0])))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("Alege o imagine.");
        assertThatThrownBy(() -> images.store(null)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void bytesThatAreNotAPictureAreRefusedWhateverTheNameSays() throws IOException {
        MultipartFile fake = new MockMultipartFile("file", "poza.png", "image/png", "<script>".getBytes());
        assertThatThrownBy(() -> images.store(fake)).isInstanceOf(RuntimeException.class);
        verify(files, never()).uploadImage(any(), any());
    }

    @Test
    void aStoredPictureIsRemovedAgainWhenItsChangeRollsBack() throws IOException {
        when(files.uploadImage(eq("en-chapters"), any())).thenReturn("abc.png");
        TransactionSynchronizationManager.initSynchronization();

        String stored = images.store(new MockMultipartFile("file", "p.png", "image/png", PNG));
        finish(TransactionSynchronization.STATUS_ROLLED_BACK);

        assertThat(stored).isEqualTo("abc.png");
        verify(files).deleteImage("en-chapters", "abc.png");
    }

    @Test
    void aStoredPictureStaysWhenItsChangeCommits() throws IOException {
        when(files.uploadImage(eq("en-chapters"), any())).thenReturn("abc.png");
        TransactionSynchronizationManager.initSynchronization();

        images.store(new MockMultipartFile("file", "p.png", "image/png", PNG));
        finish(TransactionSynchronization.STATUS_COMMITTED);

        verify(files, never()).deleteImage(any(), any());
    }

    @Test
    void aFileIsDeletedOnlyOnceItsRemovalCommits() throws IOException {
        TransactionSynchronizationManager.initSynchronization();

        images.deleteAfterCommit("old.png");
        verify(files, never()).deleteImage(any(), any());
        finish(TransactionSynchronization.STATUS_COMMITTED);

        verify(files).deleteImage("en-chapters", "old.png");
    }

    @Test
    void aRolledBackRemovalKeepsTheFile() throws IOException {
        TransactionSynchronizationManager.initSynchronization();

        images.deleteAfterCommit("old.png");
        finish(TransactionSynchronization.STATUS_ROLLED_BACK);

        verify(files, never()).deleteImage(any(), any());
    }

    @Test
    void nothingToDeleteIsFineAndAFailedDeleteIsOnlyLogged() throws IOException {
        images.deleteAfterCommit(null);
        verify(files, never()).deleteImage(any(), any());

        doThrow(new IOException("disk")).when(files).deleteImage("en-chapters", "x.png");
        images.deleteAfterCommit("x.png"); // no transaction: at once, and it must not throw
    }

    @Test
    void loadIsEmptyWhenTheFileIsGone() throws IOException {
        when(files.loadImage("en-chapters", "a.png")).thenReturn(new ByteArrayResource(PNG));
        when(files.loadImage("en-chapters", "gone.png")).thenThrow(new IOException("missing"));

        assertThat(images.load("a.png")).isPresent();
        assertThat(images.load("gone.png")).isEmpty();
    }

    @Test
    void aStorageFailureIsReported() throws IOException {
        when(files.uploadImage(eq("en-chapters"), any())).thenThrow(new IOException("full"));
        assertThatThrownBy(() -> images.store(new MockMultipartFile("file", "p.png", "image/png", PNG)))
                .isInstanceOf(java.io.UncheckedIOException.class);
    }
}
