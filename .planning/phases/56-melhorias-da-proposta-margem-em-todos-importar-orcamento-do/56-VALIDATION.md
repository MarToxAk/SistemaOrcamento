---
phase: "56"
slug: "melhorias-da-proposta-margem-em-todos-importar-orcamento-do"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-28"
---

# Phase 56 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Jest ^30.3.0 + ts-jest (backend); Node >= 22.18 .mjs checks (frontend) |
| **Config file** | apps/backend/jest.config.js; apps/frontend/scripts/*.mjs |
| **Quick run command** | `cd apps/backend && npx jest src/modules/propostas/<file>.test.ts` |
| **Full suite command** | `cd apps/backend && npx jest src/modules/propostas && cd ../frontend && node scripts/checar-propostas-rotas.mjs && node scripts/checar-propostas-formatadores.mjs` |
| **Estimated runtime** | ~35 seconds |

---

## Sampling Rate

- **After every task commit:** Run the quick command for the touched test file
- **After every plan wave:** Run the full suite command
- **Before `/gsd-verify-work`:** Full suite + both builds + migration replay on disposable Postgres + `PROPOSTA_IT_PG=1` numbering test
- **Max feedback latency:** 35 seconds

---

## Per-Task Verification Map (by requirement; task IDs filled by planner)
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| P56-D1 | avulso exige nome; unidade padrao; nomeAthos null | unit (service fake) | `npx jest src/modules/propostas/propostas.service.test.ts -t avulso` | ❌ Wave 0 (casos novos) |
| P56-D2 | busca Athos preenche campos; servidor reconsulta | unit | idem `-t produto` | ✅ parcial (adicionarItem existe) |
| P56-D3 | editar custo: MARGEM recalcula, VALOR mantem | unit (calc + service) | `npx jest propostas-calc.util.test.ts propostas.service.test.ts -t custo` | ❌ Wave 0 |
| P56-D4 | preco avulso por margem ou digitado; Athos sem ajuste = cadastro | unit | `npx jest propostas-calc.util.test.ts` | ✅ parcial |
| P56-D5 | gerar bloqueia preco zero listando linhas | unit | `npx jest propostas.lancamento.test.ts -t preco` (reescrito) | ❌ Wave 0 |
| P56-L1 | parser: `;`, TAB (3 e 4 colunas), numero inicio/fim, vazias, ilegiveis, ambiguidade | unit pura | `npx jest propostas-lista.util.test.ts` | ❌ Wave 0 |
| P56-L2 | lote: 200 ok, 201 = 422 sem gravar; transacao unica | unit + http | `npx jest propostas.service.test.ts propostas.http.test.ts -t lote` | ❌ Wave 0 |
| P56-G1 | gerar nao chama Athos nem exige flag | unit (mocks com `not.toHaveBeenCalled`) | `npx jest propostas.lancamento.test.ts -t gerar` | ❌ reescrever |
| P56-G2 | numero unico, sem queimar em CAS perdido; concorrencia real | integracao Postgres | `PROPOSTA_IT_PG=1 npx jest propostas-numeracao.it.test.ts` | ❌ Wave 0 |
| P56-G3 | cliente digitado aceito; sem nome = 422 | unit | `npx jest propostas.service.test.ts -t cliente` | ❌ Wave 0 |
| P56-G4 | lancar: exige cliente Athos e itens com idproduto; PDF identico antes/depois | unit | `npx jest propostas.lancamento.test.ts -t lancar` | ❌ Wave 0 |
| P56-G5 | busca por P-0001 e por numero Athos; lista mostra nome do override | unit | `npx jest propostas.service.test.ts -t listar` | ❌ Wave 0 |
| P56-M1 | 15,60 a 350% = 70,20 | unit | `npx jest propostas-calc.util.test.ts -t margem` | ✅ (verificar se ja cobre) |
| P56-M2 | PERCENTUAL recusado na entrada (400); legado mantem preco | http + unit | `npx jest propostas.http.test.ts -t percentual` | ❌ Wave 0 |
| P56-M3 | aplicar margem pula sem custo e informa | unit | `npx jest propostas.service.test.ts -t margem` | ❌ Wave 0 |
| P56-M4 | rota aplicar-margem; aplicar-percentual 404 | http + mjs | `npx jest propostas.http.test.ts`; `node scripts/checar-propostas-rotas.mjs` | ❌ atualizar |
| P56-M5 | tela sem PERCENTUAL | mjs (formatadores) + manual | `node scripts/checar-propostas-formatadores.mjs` | ❌ atualizar |
| P56-A1 | rotas abertas com chave interna; config/templates exigem admin | http | `npx jest propostas.http.test.ts -t acesso` | ❌ atualizar (hoje 401 sem admin em todas) |
| P56-A2 | proxy: aberto sem sessao; config sem sessao = 401; sem PasswordGate | mjs + manual | `node scripts/checar-propostas-rotas.mjs` | ❌ atualizar |
| P56-A3 | sugestao Chatwoot nunca anexa sozinha | manual (sem runner de componente) + mjs se a logica virar funcao pura | checkpoint manual | ❌ |
| P56-A4 | builds e testes | build | `npm --workspace @orcamento/backend run build`; idem frontend | ✅ |


*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements
- [ ] `apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts` nao suporta `$transaction(async tx => ...)`, `$queryRaw` nem `$executeRaw`. Estender o fake OU testar a numeracao so em Postgres real (recomendado: os dois).
- [ ] `propostas-lista.util.ts` + `propostas-lista.util.test.ts` (tabela de casos, incluindo "Tatame 1m x 1m 20cm, 48 un", "Caneta 10", "10 Caneta 2", "1.000 parafusos", TAB com 4 colunas).
- [ ] `propostas-numeracao.it.test.ts`: dois `gerar` em paralelo geram numeros distintos; um CAS perdido nao avanca a sequence (ler `last_value`/`is_called`). Guardado por variavel de ambiente, apontando para Postgres descartavel (nunca `orcamento-postgres` nem `athos-teste`).
- [ ] Scripts de migracao: aplicar `prisma migrate deploy` em banco vazio, depois rodar o SQL da nova migracao duas vezes.
- [ ] Atualizar `checar-propostas-rotas.mjs` (linhas 163-199 afirmam 401 sem sessao para todas as rotas listadas) e `checar-propostas-formatadores.mjs` (linha 95-103 sobre `tiposDeAjuste`).
- [ ] Reescrever `propostas.lancamento.test.ts` (16 casos) e parte de `propostas.ciclo.test.ts` (`obterPdf` exige idorcamento) para o novo gerar.
- [ ] Checagem de `montarContextoProposta` com item avulso (`codigo` vazio) e previa com item de preco zero.


---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Chatwoot suggests client, operator confirms, never auto-attaches | P56-A3 | No component test runner; needs Chatwoot iframe | Open /propostas inside a Chatwoot conversation; confirm the suggestion appears and nothing is attached until the click |
| Paste the real Secretaria de Educacao list and generate PDF P-0001 | P56-L1, P56-G1 | Visual PDF check | Paste the 12-item toy list, fill costs, apply margin, generate; check number, totals and that Athos was not touched |
| Pages open without password; Configuracoes still asks | P56-A2 | Browser session | Open /propostas in a private window |

---

## Procedimento de validacao de migracao (sem tocar em producao)
```bash
# Banco descartavel. Nao usar orcamento-postgres (5435) nem athos-teste (5440).
docker run -d --rm --name p56-pg -e POSTGRES_PASSWORD=test -p 127.0.0.1:55656:5432 postgres:16-alpine
# (aguardar pg_isready)
cd /root/SistemaOrcamento/apps/backend
DATABASE_URL='postgresql://postgres:test@127.0.0.1:55656/postgres' npx prisma migrate deploy
docker exec -i p56-pg psql -U postgres -v ON_ERROR_STOP=1 -f - < prisma/migrations/<nova>/migration.sql
docker exec -i p56-pg psql -U postgres -v ON_ERROR_STOP=1 -f - < prisma/migrations/<nova>/migration.sql   # segunda vez: idempotencia
docker stop p56-pg
```
Observacao: o script `psql` acima foi executado nesta pesquisa contra um banco `scratch` (ver Sources), com os resultados listados em "Migration Plan". O `prisma migrate deploy` completo NAO foi executado nesta pesquisa.


---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 35s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
