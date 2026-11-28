---
created: 2026-11-28T00:00:00.000Z
title: Proposta - recuperar um orcamento do Athos pelo numero
area: api
severity: minor
files:
  - apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts
  - apps/backend/src/modules/propostas/propostas.service.ts
  - apps/frontend/src/app/propostas/page.tsx
---

## Problem

Pedido do usuario (2026-11-28): montar a proposta a partir de um orcamento que ja existe no Athos, digitando o numero
do orcamento (idorcamento), em vez de adicionar os itens um a um.

## Solution

TBD (discutir antes): botao "Nova proposta a partir do orcamento do Athos" -> numero -> leitura SOMENTE LEITURA de
orcamento + orcamento_item (ja existe leitura do orcamento por numero na Fase 44: GET /athos/orcamentos/:id) -> cria
um RASCUNHO com os mesmos produtos e quantidades, preco base = valoritem do orcamento (ou precovendaproduto atual?),
custo = valorcustounitario do produto, e o cliente do orcamento (idcliente) se houver. Decidir: preco do orcamento ou
preco atual do cadastro; o que fazer com desconto do orcamento (proposta nao tem desconto - D-03); se o proximo
lancamento cria OUTRO orcamento no Athos (sim, a proposta e um orcamento novo) e se o original deve ser referenciado.
Nunca escrever no Athos nessa leitura.
