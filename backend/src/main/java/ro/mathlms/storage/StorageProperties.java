package ro.mathlms.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** The folders the uploaded pictures and recordings go in (inside the uploads volume, or the same names as keys in the S3 bucket). */
@ConfigurationProperties(prefix = "app.storage")
public record StorageProperties(String quizPhotosDir, String questionImagesDir, String enChapterImagesDir,
                                String messageImagesDir, String teacherAudioDir) {
}
