---
phase: 261130-gzw-associar-item-avulso-da-proposta-a-produ
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/backend/src/modules/propostas/propostas.service.ts
  - apps/backend/src/modules/propostas/dto/propostas.dto.ts
  - apps/backend/src/modules/propostas/propostas.controller.ts
  - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
  - apps/backend/src/modules/propostas/propostas.vincular-produto.test.ts
  - apps/frontend/src/lib/propostas-rotas.ts
  - apps/frontend/scripts/checar-propostas-rotas.mjs
  - apps/frontend/src/app/propostas/_shared/tipos.ts
  - apps/frontend/src/app/propostas/_componentes/busca-produto.tsx
  - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
  - apps/frontend/src/app/propostas/[id]/page.tsx
autonomous: true
requirements: [QUICK-261130-GZW]

estimate:
  tokens: 70000
  raw_tokens: 70000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "PATCH /api/propostas/:id/itens/:itemId/produto with { idproduto: N } on a RASCUNHO or ENVIADA proposal that has NOT been launched in Athos (idorcamentoAthos null) and has no launch in progress (lancandoAthosEm null) writes ONLY idproduto, nomeAthos (Athos description) and permiteFracionar on that item and answers with the full proposal detail; nome, descricaoCurta, unidade, quantidade, precoBase, ajuste, precoUnitario, totalLinha, custoUnitario and the proposal total are untouched (decisions 1b, 2a)."
    - "On an ENVIADA proposal the columns that define the emitted document (status, numeroProposta, enviadaEm, totalValor, pdfSnapshot, pdfObjectName, pdfGeradoEm, pdfAssinado) are unchanged after a link, swap or undo; capturarSnapshot and gerarOficial are never called; the stored PDF is still the one served by obterPdf (decision 1b)."
    - "{ idproduto: null } undoes the link (item back to avulso: idproduto null, nomeAthos null, permiteFracionar true) and a second N swaps the product, under the same conditions as linking and for any item that currently has a link (decision 4a, planner choice recorded below)."
    - "Refused with nothing written: FECHADA, CANCELADA, LANCANDO -> 409 TRANSICAO_INVALIDA; already launched -> 409 JA_LANCADA_NO_ATHOS; launch in progress -> 409 LANCAMENTO_EM_ANDAMENTO; product missing or inactive in Athos -> 422 PRODUTO_INEXISTENTE; product without fractions and a non-integer item quantity -> 422 QUANTIDADE_FRACIONADA (decision 3a); item not in this proposal -> 404. A product with no Athos sale price CAN be linked (the price stays the proposal's)."
    - "The write happens in a transaction that first takes SELECT ... FOR UPDATE on the Proposta row with status IN (RASCUNHO, ENVIADA) AND idorcamentoAthos IS NULL AND lancandoAthosEm IS NULL, and lancarNoAthos re-reads the items AFTER its reservation, so the Athos launch always uses the product links that were committed (no race between linking and launching)."
    - "Once every avulso item of an ENVIADA proposal that has an Athos client is linked, the detail's lancarNoAthos.motivos no longer lists the avulso lines and lancarNoAthos.disponivel is true; undoing a link brings the motivo back."
    - "The proposal detail exposes podeAssociarProduto (decided by the server, like lancarNoAthos); the Next proxy forwards ONLY PATCH on [uuid, itens, uuid, produto], with the internal key only (no admin)."
    - "In the item table, avulso rows show an Associar ao Athos button (also when the proposal is ENVIADA and the rest of the table is read-only); it opens the same Athos product search used to add items, without a quantity field; after linking the row shows the Athos code and Trocar produto / Desfazer associacao while podeAssociarProduto is true; errors show on the row."
  artifacts:
    - path: "apps/backend/src/modules/propostas/propostas.service.ts"
      provides: "PropostasService.associarProdutoAoItem, calcularPodeAssociarProduto, podeAssociarProduto in the detail, gravarSemLancamento lock, post-reservation re-read in lancarNoAthos"
      contains: "associarProdutoAoItem"
    - path: "apps/backend/src/modules/propostas/dto/propostas.dto.ts"
      provides: "AssociarProdutoItemDto ({ idproduto: int 1..INT4_MAX | null }, field mandatory)"
      contains: "AssociarProdutoItemDto"
    - path: "apps/backend/src/modules/propostas/propostas.controller.ts"
      provides: "PATCH :id/itens/:itemId/produto route"
      contains: "itens/:itemId/produto"
    - path: "apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts"
      provides: "in-memory emulation of the new FOR UPDATE lock query"
      contains: "lancandoAthosEm"
    - path: "apps/backend/src/modules/propostas/propostas.vincular-produto.test.ts"
      provides: "service, race, PDF-invariant and HTTP tests of the feature"
      contains: "associarProdutoAoItem"
    - path: "apps/frontend/src/lib/propostas-rotas.ts"
      provides: "allowlist entry for PATCH [uuid, itens, uuid, produto]"
      contains: "produto"
    - path: "apps/frontend/scripts/checar-propostas-rotas.mjs"
      provides: "executable proof of the new route and of the refused look-alikes"
    - path: "apps/frontend/src/app/propostas/_shared/tipos.ts"
      provides: "podeAssociarProduto on the frontend PropostaDetalhe"
      contains: "podeAssociarProduto"
    - path: "apps/frontend/src/app/propostas/_componentes/busca-produto.tsx"
      provides: "associar mode of the product search (no quantity, products without price selectable)"
      contains: "associar"
    - path: "apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx"
      provides: "Associar ao Athos / Trocar produto / Desfazer associacao controls per row, active even when the table is read-only"
      contains: "Associar ao Athos"
    - path: "apps/frontend/src/app/propostas/[id]/page.tsx"
      provides: "associarProduto handler (PATCH /itens/:itemId/produto) wired to the table"
      contains: "/produto"
  key_links:
    - from: "apps/frontend/src/app/propostas/[id]/page.tsx"
      to: "apps/frontend/src/lib/propostas-rotas.ts"
      via: "fetch PATCH /api/propostas/<uuid>/itens/<uuid>/produto must pass rotaPropostaPermitida (4 segments, PATCH)"
      pattern: "produto"
    - from: "apps/backend/src/modules/propostas/propostas.controller.ts"
      to: "apps/backend/src/modules/propostas/propostas.service.ts"
      via: "PropostasService.associarProdutoAoItem(id, itemId, dto)"
      pattern: "associarProdutoAoItem"
    - from: "apps/backend/src/modules/propostas/propostas.service.ts"
      to: "apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts"
      via: "tx.$queryRaw FOR UPDATE with lancandoAthosEm in the SQL text (the fake dispatches on it)"
      pattern: "FOR UPDATE"
    - from: "apps/backend/src/modules/propostas/propostas.service.ts"
      to: "apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx"
      via: "detail.podeAssociarProduto drives the visibility of the row controls (the browser does not decide the rule)"
      pattern: "podeAssociarProduto"
