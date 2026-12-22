# Debugging și note

## E. Debugging — unde te uiți când pică ceva

```bash
# DB
docker exec -it mathlms-postgres psql -U mathlms -d mathlms
#   \dt                                       — tabele
#   SELECT id,email,role,status,parent_id FROM users;
#   SELECT * FROM school_classes; SELECT * FROM books; SELECT * FROM chapters;
#   SELECT id,chapter_id,left(statement,40),difficulty,version FROM exercises;
#   SELECT * FROM enrollments;
#   SELECT id,quiz_id,student_id,status,score FROM quiz_attempts;
#   SELECT attempt_id,item_id,selected_option_id,image_key,awarded_points,correct FROM item_responses;

# Backend logs: consola unde rulează spring-boot:run (Spring Security e pe DEBUG)
```

- **Browser DevTools → Network**: apelurile `/api/...` (status + body al răspunsului)
- **Browser DevTools → Console**: erori JS / din `AuthContext`

## Note

- CSRF e activ (cookie double-submit): SPA-ul trimite automat `X-XSRF-TOKEN` din `api.ts`; excepții:
  `register`, `login`, `2fa/verify`, `forgot-password`, `reset-password` și `refresh` din `/api/auth`, plus
  `/api/public/**`, `/oauth2/**`, `/login/**`. Un GET autentificat NU trebuie să atingă
  cookie-ul `XSRF-TOKEN` (vezi `CsrfTokenLifecycleTest`).
- Pozele elevilor stau în `backend/uploads/quiz-photos/` (ignorat de git).
- `open-in-view=false` — accesul lazy la relații (ex. `user.parent`) trebuie făcut în tranzacție
  sau via `join fetch` (vezi `UserRepository.findByStatusAndRoleFetchParent`).
- Cookie: `MATHLMS_TOKEN` (HttpOnly, SameSite=Lax, 60 min).
