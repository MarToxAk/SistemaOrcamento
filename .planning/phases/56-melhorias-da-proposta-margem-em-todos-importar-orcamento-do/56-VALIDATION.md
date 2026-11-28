---
phase: "56"
slug: "melhorias-da-proposta-margem-em-todos-importar-orcamento-do"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-28"
---

# Phase 56 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: 56-RESEARCH.md § Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Jest 30 + ts-jest (backend); Node assert `.mjs` scripts (frontend) |
| **Config file** | `apps/backend/jest.config.js` |
| **Quick run command** | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas --no-coverage && node apps/frontend/scripts/checar-propostas-rotas.mjs && node apps/frontend/scripts/checar-propostas-formatadores.mjs` |
| **Full suite command** | `npm test` + both `.mjs` checks + `npm --workspace @orcamento/backend run build` + `npm --workspace @orcamento/frontend run build` |
| **Estimated runtime** | ~15 seconds (quick), several minutes (full with builds) |

---

## Sampling Rate

- **After every task commit:** the jest file touched by the task (`npx jest --config apps/backend/jest.config.js <file> --no-coverage`) and the relevant `.mjs` script
- **After every plan wave:** `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas apps/backend/src/modules/integrations/athos --no-coverage` + both `.mjs` checks
- **Before `/gsd-verify-work`:** Full suite must be green, migration script green, clone IT green with `ATHOS_IT_CLONE=1`
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Req | Behavior | Test Type | Automated Command | File Exists | Status |
|-----|----------|-----------|-------------------|-------------|--------|
| P56-M1 | MARGEM math (ceil, 0% = custo, 15,60 a 350% = 70,20, limites) | unit | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas/propostas-calc.util.test.ts --no-coverage` | ✅ add cases | ⬜ pending |
| P56-M2 | PERCENTUAL rejeitado no DTO/service | unit + HTTP | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas/propostas.http.test.ts apps/backend/src/modules/propostas/propostas.service.test.ts --no-coverage` | ✅ rewrite | ⬜ pending |
| P56-M3 | aplicarMargemEmTodos pula itens sem custo e avisa | unit | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas/propostas.service.test.ts -t margem --no-coverage` | ✅ rewrite | ⬜ pending |
| P56-M4 | POST :id/aplicar-margem; rota antiga 404 | HTTP | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas/propostas.http.test.ts --no-coverage` | ✅ update | ⬜ pending |
| P56-M5 | Seletor sem PERCENTUAL; rotulo legado mantido | frontend script | `node apps/frontend/scripts/checar-propostas-formatadores.mjs` | ✅ update | ⬜ pending |
| P56-M6 | Proxy: aplicar-margem permitido, aplicar-percentual 404 | frontend script | `node apps/frontend/scripts/checar-propostas-rotas.mjs` | ✅ update | ⬜ pending |
| P56-I1..I3 | Importar: produtos/qtd/cliente, preco atual, desconto ignorado, origem gravada, avisos, 404, >200 itens 422 | unit + HTTP | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas --no-coverage -t importar` | ❌ W0 | ⬜ pending |
| P56-I4 | Importacao so le o Athos (spy: criarOrcamento* nunca chamado) | unit | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas/propostas.service.test.ts -t importar --no-coverage` | ❌ W0 | ⬜ pending |
| P56-I5 | SQL novo de leitura funciona no clone | clone IT (gated) | `ATHOS_IT_CLONE=1 npx jest --config apps/backend/jest.config.js importacao.clone --no-coverage` | ❌ W0 | ⬜ pending |
| P56-I6 | Migration aditiva e idempotente | migration | `bash apps/backend/scripts/validar-migration-descartavel.sh <nova-migration> Proposta 31 apps/backend/prisma/migrations/20261128130000_add_proposta_comercial` | ❌ W0 | ⬜ pending |
| P56-I7 | idorcamentoOrigem fora do contexto do PDF | unit | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas/propostas-pdf.test.ts --no-coverage` | ✅ add | ⬜ pending |
| P56-A1 | Rotas abertas so com chave interna; config/templates exigem admin | HTTP | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas/propostas.http.test.ts --no-coverage` | ✅ rewrite | ⬜ pending |
| P56-A2 | Proxy: rotas abertas sem sessao; config sem sessao 401 | frontend script | `node apps/frontend/scripts/checar-propostas-rotas.mjs` | ✅ rewrite | ⬜ pending |
| P56-A3 | Chatwoot: parse do payload; nunca anexar cliente ambiguo | frontend script | `node apps/frontend/scripts/checar-propostas-chatwoot.mjs` | ❌ W0 | ⬜ pending |
| P56-A4 | Builds compilam | build | `npm --workspace @orcamento/backend run build && npm --workspace @orcamento/frontend run build` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Casos de importacao em `apps/backend/src/modules/propostas/propostas.service.test.ts` (fake AthosOrcamentoService)
- [ ] IT de clone para a leitura com LEFT JOIN (gated por ATHOS_IT_CLONE=1, host 127.0.0.1:5440)
- [ ] Migration `<ts>_add_proposta_idorcamento_origem/migration.sql`
- [ ] `apps/frontend/scripts/checar-propostas-chatwoot.mjs` (se os helpers forem extraidos)
- [ ] Reescrever checagens HTTP e de rotas do modelo antigo (401)
- [ ] Asserção em `propostas-pdf.test.ts` de que a origem nao vai para o PDF

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| /propostas abre sem senha no navegador | P56-A1 | Depende do deploy | Abrir /propostas em aba anonima: lista aparece sem PasswordGate; Configuracoes ainda pede senha |
| Prefill do cliente dentro do Chatwoot | P56-A3 | Iframe do Chatwoot e cadastro do dashboard app sao externos | Registrar /propostas como dashboard app no Chatwoot, abrir numa conversa, conferir cliente sugerido |
| SQL novo no Athos 9.0.5 de producao | P56-I5 | Clone e PG14; producao e somente leitura | Importar um orcamento real pela tela (so SELECT) e conferir itens |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
