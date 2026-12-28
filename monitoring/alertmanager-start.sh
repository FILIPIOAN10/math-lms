#!/bin/sh
# Starts Alertmanager in production (docker-compose.prod.yml). Its config file cannot read environment variables, so it
# is written here from the app's own mail settings: alerts go to ALERT_EMAIL_TO through the same SMTP_* account. Without
# them alerts are only visible at http://localhost:9093 (SSH tunnel), as with alertmanager.yml.
set -eu
umask 077

DATA=/alertmanager
CONFIG="$DATA/config.yml"

# A value as a YAML string: in single quotes, with the quotes inside it doubled.
yaml() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/''/g")"; }

if [ -n "${ALERT_EMAIL_TO:-}" ] && [ -n "${SMTP_USER:-}" ] && [ -n "${SMTP_PASS:-}" ]; then
  printf '%s' "$SMTP_PASS" > "$DATA/smtp-password"
  cat > "$CONFIG" <<EOF
global:
  smtp_smarthost: $(yaml "${SMTP_HOST:-smtp.gmail.com}:${SMTP_PORT:-587}")
  smtp_from: $(yaml "Math LMS <${MAIL_FROM:-$SMTP_USER}>")
  smtp_auth_username: $(yaml "$SMTP_USER")
  smtp_auth_password_file: $DATA/smtp-password
route:
  receiver: email
  group_by: ['alertname']
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 12h
receivers:
  - name: email
    email_configs:
      - to: $(yaml "$ALERT_EMAIL_TO")
        send_resolved: true
        headers:
          Subject: '[Math LMS] {{ if eq .Status "firing" }}ALERT{{ else }}OK again{{ end }}: {{ .CommonLabels.alertname }}'
EOF
  echo "alerts go by email"
else
  cp /etc/alertmanager/alertmanager.yml "$CONFIG"
  echo "WARNING: ALERT_EMAIL_TO, SMTP_USER or SMTP_PASS is empty: alerts are delivered to nobody" >&2
fi

exec /bin/alertmanager --config.file="$CONFIG" --storage.path="$DATA" --web.external-url=http://localhost:9093
