#!/bin/bash
# Uma vez, depois da primeira subida: faz o painel do administrador entrar por http://localhost:8086 (tunel SSH).
# Sem isto ele tenta o endereco publico, onde o realm master e bloqueado de proposito.
set -euo pipefail
umask 077
conf=$(mktemp)
trap 'rm -f "$conf"' EXIT
k=/opt/keycloak/bin/kcadm.sh
KC_CLI_PASSWORD="$KC_BOOTSTRAP_ADMIN_PASSWORD" $k config credentials --config "$conf" \
  --server http://localhost:8080 --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"
$k update realms/master --config "$conf" -s "attributes.frontendUrl=$KC_HOSTNAME_ADMIN"
echo "Painel pronto em $KC_HOSTNAME_ADMIN/admin/master/console/"
