---
created: 2026-11-28T00:00:00.000Z
title: Template base com instrucoes para IA, para download na pagina de templates (orcamento e proposta)
area: ui
severity: minor
files:
  - apps/frontend/src/app/configuracoes/templates/templates-manager.tsx
  - apps/backend/templates/proposta-institucional.hbs
  - apps/backend/src/modules/pdf-templates/
---

## Problem

Pedido do usuario em 2026-11-28: quer criar templates novos de PDF com qualquer IA sem perder nenhum dado.
Hoje nao ha um arquivo de referencia que liste todas as variaveis Handlebars disponiveis nem as regras do
validador (sem helpers, sem {{{ }}}, sem URL externa, sem script), entao uma IA pode gerar um template que perde
campos (itens, totais, dados bancarios, assinante, validade, prazo) ou que o upload recusa.

## Solution

TBD. Na pagina Configuracoes > Templates de PDF, nas abas Orcamento e Proposta, um botao "Baixar template base"
que entrega um arquivo .hbs (ou .zip com .hbs + LEIA-ME.md) contendo:
- o template padrao da familia, com comentarios Handlebars ({{!-- --}}) explicando cada bloco;
- um cabecalho de instrucoes para IA: "mantenha todas as variaveis abaixo", lista completa das variaveis do
  contexto (montarContextoProposta / contexto do orcamento) com tipo e exemplo, loops ({{#each itens}}),
  regras do validateUpload (knownHelpersOnly, sem {{{, sem URL externa, sem <script>), tamanho A4 e multipagina;
- os dados de exemplo (PROPOSTA_MOCK / mock do orcamento) para a IA testar.
Gerar o arquivo a partir do codigo (fonte unica), com teste que falha se uma variavel do contexto nao estiver
listada nas instrucoes. Nao incluir dados reais da empresa (repositorio publico).
