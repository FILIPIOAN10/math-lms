package ro.mathlms.storage;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.UUID;

/**
 * The default provider: store files on the local filesystem under {@code path}. Active when
 * {@code file.storage.provider} is absent or {@code local}. Good for dev and single-node; for
 * multi-node or durability, add the S3 provider later.
 *
 * <p>Returns the generated filename (not a URL) — serve it back via a download endpoint / resource
 * handler mapped at the public image path.
 */
@Service
@ConditionalOnProperty(name = "file.storage.provider", havingValue = "local", matchIfMissing = true)
public class FileServiceImpl implements FileService {

    @Override
    public String uploadImage(String path, MultipartFile file) throws IOException {
        try (InputStream in = file.getInputStream()) {
            return store(path, UUID.randomUUID() + extensionOf(file.getOriginalFilename()), in);
        }
    }

    @Override
    public String uploadFile(String path, byte[] content, String extension, String contentType) throws IOException {
        return store(path, UUID.randomUUID() + extension, new ByteArrayInputStream(content));
    }

    private static String store(String path, String fileName, InputStream content) throws IOException {
        Path base = Paths.get(path).toAbsolutePath().normalize();
        // Not File.mkdirs: it answers "no" to whoever comes second when a class sends its first photos at once.
        Files.createDirectories(base);
        Path target = base.resolve(fileName).normalize();
        // defense in depth, like loadImage: never outside the folder, and right in it (not a sub-folder)
        if (!target.startsWith(base) || !base.equals(target.getParent())) {
            throw new IOException("Invalid file name: " + fileName);
        }
        Files.copy(content, target);
        return fileName;
    }

    @Override
    public void deleteImage(String path, String imageName) throws IOException {
        if (imageName == null || imageName.isBlank()
                || imageName.startsWith("http://") || imageName.startsWith("https://")) {
            return;
        }
        Path base = Paths.get(path).toAbsolutePath().normalize();
        Path target = base.resolve(imageName).normalize();
        if (!target.startsWith(base) || target.equals(base)) { // a crafted name never deletes outside the folder
            throw new IOException("Invalid image name: " + imageName);
        }
        File file = target.toFile();
        if (file.exists() && !file.delete()) {
            throw new IOException("Failed to delete image: " + file.getAbsolutePath());
        }
    }

    @Override
    public String copyImage(String path, String imageName) throws IOException {
        Path base = Paths.get(path).toAbsolutePath().normalize();
        Path source = base.resolve(imageName).normalize();
        if (!source.startsWith(base) || !Files.isReadable(source)) {
            throw new FileNotFoundException("Image not found: " + imageName);
        }
        String copyName = UUID.randomUUID() + extensionOf(imageName);
        Files.copy(source, base.resolve(copyName));
        return copyName;
    }

    /** ".jpg" for "photo.jpg"; "" when there is no filename or no dot. */
    /**
     * ".jpg" from the file name - which the uploader controls, so only a picture's extension is kept (".b/../../x",
     * ".ph p", ".html", ".js" are dropped and the stored name is then just the UUID). The name decides the type the
     * file is served with ({@link StoredImage}), so a page or a script must never be stored under its own extension
     * (audit 2026-11-27 M1).
     */
    static String extensionOf(String originalFilename) {
        if (originalFilename == null) {
            return "";
        }
        int dot = originalFilename.lastIndexOf('.');
        String extension = dot < 0 ? "" : originalFilename.substring(dot + 1);
        return PICTURE_EXTENSIONS.contains(extension.toLowerCase(java.util.Locale.ROOT)) ? "." + extension : "";
    }

    private static final java.util.Set<String> PICTURE_EXTENSIONS = java.util.Set.of("png", "jpg", "jpeg", "gif", "webp");
    @Override
    public Resource loadImage(String path, String imageName) throws IOException {
        Path base = Paths.get(path).toAbsolutePath().normalize();
        Path filePath = base.resolve(imageName).normalize();
        // Defense in depth: never let a crafted name escape the storage directory.
        if (!filePath.startsWith(base)) {
            throw new FileNotFoundException("Invalid image name: " + imageName);
        }
        Resource resource = new UrlResource(filePath.toUri());
        if (resource.exists() && resource.isReadable()) {
            return resource;
        } else {
            throw new FileNotFoundException("Fișierul nu a fost găsit sau nu poate fi citit: " + imageName);
        }
    }
}
