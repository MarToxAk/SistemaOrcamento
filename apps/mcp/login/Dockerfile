# Keycloak ja preparado para PostgreSQL, com o realm "lojas" dentro. Nenhum segredo entra na imagem.
FROM quay.io/keycloak/keycloak:26.8.4 AS preparo
ENV KC_DB=postgres KC_HEALTH_ENABLED=true
# Sem uso aqui: menos superficie
ENV KC_FEATURES_DISABLED=client-admin-api,device-flow,ciba
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.8.4
COPY --from=preparo /opt/keycloak/ /opt/keycloak/
COPY lojas-realm.json /opt/keycloak/data/import/lojas-realm.json
COPY --chmod=755 preparar-painel.sh /opt/keycloak/bin/preparar-painel.sh
ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
CMD ["start", "--optimized", "--import-realm"]