---

<objective>
Let the user link a proposal item added "por fora" (avulso, idproduto null) to an Athos product after the fact, swap the link to another product, or undo it, in RASCUNHO and in ENVIADA proposals that were not launched in Athos yet, WITHOUT changing the emitted PDF, so a proposal built with avulso items can then be launched in Athos ("Lancar no Athos" stops listing the avulso lines as a blocker).

Purpose: today any avulso item blocks the optional Athos launch (motivosRequisitosLancamento) and items are editable only in RASCUNHO, so a proposal already sent to the customer with a "por fora" item can never be launched. The link only writes the product reference; price, quantity, name, totals and the PDF stay as they are in the proposal.

Output: backend method + route + DTO + server-decided permission flag + race hardening + tests (service, race, PDF invariant, HTTP); Next proxy allowlist entry (+ executable checker); an "associar" mode of the product search; per-row controls in the item table that work in ENVIADA too.

Decisions honored (CONTEXT 261130-gzw-CONTEXT.md, locked): 1b allowed in RASCUNHO and ENVIADA, never FECHADA/CANCELADA/LANCANDO, and in ENVIADA it writes only the Athos link; 2a keep every proposal value on the item, only set idproduto (+ nomeAthos snapshot); product must exist and be active in Athos via athosOrcamento.obterProdutoProposta; 3a non-fractional product + fractional quantity -> QUANTIDADE_FRACIONADA 422; 4a swap/undo until the proposal is launched in Athos or a launch is in progress, locked afterwards; 5 UI button on avulso rows opening the busca-produto search, trocar/desfazer while allowed, working in ENVIADA.

## Planner decisions inside "Claude's Discretion" (do not revisit)

- Endpoint: PATCH /propostas/:id/itens/:itemId/produto, body { idproduto: number | null } (null = undo). The field is mandatory: an empty body is 400, never an implicit undo.
- Error codes: NO new codes. Status not RASCUNHO/ENVIADA -> TRANSICAO_INVALIDA 409; launched -> JA_LANCADA_NO_ATHOS 409; launch in progress -> LANCAMENTO_EM_ANDAMENTO 409; lock lost between read and write -> TRANSICAO_INVALIDA 409; product -> PRODUTO_INEXISTENTE 422; fractions -> QUANTIDADE_FRACIONADA 422; item -> PROPOSTA_NAO_ENCONTRADA 404 (same wording as carregarItemEditavel).
- Concurrency: new private gravarSemLancamento (transaction + SELECT ... FOR UPDATE with the launch conditions, mirrors gravarEmRascunho) AND a re-read of the items inside lancarNoAthos right after its reservation succeeds (closes the window between its first read and the reservation).
- No flag column and no migration: swap/undo is allowed on ANY item that currently has idproduto (simplest; the link only touches idproduto, nomeAthos and permiteFracionar, so no data needed by the PDF is lost). permiteFracionar is updated on link (so later RASCUNHO quantity edits validate against the real product) and reset to true on undo (the avulso default).
- A product without an Athos sale price may be linked (no price field is read or written).
- The server decides whether the controls show: PropostaDetalhe gets podeAssociarProduto (pure function calcularPodeAssociarProduto, same pattern as lancarNoAthos).

## PDF verification result (already established, do not re-derive)

- The PDF template prints the item "Codigo" column from idproduto (apps/backend/src/modules/propostas/propostas-pdf.util.ts builds `codigo` from item.idproduto; apps/backend/templates/proposta-institucional.hbs prints `{{codigo}}`). It never prints nomeAthos or permiteFracionar.
- pdfSnapshot stores only bank, company and template (type PdfSnapshotProposta); the items are NOT in it.
- The emitted document is the stored object referenced by pdfObjectName. Linking never rewrites it (the write touches only PropostaItem) and obterPdf keeps serving it.
- Only the fallback in obterPdf (stored object missing) and the first-ever generation after a failed emission read the live items. In that fallback a linked item's Codigo cell shows the product code instead of blank; nome, quantidade, precos and total are identical. No schema flag is added (it would need a migration plus prisma generate, and a regenerated file is a new signed document anyway); this single visible effect is accepted, reported in the SUMMARY, and pinned by a test so it can never grow silently.

