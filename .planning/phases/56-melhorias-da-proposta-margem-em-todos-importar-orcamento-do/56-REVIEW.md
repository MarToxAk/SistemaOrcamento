---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
reviewed: 2026-11-28T00:00:00Z
depth: standard
files_reviewed: 34
files_reviewed_list:
  - apps/backend/prisma/migrations/20261128140000_add_proposta_numero_lote/migration.sql
  - apps/backend/prisma/schema.prisma
  - apps/backend/scripts/validar-numeracao-descartavel.sh
  - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
  - apps/backend/src/modules/propostas/dto/propostas.dto.ts
  - apps/backend/src/modules/propostas/propostas-acesso.interceptor.ts
  - apps/backend/src/modules/propostas/propostas-acesso.util.ts
  - apps/backend/src/modules/propostas/propostas-calc.util.ts
  - apps/backend/src/modules/propostas/propostas-lista.util.ts
  - apps/backend/src/modules/propostas/propostas-numero.util.ts
  - apps/backend/src/modules/propostas/propostas-pdf.service.ts
  - apps/backend/src/modules/propostas/propostas-pdf.util.ts
  - apps/backend/src/modules/propostas/propostas.controller.ts
  - apps/backend/src/modules/propostas/propostas.errors.ts
  - apps/backend/src/modules/propostas/propostas.service.ts
  - apps/frontend/scripts/checar-propostas-chatwoot.mjs
  - apps/frontend/scripts/checar-propostas-formatadores.mjs
  - apps/frontend/scripts/checar-propostas-rotas.mjs
  - apps/frontend/src/app/api/propostas/[[...path]]/route.ts
  - apps/frontend/src/app/propostas/[id]/page.tsx
  - apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx
  - apps/frontend/src/app/propostas/_componentes/cliente-digitado.tsx
  - apps/frontend/src/app/propostas/_componentes/cliente-painel.tsx
  - apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx
  - apps/frontend/src/app/propostas/_componentes/confirmar-lancamento.tsx
  - apps/frontend/src/app/propostas/_componentes/confirmar-lancar-athos.tsx
  - apps/frontend/src/app/propostas/_componentes/item-avulso-form.tsx
  - apps/frontend/src/app/propostas/_componentes/sugestao-cliente-chatwoot.tsx
  - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
  - apps/frontend/src/app/propostas/_shared/chatwoot-contato.ts
  - apps/frontend/src/app/propostas/_shared/formatadores.ts
  - apps/frontend/src/app/propostas/_shared/tipos.ts
  - apps/frontend/src/app/propostas/page.tsx
  - apps/frontend/src/lib/propostas-rotas.ts
findings:
  critical: 1
  warning: 4
  info: 1
  total: 6
status: issues_found
fix_status: all_fixed (CR-01, WR-01..WR-04, IN-01)
---

# Phase 56: Code Review Report

**Reviewed:** 2026-11-28
**Depth:** standard
**Files Reviewed:** 34
**Status:** issues_found

## Summary

I reviewed the Phase 56 diff on the backend (numbering by sequence, `gerar` without Athos, optional `lancarNoAthos`, avulso items, batch, margin-for-all, password-hiding interceptor, paste-list parser) and the frontend (proxy, list/detail pages, paste-list modal, Chatwoot suggestion, client panel, items table). Decisions locked in 56-CONTEXT.md (routes open without a password, cost and margin visible, `lancar-no-athos` without `@AdminOnly`) were NOT treated as findings.

The backend core is solid. `gerar` locks the row with `FOR UPDATE` before `nextval`. Money arithmetic is BigInt throughout. The password interceptor recurses correctly. The proxy allow-list is strict. No Athos access was made (static review only).

The main defect is a contract mismatch between the paste-list parser and the frontend. It makes the "Colar lista" preview lose every quantity. There are also four correctness and robustness gaps around the stale client override, PDF regeneration, cancel during an Athos launch, and edit/generate races.

No necessity findings are emitted. I did not read `necessity-review.md`, so I omit the `necessity:` count.

## Critical Issues

### CR-01: "Colar lista" drops every quantity (server returns a string, the frontend expects a number)

**Fix status:** fixed (f4aa8c1). `linhasDaAnalise` and `LinhaAnalisada.quantidade` accept the server string (and numbers); the check fixture now uses `"10"` / `"2.5"`.

