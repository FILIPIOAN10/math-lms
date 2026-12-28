package ro.mathlms.storage;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

import java.io.File;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The local provider end to end, WITHOUT Spring or Docker: upload writes a uniquely-named file with
 * the right extension, delete removes it, and an external URL is ignored by delete.
 */
class FileServiceImplTest {

    private final FileServiceImpl fileService = new FileServiceImpl();

    @Test
    void uploadThenDelete(@TempDir Path dir) throws Exception {
        String path = dir.toString();
        MockMultipartFile file = new MockMultipartFile(
                "file", "rezolvare.jpg", "image/jpeg", "bytes".getBytes());

        String stored = fileService.uploadImage(path, file);

        assertThat(stored).endsWith(".jpg");
        assertThat(new File(path, stored)).exists();

        fileService.deleteImage(path, stored);
        assertThat(new File(path, stored)).doesNotExist();
    }

    @Test
    void createsNestedDirectory(@TempDir Path dir) throws Exception {
        String path = dir.resolve("uploads").resolve("quiz-photos").toString();
        MockMultipartFile file = new MockMultipartFile(
                "file", "a.png", "image/png", "bytes".getBytes());

        String stored = fileService.uploadImage(path, file);

        assertThat(new File(path, stored)).exists();
    }

    @Test
    void deleteIgnoresExternalUrls(@TempDir Path dir) throws Exception {
        // Must not touch the filesystem for an http(s) reference.
        fileService.deleteImage(dir.toString(), "https://cdn.example.com/a.jpg");
    }

    @Test
    void anUploadedFileNameCannotSteerWhereTheFileGoes(@TempDir Path dir) throws Exception {
        // The browser-sent name is attacker-controlled: "a.b/../../x" used to become the extension ".b/../../x"
        // (CodeQL java/path-injection #6). Only a short alphanumeric extension is kept now.
        Path store = dir.resolve("store");
        MockMultipartFile crafted = new MockMultipartFile(
                "file", "a.b/../../escaped", "image/png", "bytes".getBytes());

        String stored = fileService.uploadImage(store.toString(), crafted);

        assertThat(stored).doesNotContain("/").doesNotContain("\\").doesNotContain("..");
        assertThat(store.resolve(stored)).exists();
        assertThat(dir.resolve("escaped")).doesNotExist();
    }

    @Test
    void keepsOnlyAPlainExtension() throws Exception {
        assertThat(FileServiceImpl.extensionOf("Rezolvare.JPEG")).isEqualTo(".JPEG");
        assertThat(FileServiceImpl.extensionOf("poza.webp")).isEqualTo(".webp");
        assertThat(FileServiceImpl.extensionOf("fara-extensie")).isEmpty();
        assertThat(FileServiceImpl.extensionOf("x.ph p")).isEmpty();
        assertThat(FileServiceImpl.extensionOf("x.verylongext")).isEmpty();
        assertThat(FileServiceImpl.extensionOf(null)).isEmpty();
    }

    /** Audit 2026-11-27 M1: a stored "x.html" or "x.js" would later be served as a page or a script. */
    @Test
    void keepsOnlyAPictureExtension() {
        assertThat(FileServiceImpl.extensionOf("pagina.html")).isEmpty();
        assertThat(FileServiceImpl.extensionOf("cod.js")).isEmpty();
        assertThat(FileServiceImpl.extensionOf("desen.svg")).isEmpty();
        assertThat(FileServiceImpl.extensionOf("date.xml")).isEmpty();
        assertThat(FileServiceImpl.extensionOf("figura.png")).isEqualTo(".png");
        assertThat(FileServiceImpl.extensionOf("poza.jpg")).isEqualTo(".jpg");
        assertThat(FileServiceImpl.extensionOf("veche.gif")).isEqualTo(".gif");
    }

    @Test
    void loadRejectsPathTraversal(@TempDir Path dir) {
        // A crafted name must not escape the storage directory.
        assertThatThrownBy(() -> fileService.loadImage(dir.resolve("quiz-photos").toString(), "../../secret.txt"))
                .isInstanceOf(java.io.FileNotFoundException.class);
    }

    @Test
    void deleteNeverReachesOutsideTheFolder(@TempDir Path dir) throws Exception {
        Path outside = java.nio.file.Files.writeString(dir.resolve("keep.txt"), "not an upload");
        java.nio.file.Files.createDirectories(dir.resolve("quiz-photos"));

        assertThatThrownBy(() -> fileService.deleteImage(dir.resolve("quiz-photos").toString(), "../keep.txt"))
                .isInstanceOf(java.io.IOException.class);
        assertThat(outside).exists();
    }

    /** On a new server a class sends its first photos at once, and each one finds the folder missing. */
    @Test
    void theFirstPhotosSentAtOnceAllFindTheirFolder(@TempDir Path root) throws Exception {
        try (var threads = Executors.newFixedThreadPool(8)) {
            for (int round = 0; round < 200; round++) {
                String folder = root.resolve("uploads" + round).resolve("quiz-photos").toString();
                var together = new CyclicBarrier(8);
                var photos = new ArrayList<Future<String>>();
                for (int i = 0; i < 8; i++) {
                    photos.add(threads.submit(() -> {
                        together.await();
                        return fileService.uploadImage(folder,
                                new MockMultipartFile("file", "poza.png", "image/png", new byte[]{1}));
                    }));
                }
                for (var photo : photos) {
                    assertThat(Path.of(folder, photo.get())).exists();
                }
            }
        }
    }
}
