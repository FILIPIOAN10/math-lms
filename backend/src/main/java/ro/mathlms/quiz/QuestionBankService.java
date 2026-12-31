package ro.mathlms.quiz;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.teaching.TeacherScope;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 4.2 "Banca de întrebări": every question of the teacher's tests (an ADMIN: of every test), searchable by its text and
 * filtered by EN chapter, kind, difficulty, success rate and "never answered yet". The difficulty is worked out from the
 * answers (above 75% EASY, 40-75% MEDIUM, below 40% HARD, under 10 answers NEW) unless the teacher set one.
 */
@Service
public class QuestionBankService {

    /** Fewer graded answers than this and the rate says little: the question counts as NEW. */
    public static final int MIN_ANSWERS = 10;
    public static final int PAGE_SIZE = 20;

    public enum Difficulty { NEW, EASY, MEDIUM, HARD }

    public record Filter(String q, Long enChapterId, QuizItemType type, Difficulty difficulty, Integer maxSuccess,
                         boolean unused, int page) {
    }

    public record BankItem(Long itemId, Long quizId, String quizTitle, boolean template, String statement,
                           QuizItemType type, int points, String enChapterCode, String enChapterTitle,
                           Integer successPercent, long answers, Difficulty difficulty, boolean difficultyOverridden,
                           Instant lastAnsweredAt) {
    }

    public record BankPage(List<BankItem> items, long total, int page, int pageSize) {
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final TeacherScope scope;
    private final QuizItemRepository items;

    public QuestionBankService(NamedParameterJdbcTemplate jdbc, TeacherScope scope, QuizItemRepository items) {
        this.jdbc = jdbc;
        this.scope = scope;
        this.items = items;
    }

    /** The bank in SQL: one row per live question with its answers counted; the filters apply to the computed values. */
    private static final String BANK = """
            with stats as (
                select r.item_id,
                       count(*) filter (where r.awarded_points is not null) as answers,
                       sum(r.awarded_points) filter (where r.awarded_points is not null) as earned,
                       max(a.submitted_at) as last_at
                  from item_responses r
                  join quiz_attempts a on a.id = r.attempt_id
                 group by r.item_id
            ), bank as (
                select i.id as item_id, q.id as quiz_id, q.title as quiz_title, q.is_template, i.statement, i.type,
                       i.points, c.code as en_code, c.title as en_title, i.difficulty_override, i.search, i.position,
                       coalesce(s.answers, 0) as answers, s.last_at,
                       case when coalesce(s.answers, 0) > 0 and i.points > 0
                            then round(100.0 * s.earned / (s.answers * i.points)) end as success,
                       i.en_chapter_id
                  from quiz_items i
                  join quizzes q on q.id = i.quiz_id
                  left join en_chapters c on c.id = i.en_chapter_id
                  left join stats s on s.item_id = i.id
                 where i.deleted_at is null
                   and i.repeats_item_id is null -- asked again in a later homework: the older question is in the bank
                   and not q.exit_ticket -- copies of questions already in the bank
                   and (:everyone or q.teacher_id = :teacher)
            ), judged as (
                select b.*,
                       coalesce(b.difficulty_override,
                                case when b.answers < :minAnswers then 'NEW'
                                     when b.success > 75 then 'EASY'
                                     when b.success >= 40 then 'MEDIUM'
                                     else 'HARD' end) as difficulty
                  from bank b
            )
            select *, count(*) over () as total
              from judged
             where (:q = '' or search @@ plainto_tsquery('simple', :q) or statement ilike '%' || :q || '%')
               and (:enChapter::bigint is null or en_chapter_id = :enChapter)
               and (:type = '' or type = :type)
               and (:difficulty = '' or difficulty = :difficulty)
               and (:maxSuccess::int is null or (success is not null and success <= :maxSuccess))
               and (not :unused or answers = 0)
             order by quiz_id desc, position
             limit :limit offset :offset
            """;

    @Transactional(readOnly = true)
    public BankPage search(Filter filter) {
        Long teacher = scope.currentUserId();
        boolean everyone = !scope.restricted();
        if (!everyone && teacher == null) {
            return new BankPage(List.of(), 0, 0, PAGE_SIZE);
        }
        int page = Math.max(0, filter.page());
        String q = filter.q() == null ? "" : filter.q().strip();
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("everyone", everyone)
                .addValue("teacher", teacher == null ? -1L : teacher)
                .addValue("minAnswers", MIN_ANSWERS)
                .addValue("q", q.length() > 200 ? q.substring(0, 200) : q)
                .addValue("enChapter", filter.enChapterId(), java.sql.Types.BIGINT)
                .addValue("type", filter.type() == null ? "" : filter.type().name())
                .addValue("difficulty", filter.difficulty() == null ? "" : filter.difficulty().name())
                .addValue("maxSuccess", filter.maxSuccess(), java.sql.Types.INTEGER)
                .addValue("unused", filter.unused())
                .addValue("limit", PAGE_SIZE)
                .addValue("offset", page * PAGE_SIZE);
        long[] total = {0};
        List<BankItem> rows = new ArrayList<>(jdbc.query(BANK, params, (rs, n) -> {
            total[0] = rs.getLong("total");
            Number success = (Number) rs.getObject("success");
            java.sql.Timestamp last = rs.getTimestamp("last_at");
            return new BankItem(rs.getLong("item_id"), rs.getLong("quiz_id"), rs.getString("quiz_title"),
                    rs.getBoolean("is_template"), rs.getString("statement"),
                    QuizItemType.valueOf(rs.getString("type")), rs.getInt("points"), rs.getString("en_code"),
                    rs.getString("en_title"), success == null ? null : success.intValue(), rs.getLong("answers"),
                    Difficulty.valueOf(rs.getString("difficulty")), rs.getString("difficulty_override") != null,
                    last == null ? null : last.toInstant());
        }));
        return new BankPage(rows, total[0], page, PAGE_SIZE);
    }

    /** The teacher's say on a question's difficulty; null = back to what the answers say. */
    @Transactional
    public void overrideDifficulty(Long itemId, Difficulty difficulty) {
        if (difficulty == Difficulty.NEW) {
            throw new InvalidQuizException("Dificultatea poate fi ușoară, medie sau grea.");
        }
        items.findById(itemId).orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        jdbc.update("update quiz_items set difficulty_override = :d where id = :id", new MapSqlParameterSource()
                .addValue("d", difficulty == null ? null : difficulty.name(), java.sql.Types.VARCHAR)
                .addValue("id", itemId));
    }

    static Difficulty parse(String value) {
        return value == null || value.isBlank() ? null : Difficulty.valueOf(value.strip().toUpperCase(Locale.ROOT));
    }
}
