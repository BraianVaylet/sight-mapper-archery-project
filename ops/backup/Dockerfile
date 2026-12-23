# The nightly copy of the database (F0-20): MongoDB's own tools plus rclone, and one script.
# Build context: the repository root. Nothing secret goes in: every credential is a variable.
FROM alpine:3.23
RUN apk add --no-cache mongodb-tools rclone
COPY ops/backup/backup.sh /usr/local/bin/backup
RUN chmod 755 /usr/local/bin/backup
USER nobody
CMD ["backup"]
