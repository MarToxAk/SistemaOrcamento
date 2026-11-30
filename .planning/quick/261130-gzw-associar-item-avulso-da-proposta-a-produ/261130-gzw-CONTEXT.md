# Quick Task 261130-gzw: Associar item avulso da proposta a produto do Athos - Context

**Gathered:** 2026-11-30
**Status:** Ready for planning

<domain>
## Task Boundary

In a proposal (Proposta), items added "por fora" (avulso: `PropostaItem.idproduto` null, no Athos registration) must be linkable later to an Athos product (idproduto). Today avulso items block "Lancar no Athos" (`motivosRequisitosLancamento` requires every item to have idproduto), and items are only editable while the proposal is RASCUNHO.

</domain>

<decisions>
## Implementation Decisions

### When linking is allowed (1b)
- Allowed in RASCUNHO **and** ENVIADA.
- In ENVIADA it only writes the Athos product link; it must not change anything of the emitted PDF (numero, PDF file, pdfSnapshot, enviadaEm, totals, prices). Purpose: let a proposal built with avulso items be launched in Athos afterwards.
- Not allowed in FECHADA, CANCELADA, LANCANDO.

### What changes on the item (2a)
- Keep everything on the item as it is in the proposal (nome, descricaoCurta, unidade, quantidade, precoBase, ajuste, precoUnitario, totalLinha, custoUnitario). Only set `idproduto` (and `nomeAthos` = Athos description snapshot, for reference, if it does not affect the PDF).
- Product must exist and be active in Athos (reuse `athosOrcamento.obterProdutoProposta`); a product without sale price may still be linked (price comes from the proposal) — planner decides, but do not reject just for missing Athos price unless needed.

### Fractional quantity (3a)
- If the Athos product does not allow fractions (`permiteFracionar` false) and the item quantity is not an integer, reject the link with a clear Portuguese message (e.g. QUANTIDADE_FRACIONADA 422).

### Change / undo (4a)
- The link can be swapped to another product or undone (back to avulso: idproduto null, nomeAthos null) while the proposal has NOT been launched in Athos (idorcamentoAthos null) and no Athos launch is in progress (lancandoAthosEm null).
- After launch in Athos: locked.
- Undo/swap only applies to items that were linked from avulso; planner decides whether native Athos items (added with idproduto) may also be unlinked — default: only items linked this way, or any item, whichever is simpler and safe; must not let an item lose data needed for the PDF.

### UI (5)
- In the proposal detail item table, avulso rows get an "Associar ao Athos" button that opens the same product search used to add items (busca-produto component); after linking, the row shows the Athos code, with options to trocar / desfazer while allowed.
- Must work in ENVIADA state too (where the table is otherwise read-only).

### Claude's Discretion
- Endpoint shape (e.g. PATCH /propostas/:id/itens/:itemId/produto with { idproduto: number | null }), error codes, concurrency guard (conditional update on status/idorcamentoAthos/lancandoAthosEm like existing patterns), and Next proxy allowlist update (apps/frontend/src/lib/propostas-rotas.ts + scripts/checar-propostas-rotas.mjs).
- Whether to store a flag distinguishing "linked later" from native Athos items.

</decisions>

<specifics>
## Specific Ideas

- After linking all avulso items, the "Lancar no Athos" motivos must disappear (detail returns `lancarNoAthos.motivos` from `motivosRequisitosLancamento`).
- Verify the official PDF regeneration path (obterPdf / pdfSnapshot / template) does not change because of idproduto/nomeAthos changes on an ENVIADA proposal.
- Backend messages in Portuguese without accents, like the existing PropostaError messages. UI strings in Brazilian Portuguese.

</specifics>

<canonical_refs>
## Canonical References

No external specs — requirements fully captured in decisions above.

</canonical_refs>
