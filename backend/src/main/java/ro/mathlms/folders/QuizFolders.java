package ro.mathlms.folders;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * The folders of the list „Teste" (V146). They only sort the signed-in teacher's own view: another teacher of the same
 * test does not see them, and nothing changes for a student.
 */
@Service
public class QuizFolders {

    /** {@code parentId}: the folder it lies in; null = on the page itself. */
    public record FolderDto(Long id, String name, Long parentId) {
    }

    public record PlacedTestDto(Long quizId, Long folderId) {
    }

    /** Every folder, and the folder of each test that is in one. */
    public record FoldersDto(List<FolderDto> folders, List<PlacedTestDto> tests) {
    }

    public record FolderRequest(@NotBlank @Size(max = 100) String name, Long parentId) {
    }

    /** {@code folderId} null = out of any folder. */
    public record PlaceRequest(@NotEmpty @Size(max = 1000) List<@NotNull Long> quizIds, Long folderId) {
    }

    private final NamedParameterJdbcTemplate jdbc;

    public QuizFolders(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** The page puts them in the order of the Romanian alphabet. */
    @Transactional(readOnly = true)
    public FoldersDto of(Long ownerId) {
        MapSqlParameterSource owner = new MapSqlParameterSource("owner", ownerId);
        return new FoldersDto(
                jdbc.query("SELECT id, name, parent_id FROM quiz_folders WHERE owner_id = :owner ORDER BY id", owner,
                        (rs, n) -> new FolderDto(rs.getLong("id"), rs.getString("name"), rs.getObject("parent_id", Long.class))),
                jdbc.query("SELECT quiz_id, folder_id FROM quiz_folder_tests WHERE owner_id = :owner ORDER BY quiz_id", owner,
                        (rs, n) -> new PlacedTestDto(rs.getLong("quiz_id"), rs.getLong("folder_id"))));
    }

    @Transactional
    public FolderDto add(Long ownerId, FolderRequest request) {
        List<FolderDto> all = lockedFolders(ownerId);
        String name = freeName(all, request, null);
        if (request.parentId() != null) {
            find(all, request.parentId());
        }
        Long id = jdbc.queryForObject(
                "INSERT INTO quiz_folders (owner_id, parent_id, name) VALUES (:owner, :parent, :name) RETURNING id",
                new MapSqlParameterSource("owner", ownerId).addValue("parent", request.parentId()).addValue("name", name), Long.class);
        return new FolderDto(id, name, request.parentId());
    }

    /** Its name and the folder it lies in; what it holds comes along. */
    @Transactional
    public void change(Long ownerId, Long id, FolderRequest request) {
        List<FolderDto> all = lockedFolders(ownerId);
        find(all, id);
        for (Long above = request.parentId(); above != null; above = find(all, above).parentId()) {
            if (above.equals(id)) {
                throw FolderException.insideItself();
            }
        }
        jdbc.update("UPDATE quiz_folders SET name = :name, parent_id = :parent WHERE id = :id",
                new MapSqlParameterSource("name", freeName(all, request, id)).addValue("parent", request.parentId()).addValue("id", id));
    }

    /** Only the folder goes: its tests and folders move to where it was. */
    @Transactional
    public void remove(Long ownerId, Long id) {
        FolderDto folder = find(lockedFolders(ownerId), id);
        MapSqlParameterSource params = new MapSqlParameterSource("id", id).addValue("parent", folder.parentId());
        jdbc.update("UPDATE quiz_folders SET parent_id = :parent WHERE parent_id = :id", params);
        if (folder.parentId() != null) {
            jdbc.update("UPDATE quiz_folder_tests SET folder_id = :parent WHERE folder_id = :id", params);
        }
        jdbc.update("DELETE FROM quiz_folders WHERE id = :id", params); // on the page itself: the tests' rows go with it
    }

    /** Puts tests in a folder, out of the one each was in. The caller has checked that the tests are theirs. */
    @Transactional
    public void place(Long ownerId, PlaceRequest request) {
        List<FolderDto> all = lockedFolders(ownerId);
        Set<Long> ids = new HashSet<>(request.quizIds());
        MapSqlParameterSource params = new MapSqlParameterSource("owner", ownerId).addValue("folder", request.folderId())
                .addValue("ids", ids);
        if (jdbc.queryForList("SELECT id FROM quizzes WHERE id IN (:ids) FOR KEY SHARE", params, Long.class).size() < ids.size()) {
            throw FolderException.noTest();
        }
        if (request.folderId() == null) {
            jdbc.update("DELETE FROM quiz_folder_tests WHERE owner_id = :owner AND quiz_id IN (:ids)", params);
            return;
        }
        find(all, request.folderId());
        jdbc.update("""
                INSERT INTO quiz_folder_tests (owner_id, quiz_id, folder_id)
                SELECT :owner, id, :folder FROM quizzes WHERE id IN (:ids)
                ON CONFLICT (owner_id, quiz_id) DO UPDATE SET folder_id = EXCLUDED.folder_id""", params);
    }

    /** The teacher's folders, one change at a time: two at once could put each of two folders inside the other. */
    private List<FolderDto> lockedFolders(Long ownerId) {
        jdbc.queryForList("SELECT id FROM users WHERE id = :owner FOR NO KEY UPDATE",
                new MapSqlParameterSource("owner", ownerId), Long.class);
        return of(ownerId).folders();
    }

    private static FolderDto find(List<FolderDto> all, Long id) {
        return all.stream().filter(f -> f.id().equals(id)).findFirst().orElseThrow(FolderException::notFound);
    }

    /** The name as it is kept (one space between words), once per place whatever its capitals. */
    private static String freeName(List<FolderDto> all, FolderRequest request, Long id) {
        String name = request.name().strip().replaceAll("\\s+", " ");
        if (all.stream().anyMatch(f -> !f.id().equals(id) && Objects.equals(f.parentId(), request.parentId())
                && f.name().equalsIgnoreCase(name))) {
            throw FolderException.exists(name);
        }
        return name;
    }
}
