---
status: complete
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
source: [58-VERIFICATION.md, 58-20-SUMMARY.md, 58-REVIEW.md]
started: 2026-11-29
updated: 2026-11-29
---

## Current Test

number: 1
name: Bloqueio "so pelo Chatwoot" em /propostas
awaiting: none

## Tests

### 1. Bloqueio "so pelo Chatwoot" em /propostas e /propostas/[id]
expected: Aberta direto no navegador mostra "Esta pagina deve ser acessada atraves do Chatwoot". Dentro do Chatwoot (com conversa aberta) a lista e o detalhe aparecem. /orcamento continua igual e /status continua abrindo direto no navegador.
result: pass (aprovado pelo usuario em 2026-11-29: "pode aprovar tudo")

### 2. Visual das paginas internas
expected: /, /orcamento, /orcamento/novo, /orcamento/[id], /status e Configuracoes > Templates com o menu lateral e o mesmo visual de Propostas/Contas a receber, no computador e dentro do Chatwoot (menu fechado, sem rolagem para o lado). Tudo funciona como antes (listar, abrir, enviar, mudar status, avisos).
result: pass (aprovado pelo usuario em 2026-11-29: "pode aprovar tudo")

### 3. Paginas do cliente
expected: Aprovar orcamento, status do orcamento e pesquisa de satisfacao com logo, cor da empresa e sem o menu interno; botao legivel; linha de WhatsApp nos erros.
result: pass (aprovado pelo usuario em 2026-11-29: "pode aprovar tudo")

### 4. Enviar proposta pelo Chatwoot (so em conversa interna de teste)
expected: Aplicada a migration 20261129150000. Numa conversa de teste cujo contato tem o mesmo telefone ou e-mail da proposta, o botao "Enviar ao cliente pelo Chatwoot" envia o PDF e aparece "Enviada pelo Chatwoot em ...". Em conversa de outro contato aparece "Esta conversa do Chatwoot nao e do cliente desta proposta." Sem telefone/e-mail na proposta aparece o pedido para preencher. Nunca testar com cliente real.
result: pass (aprovado pelo usuario em 2026-11-29: "pode aprovar tudo")

### 5. Importar CSV
expected: Em "Colar lista": "Baixar modelo CSV" baixa o modelo; "Copiar instrucao para IA" copia o texto (ou mostra o texto para copiar manualmente dentro do Chatwoot); "Importar CSV" mostra a previa com os itens e o numero da linha original nos erros; coluna custo ignorada com aviso.
result: pass (aprovado pelo usuario em 2026-11-29: "pode aprovar tudo")

### 6. Fonte e fundo geral
expected: As paginas usam a fonte padrao nova (Inter/Segoe UI) e o fundo creme; nada ficou desalinhado.
result: pass (aprovado pelo usuario em 2026-11-29: "pode aprovar tudo")

## Summary

total: 6
passed: 6
issues: 0
pending: 0
skipped: 0

## Gaps

- Known/accepted: NEXT_PUBLIC_CHATWOOT_ORIGIN is build-time and the production image bakes no NEXT_PUBLIC_*, so the origin check uses ancestorOrigins/referrer; no frame-ancestors CSP (W1).
- Known/accepted (D-25): send route behind internal key only; 404/409 reveal conversation existence; per-proposal 3/min, global 60/min in-memory limiter (W2, W3).
- Pre-existing: GET /api/propostas needs only the internal key; the Chatwoot gate is client-side (W4).

## Owner decisions (2026-11-29)

User approved everything ("pode aprovar tudo"): UAT items accepted and residual risks W1-W4 accepted as documented.
