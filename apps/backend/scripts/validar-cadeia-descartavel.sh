#!/usr/bin/env bash
# Valida a CADEIA COMPLETA de migrations num Postgres Docker DESCARTAVEL (127.0.0.1 apenas).
# Uso: validar-cadeia-descartavel.sh <sql-de-conferencia> <valor-esperado> [regex-de-deriva]
#
#  1. sobe postgres:16-alpine nomeado validar-cadeia-descartavel-<pid> em 127.0.0.1:55460;
#  2. roda `prisma migrate deploy` (cadeia completa, como o bootstrap faz) com DATABASE_URL definido
#     APENAS no ambiente do comando: o DATABASE_URL do shell nunca e lido nem usado;
#  3. reaplica o migration.sql da migration mais recente (ordem alfabetica) para provar idempotencia;
#  4. executa o SQL de conferencia e compara com o valor esperado;
#  5. se houver regex de deriva, roda `prisma migrate diff` (banco descartavel -> schema.prisma) e falha
#     se a saida casar com a regex (a deriva antiga de outros objetos e ignorada: so a regex conta).
# O container e removido ao sair (trap), com sucesso ou falha.
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "uso: $0 <sql-de-conferencia> <valor-esperado> [regex-de-deriva]" >&2
  exit 2
fi

SQL_CONFERENCIA="$1"
ESPERADO="$2"
REGEX_DERIVA="${3:-}"

RAIZ_BACKEND="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NOME="validar-cadeia-descartavel-$$"
PORTA="55460"
# Senha de teste sem significado: o container e descartado ao final.
SENHA_TESTE="descartavel-sem-valor"

limpar() {
  docker rm -f "$NOME" >/dev/null 2>&1 || true
}
trap limpar EXIT
limpar

docker run -d --name "$NOME" \
  -e POSTGRES_PASSWORD="$SENHA_TESTE" -e POSTGRES_DB=validacao \
  -p "127.0.0.1:${PORTA}:5432" postgres:16-alpine >/dev/null

# pg_isready via TCP evita pegar o servidor temporario da fase de init.
PRONTO=0
for _ in $(seq 1 60); do
  if docker exec "$NOME" pg_isready -h 127.0.0.1 -U postgres -d validacao >/dev/null 2>&1; then
    PRONTO=1
    break
  fi
  sleep 1
done
[ "$PRONTO" = "1" ] || { echo "Postgres descartavel nao ficou pronto" >&2; exit 1; }

PSQL=(docker exec -i "$NOME" psql -h 127.0.0.1 -U postgres -d validacao -v ON_ERROR_STOP=1 -q)

cd "$RAIZ_BACKEND"

echo "Aplicando a cadeia completa de migrations (prisma migrate deploy)"
DATABASE_URL=postgresql://postgres:${SENHA_TESTE}@127.0.0.1:${PORTA}/validacao \
  npx prisma migrate deploy --schema prisma/schema.prisma

ULTIMA="$(find prisma/migrations -mindepth 1 -maxdepth 1 -type d | sort | tail -n 1)"
[ -f "$ULTIMA/migration.sql" ] || { echo "migration.sql nao encontrado em $ULTIMA" >&2; exit 1; }
echo "Reaplicando a migration mais recente (idempotencia): $ULTIMA"
"${PSQL[@]}" < "$ULTIMA/migration.sql"

RESULTADO="$(printf '%s\n' "$SQL_CONFERENCIA" | "${PSQL[@]}" -t -A)"
if [ "$RESULTADO" != "$ESPERADO" ]; then
  echo "FALHA: conferencia devolveu '${RESULTADO}', esperado '${ESPERADO}'" >&2
  exit 1
fi
echo "OK: conferencia devolveu '${RESULTADO}'"

if [ -n "$REGEX_DERIVA" ]; then
  DERIVA="$(DATABASE_URL=postgresql://postgres:${SENHA_TESTE}@127.0.0.1:${PORTA}/validacao \
    npx prisma migrate diff \
      --from-url "postgresql://postgres:${SENHA_TESTE}@127.0.0.1:${PORTA}/validacao" \
      --to-schema-datamodel prisma/schema.prisma --script || true)"
  if printf '%s\n' "$DERIVA" | grep -E -q "$REGEX_DERIVA"; then
    echo "FALHA: deriva entre as migrations e o schema.prisma nos objetos '${REGEX_DERIVA}':" >&2
    printf '%s\n' "$DERIVA" | grep -E "$REGEX_DERIVA" >&2
    exit 1
  fi
  echo "OK: sem deriva nos objetos '${REGEX_DERIVA}'"
fi