Scope guards: do NOT touch Proposta columns on link (no tx.proposta.update, so atualizadoEm and totals stay); do not add a Prisma migration; do not change adicionarItem, atualizarItem, gerar or the PDF util. Do not stage or commit the unrelated local modifications already in the working tree (apps/frontend/next-env.d.ts, .claude/settings.local.json, .planning/config.json, .planning/state.json, .planning/phases/**, .planning/debug/**, .planning/ui-reviews/**, memory/**): stage only the files listed in each task, and do not push. Each commit message ends with the attribution trailer the session was given.

Language: backend error messages are Portuguese WITHOUT accents (like the existing ones); UI strings are Brazilian Portuguese WITH accents; no emojis.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@CLAUDE.md
@.planning/quick/261130-gzw-associar-item-avulso-da-proposta-a-produ/261130-gzw-CONTEXT.md
@apps/backend/src/modules/propostas/propostas.service.ts
@apps/backend/src/modules/propostas/propostas.controller.ts
@apps/backend/src/modules/propostas/dto/propostas.dto.ts
@apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
@apps/frontend/src/lib/propostas-rotas.ts
@apps/frontend/scripts/checar-propostas-rotas.mjs
@apps/frontend/src/app/propostas/_shared/tipos.ts
@apps/frontend/src/app/propostas/_componentes/busca-produto.tsx
@apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
@apps/frontend/src/app/propostas/[id]/page.tsx

Facts already established (do not re-derive): branch feat/propostas-vincular-avulso is based on origin/main; PropostaItem has idproduto Int?, nomeAthos String?, permiteFracionar Boolean (default true); the Proposta columns are idorcamentoAthos Int? and lancandoAthosEm DateTime? (no @map; table "Proposta"; status is a Postgres enum, the existing raw SQL compares it with string literals); athosOrcamento.obterProdutoProposta(idproduto) returns { idproduto, descricao, descricaoCurta, unidade, permiteFracionar, preco (string or null), custoUnitario, ... } or null when missing/inactive/not sold, and does NOT filter out products without a sale price; the existing helper functions milliDe/centavosDe, the constant STATUS_COM_PDF and the private liberarReservaAthos already exist in propostas.service.ts; the controller already imports Param, ParseUUIDPipe, Patch, Body; the Next catch-all route apps/frontend/src/app/api/propostas/[[...path]]/route.ts already exports PATCH and needs no change; the frontend page's `enviar(metodo, caminho, corpo, padrao)` helper already sets the proposal state from the response; existing behavior: in ENVIADA the whole item table is `desabilitado` (inputs disabled), BuscaProduto blocks products with preco == null ("Sem preco no Athos: nao pode ser adicionado") and requires a quantity.

Baseline: before editing, run `npm --prefix apps/backend run test -- src/modules/propostas` once and record suites/tests passed (about 85 s); also confirm both tsc commands in <verification> exit 0 and `node apps/frontend/scripts/checar-propostas-rotas.mjs` passes. A fresh worktree without node_modules may show 3 pre-existing TS2550 errors in untouched backend files; they are not caused by this plan.

## Reference design (already reviewed; copy and adapt names to the file, do not redesign)

### R1. Service (apps/backend/src/modules/propostas/propostas.service.ts)

Pure permission function, exported, placed right after calcularDisponibilidadeLancamento; the detail interface gets `podeAssociarProduto: boolean` right after `lancarNoAthos` (doc: "decisao do servidor: o navegador so mostra os controles") and montarDetalhe sets `podeAssociarProduto: calcularPodeAssociarProduto(p)`:

```ts
/** Associar produto do Athos a item (quick 261130-gzw): so rascunho ou enviada ainda nao lancada e sem lancamento em curso. */
export function calcularPodeAssociarProduto(p: {
  status: string;
  idorcamentoAthos?: number | null;
  lancandoAthosEm?: Date | string | null;
}): boolean {
  return (
    (p.status === "RASCUNHO" || p.status === "ENVIADA") &&
    (p.idorcamentoAthos === null || p.idorcamentoAthos === undefined) &&
    (p.lancandoAthosEm === null || p.lancandoAthosEm === undefined)
  );
}
```

Lock helper, placed right after gravarEmRascunho (same transaction style; the lock is taken only when the state still allows the link):

```ts
  /**
   * Grava a associacao de produto numa transacao que primeiro trava a linha da proposta so se ela ainda e RASCUNHO ou
   * ENVIADA, sem orcamento no Athos e sem lancamento em curso. Quem perde a corrida para o lancamento (que reserva
   * `lancandoAthosEm`) espera o commit, ve o estado novo e recebe 409: nenhuma associacao entra depois da reserva.
   */
  private async gravarSemLancamento(id: string, operacoes: (tx: Prisma.TransactionClient) => Array<PromiseLike<unknown>>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const travadas = await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "Proposta" WHERE "id" = ${id} AND "status" IN ('RASCUNHO', 'ENVIADA') AND "idorcamentoAthos" IS NULL AND "lancandoAthosEm" IS NULL FOR UPDATE`,
      );
      if (travadas.length !== 1) {
        throw new PropostaError("TRANSICAO_INVALIDA", "A proposta mudou durante a operacao. Atualize a pagina e tente novamente.", 409);
      }
      for (const operacao of operacoes(tx)) await operacao;
    });
  }
```

Public method, placed after removerItem in the "Itens" section. State errors are checked on the first read (before the Athos lookup) in this order: status, idorcamentoAthos, lancandoAthosEm; the Athos lookup happens OUTSIDE the transaction; the write only sets the three fields:

```ts
  async associarProdutoAoItem(id: string, itemId: string, dto: AssociarProdutoItemDto): Promise<PropostaDetalhe> {
    const proposta = await this.carregar(id);
    const item = proposta.itens.find((i) => i.id === itemId);
    if (!item) throw new PropostaError("PROPOSTA_NAO_ENCONTRADA", "Item nao encontrado nesta proposta.", 404);
    // status fora de RASCUNHO/ENVIADA -> TRANSICAO_INVALIDA 409 "So propostas em rascunho ou enviadas permitem associar produto do Athos aos itens."
    // idorcamentoAthos preenchido    -> JA_LANCADA_NO_ATHOS 409 "Esta proposta ja foi lancada no Athos (orcamento N): o produto dos itens nao pode mais ser alterado."
    // lancandoAthosEm preenchido     -> LANCAMENTO_EM_ANDAMENTO 409 "Esta proposta esta sendo lancada no Athos neste momento: aguarde antes de alterar o produto dos itens."

    let dados: { idproduto: number | null; nomeAthos: string | null; permiteFracionar: boolean };
    if (dto.idproduto === null) {
      dados = { idproduto: null, nomeAthos: null, permiteFracionar: true };
    } else {
      const produto = await this.athosOrcamento.obterProdutoProposta(dto.idproduto);
      if (!produto) throw new PropostaError("PRODUTO_INEXISTENTE", "Produto nao encontrado ou inativo no Athos.", 422);
      if (!produto.permiteFracionar && milliDe(item.quantidade) % 1000n !== 0n) {
        throw new PropostaError(
          "QUANTIDADE_FRACIONADA",
          "Este produto so permite quantidade inteira e o item tem quantidade fracionada. Escolha outro produto.",
          422,
        );
      }
      dados = { idproduto: produto.idproduto, nomeAthos: produto.descricao, permiteFracionar: produto.permiteFracionar };
    }

    await this.gravarSemLancamento(id, (tx) => [tx.propostaItem.update({ where: { id: item.id }, data: dados })]);
    return this.obter(id);
  }
```

lancarNoAthos hardening: keep steps (a) to (e) as they are (the (d) total check keeps using the first read: linking never changes prices or quantities). Immediately AFTER the reservation succeeds (end of step e) and BEFORE step (f), re-read the proposal with `this.carregar(id)`; if that read throws, call `this.liberarReservaAthos(id)` and rethrow; recompute `motivosRequisitosLancamento` on the fresh read; if any motivo remains, call `this.liberarReservaAthos(id)` and throw `PropostaError("LANCAR_INDISPONIVEL", motivos.join(" "), 422)` (same code and joined-phrases format as the early check); otherwise build `entrada.itens` in step (f) from the FRESH items sorted by sequencia (not from the first read). Update the method's doc comment with one sentence saying why (association writes lock the row and refuse once `lancandoAthosEm` is set; the re-read picks up a link committed between the first read and the reservation).

### R2. DTO (apps/backend/src/modules/propostas/dto/propostas.dto.ts)

Add `ValidateIf` to the class-validator import list and place the class after UpdateItemPropostaDto:

```ts
/**
 * Associar (ou desfazer) o produto do Athos de um item (quick 261130-gzw). O campo e obrigatorio: `null` desfaz a
 * associacao (o item volta a ser avulso); ausente e 400. Nenhum campo de preco, quantidade ou nome e aceito.
 */
export class AssociarProdutoItemDto {
  @ValidateIf((o: AssociarProdutoItemDto) => o.idproduto !== null)
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  idproduto!: number | null;
}
```

### R3. Controller (apps/backend/src/modules/propostas/propostas.controller.ts)

Import AssociarProdutoItemDto and add, right after the existing `@Patch(":id/itens/:itemId")` method. Open with the internal key only, like the other item routes (no @AdminOnly):

```ts
  @Patch(":id/itens/:itemId/produto")
  @ApiOperation({
    summary:
      "Associar o item a um produto do Athos (ou desfazer com idproduto null) em rascunho ou enviada ainda nao lancada; nao altera preco, quantidade nem o PDF emitido",
  })
  async associarProdutoAoItem(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("itemId", new ParseUUIDPipe()) itemId: string,
    @Body() dto: AssociarProdutoItemDto,
  ): Promise<PropostaDetalhe> {
    return this.propostasService.associarProdutoAoItem(id, itemId, dto);
  }
```

### R4. In-memory Prisma (apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts)

In `$queryRaw`, add a branch BEFORE the existing `if (texto.includes("FOR UPDATE"))` branch (the existing branch only knows the RASCUNHO lock and must keep working for gravarEmRascunho and gerar):

```ts
      if (texto.includes("FOR UPDATE") && texto.includes('"lancandoAthosEm"')) {
        // Trava da associacao de produto: RASCUNHO ou ENVIADA, sem orcamento no Athos e sem lancamento em curso.
        return propostas
          .filter(
            (p) =>
              p.id === sql.values[0] &&
              (p.status === "RASCUNHO" || p.status === "ENVIADA") &&
              (p.idorcamentoAthos ?? null) === null &&
              (p.lancandoAthosEm ?? null) === null,
          )
          .map((p) => ({ id: p.id }));
      }
```

Also extend the `$queryRaw` doc comment in the file with one sentence about this branch.

### R5. Proxy (apps/frontend/src/lib/propostas-rotas.ts)

Add an `n === 4` block after the `n === 3` block and before the final `return false`; add a "Quick 261130-gzw" line to the header comment:

```ts
  if (n === 4) {
    const [a, b, c, d] = segmentos;
    // Associar produto do Athos a um item (quick 261130-gzw): so PATCH em [uuid, "itens", uuid, "produto"].
    return ehUuid(a) && b === "itens" && ehUuid(c) && d === "produto" && m === "PATCH";
  }
```
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Backend - associarProdutoAoItem (rules, lock, route, podeAssociarProduto, launch re-read) with tests</name>
  <files>apps/backend/src/modules/propostas/propostas.service.ts, apps/backend/src/modules/propostas/dto/propostas.dto.ts, apps/backend/src/modules/propostas/propostas.controller.ts, apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts, apps/backend/src/modules/propostas/propostas.vincular-produto.test.ts</files>
  <read_first>
    - apps/backend/src/modules/propostas/propostas.service.ts (gravarEmRascunho, carregarItemEditavel, adicionarItem, removerItem, lancarNoAthos steps a-h, liberarReservaAthos, calcularDisponibilidadeLancamento, montarDetalhe, itemParaDetalhe)
    - apps/backend/src/modules/propostas/propostas.lancar-athos.test.ts (criarContexto, semearItem, propostaEnviada, esperarErro, the spyOn(updateMany) pattern around the concurrency tests)
    - apps/backend/src/modules/propostas/propostas.excluir.http.test.ts (HTTP harness to copy: Test.createTestingModule, ValidationPipe flags, InternalAuthGuard, fetch helper)
    - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts ($queryRaw branches, $transaction with a function)
    - apps/backend/src/modules/propostas/propostas-pdf.util.ts (montarContextoProposta signature and the item `codigo`)
  </read_first>
  <behavior>
    Service tests (Prisma fake, mocked Athos and PDF; seed ENVIADA proposals directly with prisma.proposta.create / propostaItem.create: status ENVIADA, numeroProposta 1, enviadaEm a fixed Date, totalValor, idclienteAthos 5, pdfObjectName "propostas/P-0001.pdf", a small pdfSnapshot object, pdfAssinado false):
    - Test 1 (RASCUNHO link): avulso item (quantidade 2, ajuste VALOR 5.00 so precoUnitario 5.00 and totalLinha 10.00, custo 1.000, unidade CX, descricaoCurta "x") linked to product 77 -> detail item has idproduto 77, avulso false, nomeAthos equal to the Athos description, permiteFracionar from the product; nome, descricaoCurta, unidade, quantidade, precoBase, ajuste, precoUnitario, totalLinha, custoUnitario and the proposal total are identical to before; the Athos lookup was called once with 77.
    - Test 2 (ENVIADA link, emitted document untouched): snapshot the whole proposta row before and after (toEqual) and the other items; the proposta row is identical (status, numeroProposta, enviadaEm, totalValor, pdfSnapshot, pdfObjectName, pdfGeradoEm, pdfAssinado, atualizadoEm); only the linked item row changed in idproduto, nomeAthos, permiteFracionar (and the fake's own atualizadoEm); capturarSnapshot and gerarOficial not called.
    - Test 3 (launch unblocked): ENVIADA with client 5 and two avulso items; after linking both, calcularDisponibilidadeLancamento on the proposal and detail.lancarNoAthos give disponivel true and no motivos; after undoing one, the motivo cites that line again (motivosRequisitosLancamento phrase "Itens sem cadastro no Athos (linhas N)").
    - Test 4 (swap and undo in ENVIADA): link 77, swap to 88 (nomeAthos and permiteFracionar follow the new product), undo with null (idproduto null, nomeAthos null, permiteFracionar true, detail avulso true) and the Athos lookup is NOT called for the undo.
    - Test 5 (product without Athos price): product with preco null links fine and precoUnitario / precoBase stay as they were.
    - Test 6 (fractions, decision 3a): product permiteFracionar false with quantidade 1.500 -> 422 QUANTIDADE_FRACIONADA and the item is unchanged; the same product with quantidade 2.000 links.
    - Test 7 (refusals write nothing): FECHADA, CANCELADA, LANCANDO -> 409 TRANSICAO_INVALIDA; ENVIADA with idorcamentoAthos 999 -> 409 JA_LANCADA_NO_ATHOS (message cites 999); ENVIADA with lancandoAthosEm set -> 409 LANCAMENTO_EM_ANDAMENTO; lookup returns null -> 422 PRODUTO_INEXISTENTE; unknown item id and an item id of ANOTHER proposal -> 404 PROPOSTA_NAO_ENCONTRADA; unknown proposal -> 404. In every refusal the item row is unchanged. Status errors are raised before the Athos lookup (the lookup mock is not called).
    - Test 8 (race at the lock): the lookup mock's implementation sets lancandoAthosEm = new Date() on the proposta row before resolving the product (a launch reservation landing between the first read and the lock) -> 409 TRANSICAO_INVALIDA and the item is unchanged.
    - Test 9 (PDF invariant, documents the only visible effect): on an ENVIADA proposal, montarContextoProposta({ proposta: await service.obterParaPdf(id), empresa, banco, previa: false }) before and after linking differs ONLY in itens[i].codigo of the linked item (from "" to "77"): assert the codigo change explicitly and assert the rest by comparing the contexts with that field normalized. Also obterPdf: with propostasPdf mocked as { existeOficial: async () => true, baixarOficial: async () => Buffer.from("pdf") } it returns the stored buffer, names "Proposta-P-0001.pdf" and never calls gerarOficial, after a link.
    - Test 10 (podeAssociarProduto and the pure function): true for RASCUNHO and ENVIADA without orcamento and without reserve; false for FECHADA, CANCELADA, LANCANDO, ENVIADA with idorcamentoAthos, ENVIADA with lancandoAthosEm; the same values appear in service.obter(id).podeAssociarProduto.
    Launch hardening tests (same file, using the lancarNoAthos mocks: exigirEscritaPropostaAtiva, criarOrcamentoProposta resolving { idorcamento: 888, senhabalcao: 4321, data: "2026-11-28", hora: "10:20:30", valorTotal: "7.00", recuperado: false }):
    - Test 11: a jest.spyOn(prisma.proposta, "updateMany") wrapper that, on the reservation call (data.lancandoAthosEm is a Date), first changes the seeded item's idproduto in prisma._itens to 77 and then delegates to the original; lancarNoAthos sends idproduto 77 to criarOrcamentoProposta.
    - Test 12: same wrapper but it sets the item's idproduto to null (an undo committed in the window) -> lancarNoAthos rejects 422 LANCAR_INDISPONIVEL, criarOrcamentoProposta is NOT called and the reservation is released (lancandoAthosEm null, no idorcamentoAthos).
    HTTP tests (second describe in the same file; copy the harness of propostas.excluir.http.test.ts, with AthosOrcamentoService provided as { obterProdutoProposta: jest.fn() }):
    - PATCH /api/propostas/<id>/itens/<itemId>/produto with { idproduto: 77 } on an ENVIADA seeded proposal -> 200 and body.itens[0] has idproduto 77, avulso false, body.podeAssociarProduto true.
    - { idproduto: null } -> 200 and the item is avulso again.
    - Body {} -> 400; { idproduto: "7" } -> 400; { idproduto: 0 } -> 400; { idproduto: 1.5 } -> 400; { idproduto: 5, nome: "x" } -> 400 (forbidNonWhitelisted); non-uuid itemId -> 400; missing internal key -> 401; FECHADA proposal -> 409 with codigo TRANSICAO_INVALIDA and a string mensagem.
  </behavior>
  <action>
    Implement per decisions 1b, 2a, 3a, 4a and the planner decisions in <objective>, following the Reference design R1 to R4 in <context>.
    1. propostas.service.ts: add the exported calcularPodeAssociarProduto and the podeAssociarProduto field of PropostaDetalhe and montarDetalhe (R1). Add the private gravarSemLancamento next to gravarEmRascunho and the public associarProdutoAoItem after removerItem (R1); import AssociarProdutoItemDto from "./dto/propostas.dto". Write NO Proposta column inside the transaction (no tx.proposta.update): the link must leave the emitted document and the totals alone (decision 1b). Keep the three state errors in the documented order and before the Athos lookup. Then apply the lancarNoAthos hardening described at the end of R1 (re-read after the reservation, use the fresh items for the Athos entry, release the reservation on any failure there).
    2. dto/propostas.dto.ts: add ValidateIf to the class-validator import and the AssociarProdutoItemDto class (R2).
    3. propostas.controller.ts: import the DTO and add the PATCH :id/itens/:itemId/produto method right after atualizarItem (R3); no @AdminOnly and no extra throttle (same trust level as the other item routes).
    4. __fixtures__/prisma-proposta.fake.ts: add the new FOR UPDATE branch before the existing one and extend the doc comment (R4). Do not change the existing branch.
    5. Create propostas.vincular-produto.test.ts with the tests of <behavior>. Reuse the mocking style of propostas.lancar-athos.test.ts (criarContexto with athosOrcamento { obterProdutoProposta, buscarProdutosProposta, exigirEscritaPropostaAtiva, criarOrcamentoProposta, buscarOrcamentoPorRefProposta }, athos and propostasPdf mocks) and the HTTP harness of propostas.excluir.http.test.ts. Use a small helper that returns an Athos product object with overridable fields (idproduto, descricao, permiteFracionar, preco, unidade, custoUnitario).
    6. If an existing test asserts the exact shape of the detail with toEqual and fails only because of the new podeAssociarProduto key, add the key there; do not weaken any assertion otherwise. The existing lancarNoAthos suites must pass unchanged (the extra read after the reservation must not alter their outcomes).
    Do not use fenced code or the words "future", "placeholder" or "for now" in comments or messages you add.
  </action>
  <verify>
    <automated>npm --prefix apps/backend run test -- src/modules/propostas/propostas.vincular-produto.test.ts src/modules/propostas/propostas.lancar-athos.test.ts src/modules/propostas/propostas.service.test.ts src/modules/propostas/propostas.http.test.ts && npm --prefix apps/backend exec -- tsc --noEmit -p apps/backend/tsconfig.json</automated>
  </verify>
  <done>The new test file passes (service, race, PDF invariant and HTTP groups), the existing lancar-athos, service and http suites still pass, backend tsc is clean (apart from any pre-existing TS2550 noted in the baseline). Linking, swapping and undoing work in RASCUNHO and in not-yet-launched ENVIADA proposals without touching any column of the emitted document; every refusal writes nothing; launching in Athos always uses the links committed before its reservation; the detail exposes podeAssociarProduto.</done>
</task>

<task type="auto">
  <name>Task 2: Frontend contract - proxy allowlist for PATCH itens/:itemId/produto, podeAssociarProduto type, and the product search in associar mode</name>
  <files>apps/frontend/src/lib/propostas-rotas.ts, apps/frontend/scripts/checar-propostas-rotas.mjs, apps/frontend/src/app/propostas/_shared/tipos.ts, apps/frontend/src/app/propostas/_componentes/busca-produto.tsx</files>
  <read_first>
    - apps/frontend/src/lib/propostas-rotas.ts (the n === 3 block, header comment)
    - apps/frontend/scripts/checar-propostas-rotas.mjs (aceitos, recusados, naoExigemAdmin lists, the decidirAcessoProxy cases)
    - apps/frontend/src/app/propostas/_shared/tipos.ts (PropostaDetalhe, ProdutoBusca)
    - apps/frontend/src/app/propostas/_componentes/busca-produto.tsx (whole file: props, escolher, confirmar, the list markup and styles)
  </read_first>
  <action>
    1. propostas-rotas.ts: add the n === 4 block of R5 and a "Quick 261130-gzw" sentence to the header comment (PATCH only, open with the internal key, exigeAdmin stays false because exigeAdmin only flags config and templates/preview).
    2. checar-propostas-rotas.mjs: add to `aceitos` ["PATCH", [U1, "itens", U2, "produto"]]; add refused cases to `recusados`: POST, GET, DELETE and PUT on [U1, "itens", U2, "produto"]; PATCH [U1, "itens", U2, "PRODUTO"] (upper case); PATCH [U1, "itens", "abc", "produto"] (item id not a uuid); PATCH ["abc", "itens", U2, "produto"]; PATCH [U1, "itens", "lote", "produto"]; PATCH [U1, "itens", U2, "outro"]; PATCH [U1, "itens", U2, "produto", "x"] (5 segments); PATCH [U1, "status", U2, "produto"]. Keep the existing "4 segmentos desconhecidos" and "4 segmentos genericos" refusals as they are (they must still pass). Add the new route to `naoExigemAdmin` and one decidirAcessoProxy case with and without session expecting { ok: true, caminho: "/propostas/<U1>/itens/<U2>/produto", exigeAdmin: false }, plus a case where GET on the same path is 404.
    3. tipos.ts: add `podeAssociarProduto: boolean` to PropostaDetalhe right after `lancarNoAthos`, with a doc comment saying the server decides when items can be linked to an Athos product (rascunho or enviada not yet launched in Athos).
    4. busca-produto.tsx: keep the default behavior byte-for-byte for existing callers and add an "associar" mode. Make the props a discriminated union: the default mode keeps `onAdicionar(idproduto, quantidade)`; the new mode is `modo: "associar"` with `onAssociar(idproduto): Promise<string | null>` (returns the error message or null) and an optional `onCancelar`. In associar mode: the label reads "Associar a um produto do Athos"; products WITHOUT an Athos sale price are selectable (decision 2a: the price stays the proposal's) and show an informational line "Sem preço no Athos: o preço do item na proposta não muda." instead of the blocking line, with "—" in the price column; choosing a product shows a confirmation block with the product description, its code (#id), the Athos price or "sem preço no Athos", and ONLY the buttons "Associar" and "Cancelar" (no quantity field); "Associar" calls onAssociar, shows the returned message in the block (role="alert") on error, and clears the search on success; the results list renders in normal flow (position static, no absolute overlay) in this mode so the scrolling table container does not clip it. Everything coming from the API is rendered as React text. Do not change the query, debounce, keyboard navigation or the "Produto não encontrado? Cadastre no Athos desktop..." hint.
  </action>
  <verify>
    <automated>node apps/frontend/scripts/checar-propostas-rotas.mjs && node apps/frontend/scripts/checar-propostas-formatadores.mjs && npm --prefix apps/frontend exec -- tsc --noEmit -p apps/frontend/tsconfig.json</automated>
  </verify>
  <done>The route checker passes with the new accepted route and every look-alike refused; the formatadores checker still passes; frontend tsc is clean; BuscaProduto still compiles for its existing "adicionar" call site and offers an associar mode with no quantity field where products without price can be chosen.</done>
</task>

<task type="auto">
  <name>Task 3: Item table - Associar ao Athos / Trocar produto / Desfazer associacao per row (also in ENVIADA), wired to the detail page</name>
  <files>apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx, apps/frontend/src/app/propostas/[id]/page.tsx</files>
  <read_first>
    - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx (LinhaItem, bloqueado vs desabilitado, the ti-texto cell, the <style> block with the container-query card layout)
    - apps/frontend/src/app/propostas/[id]/page.tsx (enviar, editarItem, removerItem, the TabelaItens usage, desabilitado)
    - apps/frontend/src/app/propostas/_componentes/busca-produto.tsx (the associar mode from Task 2)
  </read_first>
  <action>
    Implement decision 5 (UI) with the server-decided flag from Task 1.
    1. page.tsx: add a useCallback `associarProduto(itemId, idproduto: number | null)` that calls `enviar("PATCH", "/itens/" + encodeURIComponent(itemId) + "/produto", { idproduto }, ...)` with the default messages "Não foi possível associar o produto." (link) and "Não foi possível desfazer a associação." (undo), and pass to TabelaItens `podeAssociarProduto={proposta.podeAssociarProduto === true}` and `onAssociarProduto={associarProduto}`. Do not change `desabilitado` (it keeps meaning "the rest of the table is read-only"): the association controls depend ONLY on podeAssociarProduto, so they work in ENVIADA.
    2. tabela-itens.tsx: add the two props to TabelaItensProps and LinhaItem. In the `ti-texto` cell, below the existing inputs, render (a) for an avulso row with podeAssociarProduto: a "Associar ao Athos" button (btn btn-sm btn-outline-primary) that toggles an inline panel holding BuscaProduto in associar mode plus a "Cancelar" button; (b) for a row that has idproduto and podeAssociarProduto: "Trocar produto" (opens the same panel) and "Desfazer associação" (window.confirm with: Desfazer a associação do item "<nome>" com o produto do Athos? O item volta a ser avulso e não poderá ser lançado no Athos até ser associado de novo.; then onAssociarProduto(item.id, null)). Wire the panel to onAssociarProduto(item.id, idproduto): close the panel when it returns null, otherwise show the message in the row error line (the existing `erro` state and ti-linha-erro row). These buttons are disabled only while `salvando`, NOT by `desabilitado`. Keep the other inputs governed by `bloqueado` as today. Add the line "Produto no Athos: <nomeAthos>" (class ti-ajuda, plain text) when the item has nomeAthos different from nome. In the base-price cell show "—" when the item is avulso OR precoBase is not greater than zero (a late-linked item keeps precoBase 0.000), otherwise the formatted price as today. Add one explanatory line above the table (inside the existing bar area, class ti-ajuda) shown only when `desabilitado && podeAssociarProduto` and at least one item is avulso: "Itens avulsos podem ser associados a um produto do Athos mesmo com a proposta enviada: só o vínculo é gravado; o PDF emitido, os preços e o total não mudam."
    3. Styling inside the existing <style> block: `.ti-assoc-acoes` (flex, wrap, gap 0.4rem, margin-top 0.4rem) and `.ti-assoc-painel` (margin-top 0.5rem); in the narrow-card container queries give `.ti-assoc-acoes .btn` the same 44px touch target as `.ti-acoes .btn`. Do not add new grid areas or new table rows (the panel lives inside the ti-texto cell, so the card layout rules keep working); do not change the existing rules for other cells.
    4. All text is Brazilian Portuguese with accents; texts from the API are rendered as React text, never HTML; no emojis.
  </action>
  <verify>
    <automated>npm --prefix apps/frontend exec -- tsc --noEmit -p apps/frontend/tsconfig.json && node apps/frontend/scripts/checar-propostas-rotas.mjs && node apps/frontend/scripts/checar-propostas-formatadores.mjs</automated>
  </verify>
  <done>Frontend tsc is clean. In the item table an avulso row shows "Associar ao Athos" when the server says podeAssociarProduto (RASCUNHO or not-yet-launched ENVIADA), opens the product search without a quantity field, and on success the row shows the Athos code with "Trocar produto" and "Desfazer associação"; nothing association-related shows when podeAssociarProduto is false (launched, launching, FECHADA, CANCELADA); server errors (fractions, product, state) appear on the row; the rest of the table stays read-only in ENVIADA.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| browser -> Next proxy (/api/propostas/[[...path]]) | untrusted method and path cross here; only the explicit allowlist in propostas-rotas.ts is forwarded |
| Next proxy -> backend (internal key) | server-to-server call carrying the internal key; the backend re-validates everything |
| backend -> Athos PostgreSQL (read-only) | obterProdutoProposta reads product data; nothing is written to the Athos by this plan |
| backend service -> local PostgreSQL (Prisma) | the link changes three columns of one PropostaItem row |

## STRIDE Threat Register

Threat IDs are unique within this quick task (continue from T-261130-gzw-06 if more are added). `T-261130-gzw-SC` is the reserved package-supply-chain row.

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-261130-gzw-01 | Tampering / Elevation of privilege | associarProdutoAoItem on launched, closed, cancelled or launching proposals | high | mitigate | The BACKEND refuses everything except RASCUNHO/ENVIADA with idorcamentoAthos null and lancandoAthosEm null (409 codes); hiding the buttons is cosmetic. Tests cover FECHADA, CANCELADA, LANCANDO, launched and reserved. |
| T-261130-gzw-02 | Tampering (race) | link versus lancarNoAthos (a wrong product could reach the production ERP) | high | mitigate | The write takes SELECT ... FOR UPDATE with the same conditions (gravarSemLancamento); lancarNoAthos re-reads the items after its reservation and rebuilds the Athos entry from them (or releases the reservation with 422). Race tests 8, 11 and 12. |
| T-261130-gzw-03 | Tampering | request body (price, quantity, name, extra fields, wrong types) | medium | mitigate | AssociarProdutoItemDto accepts only idproduto (int 1..INT4_MAX or null; ValidationPipe whitelist + forbidNonWhitelisted); the service writes only idproduto, nomeAthos and permiteFracionar; the Athos product is validated server-side (exists, active, sold) via the read-only lookup; fractions rule enforced server-side. |
| T-261130-gzw-04 | Tampering / Repudiation | emitted PDF and numbering changed by a late link | medium | mitigate | No Proposta column is written; no snapshot or PDF function is called; tests 2 and 9 pin that the stored PDF, pdfSnapshot, numero, enviadaEm and totals are unchanged and that the only difference in a regenerated context is the Codigo cell of the linked item (accepted, reported in the SUMMARY). |
| T-261130-gzw-05 | Spoofing / Denial of service | PATCH route and Next proxy allowlist | medium | mitigate | InternalAuthGuard stays global (401 test); ParseUUIDPipe on both ids (400 test); the proxy allowlist accepts only PATCH on [uuid, itens, uuid, produto] and the checker proves look-alikes (other methods, case, non-uuid item, 5 segments, other suffix) stay 404. The route is open with the internal key only, the same trust level as PATCH itens/:itemId and the Athos launch route (user-accepted, T-56-26). |
| T-261130-gzw-06 | Information disclosure | error messages | low | accept | Fixed Portuguese messages with no internals; the Athos description shown comes from the same read-only lookup already used when adding items. |
| T-261130-gzw-SC | Tampering | npm/pip/cargo installs | low | accept | This plan installs no packages and adds no dependency, so the package-legitimacy gate has nothing to check. |
</threat_model>

<verification>
Run from the repository root, after the three tasks:

1. `npm --prefix apps/backend run test -- src/modules/propostas` (record the baseline count first; afterwards the same suites plus the new propostas.vincular-produto suite must pass with zero failures, about 85 s plus the new file).
2. `node apps/frontend/scripts/checar-propostas-rotas.mjs` ends with "Checagem das rotas de propostas concluida." and no failed case; `node apps/frontend/scripts/checar-propostas-formatadores.mjs` still passes.
3. `npm --prefix apps/backend exec -- tsc --noEmit -p apps/backend/tsconfig.json` and `npm --prefix apps/frontend exec -- tsc --noEmit -p apps/frontend/tsconfig.json` both exit 0 (backend: apart from any pre-existing TS2550 recorded in the baseline).
4. `git status --short` shows only the eleven files of `files_modified` as new commit content (one commit per task, staged by explicit path); the unrelated pre-existing local modifications are untouched and nothing was pushed.
5. Optional manual smoke (not blocking, needs the running app): open an ENVIADA proposal that has an avulso item and an Athos client, link the item to a product, confirm the "Lançar no Athos" blockers disappear, download the PDF and confirm it is the same file as before.
</verification>

<success_criteria>
- A proposal with avulso items, even already ENVIADA and sent to the customer, can have each avulso item linked to an Athos product and then be launched in Athos; the emitted PDF, number, date, prices and total are untouched.
- The link can be swapped or undone until the proposal is launched in Athos; after that, during a launch, and in FECHADA/CANCELADA/LANCANDO it is refused by the backend (not just hidden in the UI).
- A non-fractional product cannot be linked to an item with a fractional quantity (clear Portuguese message); a product without Athos price can.
- Linking and launching cannot race into launching the wrong product (row lock + post-reservation re-read, proven by tests).
- The Next proxy forwards only PATCH on [uuid, itens, uuid, produto]; the item table shows the controls on avulso rows (also in ENVIADA) and reflects the server's decision.
- The one visible effect on a regenerated PDF (the Codigo cell of a linked item) is documented, pinned by a test, and reported.
</success_criteria>

<output>
Create `.planning/quick/261130-gzw-associar-item-avulso-da-proposta-a-produ/261130-gzw-SUMMARY.md` when done
</output>
