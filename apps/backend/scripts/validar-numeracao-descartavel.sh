#!/usr/bin/env bash
# Valida a numeracao P-NNNN da proposta (Fase 56) contra um Postgres 16 Docker DESCARTAVEL (127.0.0.1 apenas).
# Uso: validar-numeracao-descartavel.sh
#
# 1. Sobe postgres:16-alpine (container p56-pg, porta 55656) e o remove ao final (trap).
# 2. Aplica as migrations de proposta: 20261128130000_add_proposta_comercial e 20261128140000_add_proposta_numero_lote.
# 3. Roda o IT propostas-numeracao.it.test.ts com PROPOSTA_IT_PG=1 (concorrencia, sequence, unique).
#    Falha se o Jest mostrar zero testes passados ou qualquer teste skipped (guarda fechada).
# 4. Informativo e NAO bloqueante: `prisma migrate diff` das migrations contra o schema. Um erro ao repetir uma
#    migration antiga que nao e desta fase vira so um aviso; drift citando numeroProposta, lancandoAthosEm ou
#    Proposta_numeroProposta_seq falha o script.
#
# Nunca le DATABASE_URL do ambiente e nunca conecta em outro host (nem Athos, nem orcamento-postgres 5435,
# nem athos-teste 5440).
set -euo pipefail

DIR_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIR_BACKEND="$(cd "$DIR_SCRIPT/.." && pwd)"
DIR_MIGRATIONS="$DIR_BACKEND/prisma/migrations"

NOME="p56-pg"
PORTA="55656"
# Senha de teste sem significado: o container e descartado ao final.
SENHA_TESTE="descartavel-sem-valor"
URL_DESCARTAVEL="postgresql://postgres:${SENHA_TESTE}@127.0.0.1:${PORTA}/validacao"
URL_SHADOW="postgresql://postgres:${SENHA_TESTE}@127.0.0.1:${PORTA}/shadow"

for M in 20261128130000_add_proposta_comercial 20261128140000_add_proposta_numero_lote; do
  [ -f "$DIR_MIGRATIONS/$M/migration.sql" ] || { echo "migration.sql nao encontrado: $M" >&2; exit 2; }
done

LOG_JEST="$(mktemp)"
LOG_DIFF="$(mktemp)"
limpar() {
  docker rm -f "$NOME" >/dev/null 2>&1 || true
  rm -f "$LOG_JEST" "$LOG_DIFF"
}
trap limpar EXIT
docker rm -f "$NOME" >/dev/null 2>&1 || true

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
[ "$PRONTO" = "1" ] || { echo "FALHA: Postgres descartavel nao ficou pronto" >&2; exit 1; }

PSQL=(docker exec -i "$NOME" psql -h 127.0.0.1 -U postgres -d validacao -v ON_ERROR_STOP=1 -q)

for M in 20261128130000_add_proposta_comercial 20261128140000_add_proposta_numero_lote; do
  echo "Aplicando migration $M"
  "${PSQL[@]}" < "$DIR_MIGRATIONS/$M/migration.sql"
done

echo "Rodando o IT de numeracao (Jest)"
set +e
(
  cd "$DIR_BACKEND"
  PROPOSTA_IT_PG=1 PROPOSTA_IT_PG_URL="$URL_DESCARTAVEL" \
    npm run test -- src/modules/propostas/propostas-numeracao.it.test.ts --no-coverage
) 2>&1 | tee "$LOG_JEST"
STATUS_JEST=${PIPESTATUS[0]}
set -e
if [ "$STATUS_JEST" -ne 0 ]; then
  echo "FALHA: o IT de numeracao saiu com codigo $STATUS_JEST" >&2
  exit 1
fi
RESUMO="$(grep -E '^Tests:' "$LOG_JEST" || true)"
if [ -z "$RESUMO" ] || echo "$RESUMO" | grep -qi 'skipped' || ! echo "$RESUMO" | grep -Eq '[1-9][0-9]* passed'; then
  echo "FALHA: resumo do Jest sem testes passados ou com skipped: ${RESUMO:-<ausente>}" >&2
  exit 1
fi
echo "IT ok: $RESUMO"

echo "Informativo (nao bloqueante): prisma migrate diff"
"${PSQL[@]}" -c 'CREATE DATABASE shadow' >/dev/null
set +e
(
  cd "$DIR_BACKEND"
  DATABASE_URL="$URL_DESCARTAVEL" npx --no-install prisma migrate diff \
    --from-migrations prisma/migrations \
    --to-schema-datamodel prisma/schema.prisma \
    --shadow-database-url "$URL_SHADOW" --script
) >"$LOG_DIFF" 2>&1
STATUS_DIFF=$?
set -e
if [ "$STATUS_DIFF" -ne 0 ]; then
  echo "AVISO: prisma migrate diff nao concluiu (provavel migration antiga que nao repete em shadow; nao e desta fase):"
  tail -n 5 "$LOG_DIFF"
fi
if grep -Eq 'numeroProposta|lancandoAthosEm|Proposta_numeroProposta_seq' "$LOG_DIFF"; then
  echo "FALHA: drift de schema envolvendo a Fase 56:" >&2
  grep -En 'numeroProposta|lancandoAthosEm|Proposta_numeroProposta_seq' "$LOG_DIFF" >&2
  exit 1
fi
echo "OK: numeracao validada em Postgres descartavel"