**File:** `apps/frontend/src/app/propostas/_shared/formatadores.ts:467` (also `apps/frontend/src/app/propostas/_shared/tipos.ts:190`, `apps/frontend/scripts/checar-propostas-formatadores.mjs:529-540`)

**Issue:** The backend parser (`propostas-lista.util.ts`, `LinhaAnalisada.quantidade?: string`, for example `"10"` or `"2.5"`) returns the quantity as a canonical decimal string. The backend tests confirm this (`quantidade: "10"`). The frontend `linhasDaAnalise` only converts when `typeof o.quantidade === "number"`, otherwise it writes `""`:

```ts
quantidade: typeof o.quantidade === "number" ? String(o.quantidade).replace(".", ",") : "",
```

With the real server response, every line gets an empty quantity. Then `itemDaLinha` calls `lerQuantidadeLote("")`, which returns `null`. As a result:
- every valid line shows an empty "Quantidade" field and counts as "para corrigir";
- `montarItensLote` returns an empty list;
- the "Adicionar N itens" button stays disabled until the operator retypes the quantity in every row.

That defeats the feature (D-"Colar lista": paste, preview, confirm).

The type `LinhaAnalisada.quantidade?: number` in `tipos.ts` and the `.mjs` fixture (`quantidade: 10`, `2.5` as numbers) encode the wrong contract. The check script passes while production fails.

**Fix:**
```ts
// tipos.ts
quantidade?: string;

// formatadores.ts linhasDaAnalise
quantidade:
  typeof o.quantidade === "string" ? o.quantidade.replace(".", ",")
  : typeof o.quantidade === "number" ? String(o.quantidade).replace(".", ",")
  : "",
```
Update the `analiseServidor` fixture in `checar-propostas-formatadores.mjs` to strings (`"10"`, `"2.5"`), which is the real shape. Ideally add a test that feeds `analisarListaProposta` output into `linhasDaAnalise`.

## Warnings

### WR-01: A client override left over from "typed client" silently wins over a later Athos client

**Fix status:** fixed (b93026b). `ClientePainel.selecionar` sends `clienteOverride: null` with `idclienteAthos`; intentional PDF overrides through the API (D-16) are unchanged.

**File:** `apps/frontend/src/app/propostas/_componentes/cliente-painel.tsx:64-87` (backend: `apps/backend/src/modules/propostas/propostas.service.ts:531-585`, `propostas-pdf.util.ts:292-296`)

**Issue:** `selecionar()` only sends `{ idclienteAthos }`. The server's `montarDadosCabecalho` does not touch `clienteOverride`. In the PDF, the override takes precedence over the Athos snapshot (`escolher`), so the typed name, document and address silently win. The same holds for `nomeClienteProposta` (header, list and `bloqueiosParaGerar`) and for `listar()`.

Flow: the operator types a client (override saved), then switches to "Cliente do Athos" and picks a client. The panel shows only the Athos data, because `mostrarResumoDigitado` requires `semClienteAthos`. The invisible override stays. The "Cliente" card and the PDF show the typed name, while the panel shows the Athos one. There is no UI to clear the override while an Athos client is set, short of removing the client.

**Fix:** When an Athos client is chosen from the panel, clear the override in the same PATCH:
```ts
const mensagem = await salvar({ idclienteAthos: escolhido.idcliente, clienteOverride: null });
```
Alternatively, show the override with a "Remover dados digitados" action when both exist. Make the chosen behavior explicit in the backend as well.

### WR-02: No UI path to download or regenerate the PDF when generation failed at `gerar`

**Fix status:** fixed (4117714). `acoesDisponiveis` takes `opcoes.emitida` (`numeroExibicao != null`); the PDF action is offered for any issued proposal and the server regenerates from `pdfSnapshot`.

**File:** `apps/frontend/src/app/propostas/_shared/formatadores.ts:304` (backend: `propostas.service.ts:1163-1171`, `obterPdf` at 485-509)

**Issue:** If `gerarOficial` fails after the issuance transaction, `gerar` returns the `aviso` "O PDF pode ser baixado novamente mais tarde.". `pdfDisponivel` is `!!pdfObjectName`, so it stays `false`. `acoesDisponiveis` only offers the `"pdf"` action when `pdfDisponivel === true`. The backend `obterPdf` already regenerates from `pdfSnapshot`, but the button never appears. The operator has no way to obtain the issued, numbered document except to duplicate the proposal, which would issue a new number. The numbered document has already been issued and is irreversible.

