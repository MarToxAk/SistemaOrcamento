---
phase: quick-261204-9ut
plan: 01
subsystem: quotes, integrations/athos
tags: [athos, venda, pix, box]
status: complete
commits: 1
plan_head_before: 26e98b19a83d99d9461ac47f52903603485360b6
plan_head_after: bfa10d25
---

# Quick 261204-9ut: venda automatica do PIX no caixa do Box

Job a cada 5 minutos (`QuoteVendaAthosJob`) que lanca no caixa aberto do Athos os orcamentos quitados por PIX.

## Verificacao

- Backend: 3387 testes passando, `tsc` limpo.
- Ensaio com copia do Athos do Box (PostgreSQL 9.6, usuario restrito) e banco do sistema descartavel: caixa fechado
  espera; sem permissao espera; com permissao lanca; dois jobs simultaneos geram uma venda por orcamento; segunda
  execucao nao cria nada; orcamento que ja tinha venda so recebe o numero dela; valor diferente vira falha.

## Pendente em producao

1. Rodar `deploy/sql/box-venda-automatica-grants.sql` no Athos do Box (administrador do banco).
2. Pull and redeploy da stack do Box.
3. Conferir a primeira venda real e o fechamento do caixa.

## Limites conhecidos

- So PIX. Cartao, desconto nos itens e valor diferente do Athos ficam para lancamento manual.
- Venda digitada no PDV sem importar o orcamento nao e detectada e ficaria em dobro.
