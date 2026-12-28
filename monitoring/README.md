# Monitoring (Phase 6.3)

Prometheus scrapes `/actuator/prometheus` (bearer token), evaluates `alert-rules.yml`, Grafana shows
`grafana/dashboards/mathlms.json`, Alertmanager groups the alerts and, in production, emails them.

## Local
```bash
# 1. a token for the scrape (the same value in both places, no trailing newline)
openssl rand -hex 32
#    -> backend/.env : METRICS_TOKEN=<token>        (restart the backend)
#    -> monitoring/secrets/metrics-token : <token>  (gitignored)
docker compose -f monitoring/docker-compose.monitoring.yml up -d
```
- Prometheus <http://localhost:9090> → **Status → Targets**: `math-lms` must be **UP**
- Grafana <http://localhost:3000> (admin / admin) → dashboard *Math LMS — Service Overview*
- Alertmanager <http://localhost:9093>

## What is measured
Standard (no code): HTTP rate/latency/errors, JVM, Hikari pool, CPU. Custom: `security_failed_logins_total`,
`rate_limit_blocked_total{rule}`, `outbox_events{status="pending|dead"}`.

## Alerts
BackendDown · HighErrorRate · HighLatencyP95 · DatabaseConnectionPoolHigh · JVMHeapUsageHigh ·
FailedLoginBruteForce · RateLimitSpike · OutboxDeadLetters · OutboxBacklog · TimedAttemptsNotAutoSubmitted · PageBrokeInBrowser · BrowserErrors

The last two count errors in people's browsers (`client_errors_total`). What broke, on which page and for which role is in the
backend's log: `docker logs mathlms-prod-backend-1 2>&1 | grep "Browser error"`. No names, emails or codes from links.

Production only (they need `node-exporter`): DiskSpaceLow · BackupTooOld · BackupNeverRan · NodeExporterDown.
`deploy/backup.sh` writes the time of each good backup in `textfile/backup.prom`.

**By email (production):** set `ALERT_EMAIL_TO` in `.env.prod`. `alertmanager-start.sh` writes the config from it and the app's
`SMTP_*` settings; empty = the alerts are only visible on <http://localhost:9093>. Everything runs on the same server, so a dead
server sends nothing: watch the public address from outside too.

**Tests of the rules** (from the repo root; in Git Bash with `MSYS_NO_PATHCONV=1`):
```bash
docker run --rm -v "$PWD/monitoring:/m:ro" --entrypoint promtool prom/prometheus:v3.1.0 test rules /m/alert-rules.test.yml
```

`/actuator/prometheus` is sensitive: it needs the token, and the production nginx never proxies `/actuator`.
