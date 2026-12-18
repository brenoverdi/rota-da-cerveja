#!/bin/sh
set -eu

# Give Prisma ownership of the application database without granting server administration.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --set=rota_password="$ROTA_DB_PASSWORD" <<'SQL'
CREATE ROLE rota LOGIN PASSWORD :'rota_password';
ALTER DATABASE rota OWNER TO rota;
SQL
