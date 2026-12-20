# syntax=docker/dockerfile:1
# Multi-stage: Maven builds the fat jar, a slim JRE runs it as a non-root user (Phase 6.4).

FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
# Dependencies first: this layer is reused until pom.xml changes. They live in the layer itself, not in a
# --mount=type=cache: the GitHub Actions layer cache (type=gha) does not keep cache mounts, so every CI build
# downloaded everything again and Maven Central answered 429. Only the build stage holds them; the image does not.
COPY pom.xml .
RUN mvn -B -q dependency:go-offline
COPY src ./src
# Tests run in CI (they need Docker for Testcontainers), not inside the image build.
RUN mvn -B -q -DskipTests package && mv target/backend-*.jar /build/app.jar

FROM eclipse-temurin:21-jre-alpine
# OS security fixes published since the base image was built.
# Changes on every release build (build-push.yml), so this layer is never served stale from the build cache.
ARG APK_CACHE_BUST=local
RUN echo "apk cache bust: $APK_CACHE_BUST" && apk upgrade --no-cache
# A fixed uid/gid: the uploads volume and secrets/gcp-vertex.json on the server belong to it. Left to adduser, a newer
# base that adds its own system user (klogd took 100 in 0.16.0) moves "app" and it can no longer write its own files.
RUN addgroup -S -g 102 app && adduser -S -u 101 -G app app \
    && mkdir -p /app/uploads && chown -R app:app /app
WORKDIR /app
COPY --from=build /build/app.jar app.jar
USER app
EXPOSE 8080
# Stay inside the container's memory limit instead of the host's.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"
HEALTHCHECK --interval=15s --timeout=5s --start-period=90s --retries=5 \
    CMD wget -qO- http://localhost:8080/actuator/health | grep -q '"status":"UP"' || exit 1
ENTRYPOINT ["java", "-jar", "app.jar"]