**Fix:** Offer the PDF action for any issued proposal (`numeroExibicao != null` and status ENVIADA/FECHADA/CANCELADA), and let the server regenerate:
```ts
// e.g. add a prop `emitida` to OpcoesAcoes and use it instead of pdfDisponivel
const pdf = pdfDisponivel === true || opcoes?.emitida === true ? ["pdf"] : [];
```

### WR-03: Cancelling or closing during an in-flight "Lançar no Athos" leaves an unrecorded Athos orçamento that cannot be recovered

**Fix status:** fixed (5fa8c6f). `atualizarStatus` returns 409 `LANCAMENTO_EM_ANDAMENTO` while `lancandoAthosEm` is set, and the conditional update includes `lancandoAthosEm: null`. Tests added. Requires human verification (race/logic).

**File:** `apps/backend/src/modules/propostas/propostas.service.ts:1576-1601` (interaction with 1233-1239, 1321-1363, 1470-1472)

**Issue:** `lancarNoAthos` reserves `lancandoAthosEm` on an ENVIADA proposal and then calls the Athos. `atualizarStatus` does not check the reservation: it moves ENVIADA to FECHADA or CANCELADA with `where: { id, status: proposta.status }`. If that happens between the reservation and the finalization:
- the Athos orçamento is created;
- `finalizarLancamentoNoAthos` filters on `status: "ENVIADA"` and updates 0 rows, so it throws `erroFinalizacaoLocal`;
- `recuperarLancamento` then refuses because the status is no longer ENVIADA or LANCANDO (`TRANSICAO_INVALIDA`).

The real orçamento in the production Athos never gets linked to the proposal. This is a one-way write to production.

**Fix:** In `atualizarStatus`, refuse the transition while a reservation is held, and make the conditional update atomic:
```ts
where: { id, status: proposta.status, lancandoAthosEm: null }
```
Return 409 "Lançamento no Athos em andamento" when the count is 0 and a reservation exists. Alternatively, let `recuperarLancamento` accept a reservation whatever the status.

### WR-04: Item and header edits are not serialized with `gerar` (check-then-act on status)

**Fix status:** fixed (f1189e4). Item writes run in an interactive transaction that first locks the row `WHERE status = 'RASCUNHO' FOR UPDATE` (same lock as `gerar`); the header uses `updateMany` guarded by status; `gerar` re-checks `atualizadoEm` under its lock. Tests added. Requires human verification (concurrency, real Postgres not exercised).

**File:** `apps/backend/src/modules/propostas/propostas.service.ts:455-465, 612-689, 695-738, 745-809, 893-972, 974-988, 996-1033` versus `1129-1157`

**Issue:** Every edit path calls `carregarEditavel` (status = RASCUNHO) and later writes with `propostaItem.create/update/delete` plus `proposta.update({ where: { id } })`, with no status guard in the write. `gerar` locks the row and flips it to ENVIADA, but it validates and computes `totalFinal` from a copy loaded earlier.

A concurrent edit that passed `carregarEditavel` just before the commit of `gerar` can write after it:
- items change on an ENVIADA proposal;
- `totalValor` is overwritten with a value different from the one stored by `gerar`;
- the PDF is regenerated from the DB after commit, so it may not match the stored total and the issued state.

Two tabs or an impatient double click make this plausible. The effect is a numbered PDF delivered to a client that differs from the stored items.

**Fix:** Do the status guard inside the write transaction. For example, take `SELECT ... FOR UPDATE WHERE status='RASCUNHO'` at the start of each edit `$transaction`, or turn the `proposta.update` into `updateMany({ where: { id, status: "RASCUNHO" } })` and abort (409) when the count is 0. Prisma's batch `$transaction([...])` cannot abort conditionally, so use the interactive form.

## Info

### IN-01: Switching the adjustment type keeps the old value in the input, so "Enter" can apply a price as a margin

**Fix status:** fixed (321a010). `mudarTipo` clears the value when the type changes and restores the stored value when returning to the stored type.

**File:** `apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx:203-210`

**Issue:** `mudarTipo` only clears `valorAjuste` when the new type is `NENHUM`. Changing from "Preço final R$" to "Margem %" (or the reverse) keeps text such as `3,85` in the field. The OK button becomes enabled because the type differs, and Enter applies it. A price of 150,00 becomes a 150 % margin, or the opposite. The result is visible in the row but is a money-input footgun.

**Fix:** Clear the field when the type changes:
```ts
setValorAjuste("");
```
Keep the original value only when returning to the stored type.

---

_Reviewed: 2026-11-28_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
