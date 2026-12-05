package ro.mathlms.storage;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;

import java.util.Properties;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * In production the backend's filesystem is read-only except the uploads volume (/app/uploads). A storage folder
 * outside it works in tests and fails only on the server: message pictures were stored in "messages" until 0.20.1.
 * Every {@code app.storage.*-dir} in application.yml, a new one included, must default to a folder under uploads/.
 */
class StorageDirsTest {

    private static final Pattern PLACEHOLDER = Pattern.compile("\\$\\{[A-Z0-9_]+:(.*)}");

    @Test
    void everyStorageDirDefaultsToAFolderInsideTheUploadsVolume() {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yml"));
        Properties properties = yaml.getObject();
        assertThat(properties).isNotNull();

        var dirs = properties.stringPropertyNames().stream()
                .filter(name -> name.startsWith("app.storage.") && name.endsWith("-dir"))
                .sorted().toList();
        assertThat(dirs).contains("app.storage.quiz-photos-dir", "app.storage.message-images-dir");

        for (String name : dirs) {
            String value = properties.getProperty(name);
            Matcher placeholder = PLACEHOLDER.matcher(value);
            String folder = placeholder.matches() ? placeholder.group(1) : value;
            assertThat(folder).as(name).startsWith("uploads/");
        }
    }
}
