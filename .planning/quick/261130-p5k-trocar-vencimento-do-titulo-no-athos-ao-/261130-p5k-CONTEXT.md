# Quick Task 261130-p5k: Trocar vencimento do titulo no Athos ao emitir boleto pela primeira vez - Context

**Gathered:** 2026-11-30
**Status:** Ready for planning

<domain>
## Task Boundary

Contas a receber, first-time boleto emission (`POST /cobranca/boleto` -> `CobrancaService.criarBoleto`, UI `apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-gerar-boleto.tsx`). When the boleto due date (expireAt) differs from the due date of selected titles, the user may opt in to change the Athos `conta_receber.datavencimento` of those titles to the boleto date, reproducing exactly what Athos "Alterar Venc." does.

NOT applicable to the "boleto atualizado" flow (cobranca-boleto-atualizado.*, juros/multa) — that flow must never change Athos due dates.

</domain>

<decisions>
## Implementation Decisions

### What counts as "first emission" (1b)
- A title qualifies when it has no boleto with status pendente/pago (same rule criarBoleto already enforces). A title whose previous boleto was cancelled also qualifies.
- Only the criarBoleto flow offers it; boleto atualizado never does.

### UI (2a)
- Checkbox in the generate-boleto confirm modal: "Trocar também o vencimento do(s) título(s) no Athos para esta data".
- Unchecked by default. Shown only when expireAt differs from the datavencimento of at least one selected title (re-evaluate when the user edits the date).
- Change only happens if the user checks it (opt-in flag in the request body, e.g. `trocarVencimentoAthos: boolean`, default false).

### Failure handling (3a)
- Order: create boleto at EFI and save locally first (unchanged), then change due dates in Athos.
- If the Athos change fails, the boleto stays issued; the response reports the failure and the success screen shows a warning "vencimento no Athos nao foi alterado" with a "Tentar de novo" button that retries only the due-date change for that boleto's titles (new endpoint, e.g. POST /cobranca/boleto/:id/trocar-vencimento-athos, uses the boleto's expireAt and its titles; must be idempotent — titles already at the date are skipped).

### Which titles change (4a)
- Change every selected title whose datavencimento != boleto expireAt. Titles already at that date are skipped (no update, no log).
- Titles with statusconta REC are never changed; reported back as a warning.
- Same as Athos: statusconta = 'AVC', datavencimento = new date, observacao = coalesce(observacao,'') || '|Alterou Venc. dd/mm/aaaa' (OLD date), insert into log (idfuncionariousuario, mensagem 'Alterou Venc. conta: <id> de: dd/mm/aaaa - Para: dd/mm/aaaa', data current_date, hora). Value, juros, multa untouched. Does NOT touch boleto / conta_receber_boleto / valor tables.
- Single transaction for all titles of the request; read old date with SELECT ... FOR UPDATE before updating; guard `statusconta <> 'REC'` in the UPDATE where clause.

### Claude's Discretion
- Where the Athos write lives: reuse the write pool/connection and the idFuncionario constant already used by AthosContaReceberBaixaService (baixa/estorno), including its test host safety guard (assertHostPermitido) and PG error mapping (42501 -> permission message mentioning conta_receber and log).
- Response shape fields (e.g. `vencimentoAthos: { status: 'alterado'|'nao_solicitado'|'falhou'|'nada_a_alterar', alterados: number[], ignoradosRecebidos: number[], mensagem? }`).
- Whether to record locally (Prisma) that the change was done — optional.

</decisions>

<specifics>
## Specific Ideas

- Captured Athos SQL (pktmon 2026-11-30), per title:
  `update conta_receber set statusconta='AVC', datavencimento='2026-12-10'::date, observacao = observacao || '|Alterou Venc. 28/11/2026' where idcontareceber = 1451;`
  `insert into log (idfuncionariousuario, mensagem, data, hora) values (3, 'Alterou Venc. conta: 1451 de: 28/11/2026 - Para: 10/12/2026', '2026-11-30'::date, '2026-11-30 17:56:00'::timestamp);`
- Use coalesce(observacao,'') (Athos loses history when NULL).
- Athos production DB: tests must never hit the real host; use mocks / existing test patterns.
- Backend messages in Portuguese; UI in Brazilian Portuguese.

</specifics>

<canonical_refs>
## Canonical References

- User-provided capture notes "Athos — Troca de Vencimento de Titulos do Contas a Receber (SQL capturado)" (summarized above).
- Existing Athos write reference: apps/backend/src/modules/integrations/athos/athos-conta-receber-baixa.service.ts

</canonical_refs>
