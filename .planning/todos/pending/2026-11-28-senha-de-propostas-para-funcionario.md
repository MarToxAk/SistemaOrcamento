---
created: 2026-11-28T00:00:00.000Z
title: Propostas sem senha, com o mesmo acesso de /orcamento e /status
area: auth
severity: minor
files:
  - apps/frontend/src/app/api/propostas/[[...path]]/route.ts
  - apps/frontend/src/lib/admin-session.ts
  - apps/backend/src/modules/propostas/propostas.controller.ts
---

## Problem

Pedido do usuario em 2026-11-28: hoje /propostas exige a senha de configuracoes (sessao admin no frontend e
x-admin-api-key via @AdminOnly no backend). O usuario quer uma senha propria para entregar ao funcionario que
monta as propostas, e poder abrir pelo Chatwoot (como /orcamento, que usa o postMessage fetch-info so para
preencher dados - aquilo NAO e autenticacao).

## Solution

DECISAO FINAL do usuario (2026-11-28), substitui as opcoes anteriores (senha de funcionario descartada):
- /propostas e /propostas/<id> SEM SENHA, com o mesmo mecanismo de /orcamento e /status: proxy do Next com
  `backendFetch` (src/lib/backend-client.ts, INTERNAL_API_KEY no servidor), sem `requireAdminSession`.
- Inclui "Gerar e lancar no Athos" (o usuario aceita: a geracao e sempre um orcamento no Athos, nao venda).
  Continua valendo a confirmacao com a caixa de ciencia + assinante e PROPOSTA_ESCRITA_ATIVA como liga/desliga.
- Configuracoes continua so com a senha de configuracoes: Dados bancarios (propostas) e Templates de PDF
  (rotas `config` e `templates/preview` seguem com sessao admin no proxy e @AdminOnly no backend).
- Backend: tirar @AdminOnly da classe PropostasController e aplicar so nas rotas `config` (GET/PATCH) e
  `templates/preview`; demais rotas ficam com a chave interna global (InternalAuthGuard), como as de quotes.
- Opcional: abrir dentro do Chatwoot e preencher o cliente pela conversa (postMessage fetch-info, como /orcamento/novo).
- Tirar o PasswordGate das paginas /propostas e /propostas/[id]; menu "Propostas" visivel sem senha.
- Testes: proxy (rotas abertas x admin), HTTP (rotas sem x-admin-api-key aceitas; config/templates ainda 401).
