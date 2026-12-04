package ro.mathlms.paper;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface PaperPrintRepository extends JpaRepository<PaperPrint, Long> {

    Optional<PaperPrint> findByToken(String token);
}
