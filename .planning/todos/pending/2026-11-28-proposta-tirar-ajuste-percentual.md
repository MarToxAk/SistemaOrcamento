---
created: 2026-11-28T00:00:00.000Z
title: Proposta - tirar o Ajuste % e trocar Aplicar % em todos por Aplicar margem em todos
area: ui
severity: minor
files:
  - apps/backend/src/modules/propostas/propostas-calc.util.ts
  - apps/backend/src/modules/propostas/propostas.service.ts
  - apps/backend/src/modules/propostas/dto/propostas.dto.ts
  - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
  - apps/frontend/src/app/propostas/_shared/formatadores.ts
---

## Problem

Decisao do usuario (2026-11-28), depois do ajuste MARGEM (quick 261128-ffd, PR #87): o "Ajuste %" sobre o preco de
venda confunde com a "Margem %" sobre o custo.

## Solution

1. Remover o tipo de ajuste PERCENTUAL por item (tela e DTO); ficam MARGEM (sobre o custo) e VALOR (preco final R$).
   Itens ja salvos com PERCENTUAL continuam com o preco gravado (nao recalcular rascunhos existentes; tratar o tipo
   legado como leitura).
2. "Aplicar % em todos os itens" vira "Aplicar margem em todos os itens": aplica a mesma margem sobre o custo de cada
   item (ceil por item, BigInt); itens sem custo ficam como estao e a resposta/tela avisa quais foram pulados.
3. Testes: calc, service, HTTP e formatadores (.mjs); suite completa verde. Depende do PR #87 (MARGEM) na main.
