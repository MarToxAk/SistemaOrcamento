# Phase 56: Proposta dinamica sem Athos - Pattern Map

**Mapped:** 2026-11-28
**Files analyzed:** 27 (new + modified)
**Analogs found:** 25 / 27 (2 files have no close analog: `propostas-numero.util.ts` is a role-match only, and the Chatwoot suggestion has no tracked analog for the operator confirmation step)

## Decisions Locked by CONTEXT.md ([Pos-pesquisa] resolves the research open questions)

The planner must follow these. They override the RESEARCH.md recommendations where they differ:

- **Custo and margem are VISIBLE without password.** The research recommendation B (omit `custoUnitario`, `margemPercentual`, `abaixoDoCusto` without admin) is NOT adopted. Only `senhaBalcao` is kept out of responses without admin.
- **Lancar no Athos is open without password** (guarded by `PROPOSTA_ESCRITA_ATIVA`, acknowledgement box, all items and client from Athos, once only). `@AdminOnly()` is NOT added to `lancar-no-athos`.
- **Numbering:** `P-0001` from a Postgres sequence, consumed only inside the status-changing `UPDATE ... WHERE status='RASCUNHO'`. Old proposals keep the Athos number, not renumbered.
- **Search:** pure digits match both `numeroProposta` and `idorcamentoAthos`; `P-` prefix matches only `numeroProposta`.
- **Emission date/time:** reuse `enviadaEm`, formatted in America/Sao_Paulo.
- **Athos reservation:** new column `lancandoAthosEm` with its own reversal. Never reuse `LANCANDO` and never revert to RASCUNHO. Never clear `pdfSnapshot`.
- **Lancar available only from ENVIADA.**
- **Avulso item code in PDF:** blank.
- **Margin 0:** price = cost (not "clear adjustment"). Items without cost are skipped and reported, never cleared.
- **Colar lista, 4-column planilha** (ITEM | MATERIAL | UNIDADE | QUANTIDADE): an integer first column with no decimals is the item number and is ignored.
- **Quantity with thousands separator** ("1.000"): mark the line for correction, do not guess.
- **New PDF object path:** `propostas/P-0001/Proposta-P-0001.pdf`, distinct from the legacy `propostas/<idorcamento>/...`.
- **Limits:** 200 lines per paste and 200 items per proposal (422, nothing written). `@MaxLength(20000)` on analyze text; `@ArrayMaxSize(200)` on the batch.
- **Assinante** stays mandatory on gerar (D-19).

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `apps/backend/prisma/schema.prisma` (mod) | model | CRUD | same file, `model Proposta` / `model PropostaItem` | exact |
| `apps/backend/prisma/migrations/20261128140000_add_proposta_numero_lote/migration.sql` (new) | migration | batch | `apps/backend/prisma/migrations/20261128130000_add_proposta_comercial/migration.sql` | exact |
| `apps/backend/src/modules/propostas/propostas.service.ts` (mod) | service | CRUD + request-response | same file (`adicionarItem`, `aplicarPercentualEmTodos`, `gerar`, `listar`) | exact |
| `apps/backend/src/modules/propostas/propostas-lista.util.ts` (new) | utility | transform | `apps/backend/src/modules/propostas/propostas-calc.util.ts` | role-match (pure util) |
| `apps/backend/src/modules/propostas/propostas-lista.util.test.ts` (new) | test | transform | `apps/backend/src/modules/propostas/propostas-calc.util.test.ts` | exact |
| `apps/backend/src/modules/propostas/propostas-numero.util.ts` (new) | utility | transform | `apps/backend/src/modules/propostas/propostas-calc.util.ts` (helpers) | role-match |
| `apps/backend/src/modules/propostas/propostas-numeracao.it.test.ts` (new) | test | integration | `apps/backend/src/modules/propostas/propostas.clone.it.test.ts` (env-guarded real DB) | role-match |
| `apps/backend/src/modules/propostas/propostas-calc.util.ts` (mod) | utility | transform | same file (`resolverPrecoUnitarioCentavos`, `calcularLinhasProposta`) | exact |
| `apps/backend/src/modules/propostas/propostas.controller.ts` (mod) | controller | request-response | same file | exact |
| `apps/backend/src/modules/propostas/dto/propostas.dto.ts` (mod) | DTO | request-response | same file (`AddItemPropostaDto`, `AjusteItemDto`, `GerarPropostaDto`) | exact |
| `apps/backend/src/modules/propostas/propostas-pdf.service.ts` (mod) | service | file-I/O | same file (`gerarOficial`) | exact |
| `apps/backend/src/modules/propostas/propostas-pdf.util.ts` (mod) | utility | transform | same file (`montarContextoProposta`) | exact |
| `apps/backend/src/modules/propostas/propostas.service.test.ts`, `propostas.lancamento.test.ts`, `propostas.http.test.ts` (mod) | test | request-response | same files | exact |
| `apps/frontend/src/lib/propostas-rotas.ts` (mod) | config/utility (allowlist) | request-response | same file | exact |
| `apps/frontend/scripts/checar-propostas-rotas.mjs` (mod) | test | transform | same file | exact |
| `apps/frontend/src/app/api/propostas/[[...path]]/route.ts` (mod) | route (proxy) | request-response | same file; `apps/frontend/src/app/api/athos/clientes/route.ts` for `backendFetch` | exact / exact |
| `apps/frontend/src/app/propostas/page.tsx` (mod) | component (page) | request-response | same file (PasswordGate block) | exact |
| `apps/frontend/src/app/propostas/[id]/page.tsx` (mod) | component (page) | request-response | same file | exact |
| `apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx` (mod) | component | request-response | same file | exact |
| `apps/frontend/src/app/propostas/_componentes/item-avulso-form.tsx` (new) | component | request-response | `apps/frontend/src/app/propostas/_componentes/busca-produto.tsx` | role-match |
| `apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx` (new) | component | request-response | `apps/frontend/src/app/propostas/_componentes/busca-produto.tsx` (input, parse, confirm) | role-match |
| `apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx` (mod: "Lancar no Athos", gerar sem cliente Athos) | component | request-response | same file | exact |
| `apps/frontend/src/app/propostas/_shared/formatadores.ts`, `tipos.ts` (mod) | utility/types | transform | same files | exact |
| `apps/frontend/src/app/propostas/_componentes/sugestao-cliente-chatwoot.tsx` (new) | component | event-driven | `apps/frontend/src/app/orcamento/novo/page.tsx` (fetch-info, lines 245-257) + `apps/frontend/src/app/orcamento/[id]/tomador-athos-search.tsx` (query build, lines 45-58) | role-match |

## Pattern Assignments

### `apps/backend/prisma/schema.prisma` (model, CRUD)

**Analog:** same file.

**Current PropostaItem (lines 681-702)**, to be changed: `idproduto Int` and `nomeAthos String` become `Int?` and `String?`. `precoBase` stays `NOT NULL` (avulso stores `0.000`). `custoUnitario Decimal @default(0)` already exists.
```prisma
model PropostaItem {
  id               String   @id @default(uuid())
  propostaId       String
  sequencia        Int
  idproduto        Int
  /// Descricao original do Athos (snapshot) e nome usado na proposta (D-04).
  nomeAthos        String
  nome             String
  descricaoCurta   String?
  unidade          String?
  permiteFracionar Boolean  @default(true)
  quantidade       Decimal  @db.Decimal(12, 3)
  /// precovendaproduto no momento da montagem (D-01, D-09).
  precoBase        Decimal  @db.Decimal(12, 3)
  /// Ajuste: "PERCENTUAL" ou "VALOR".
  ajusteTipo       String?
  ajusteValor      Decimal? @db.Decimal(12, 3)
  /// Preco final arredondado em centavos (D-03).
  precoUnitario    Decimal  @db.Decimal(12, 2)
  totalLinha       Decimal  @db.Decimal(12, 2)
  /// Custo no momento da montagem (snapshot, D-12).
  custoUnitario    Decimal  @default(0) @db.Decimal(12, 3)
```

**Current Proposta (lines 650-665):** add `numeroProposta Int? @unique` (same style as `idorcamentoAthos Int? @unique`) and `lancandoAthosEm DateTime?` (next to `lancandoEm DateTime?`, which is the Fase 55 LANCANDO timestamp; do not reuse it). Keep `enviadaEm` as the emission timestamp (per CONTEXT).
```prisma
  idorcamentoAthos Int?           @unique
  senhaBalcao      Int?
  athosData        String?
  athosHora        String?
  lancandoEm       DateTime?
  enviadaEm        DateTime?
```

Also update the ajusteTipo comment: "PERCENTUAL" is legacy read-only.

---

### `apps/backend/prisma/migrations/20261128140000_add_proposta_numero_lote/migration.sql` (migration, batch)

**Analog:** `apps/backend/prisma/migrations/20261128130000_add_proposta_comercial/migration.sql` (idempotent, header comment with the phase reference, `DO $$` guards for enums and constraints, `CREATE TABLE IF NOT EXISTS`).

**Header pattern (lines 1-5):**
```sql
-- Fase 55 (D-04, D-06, D-09, D-16..D-21): proposta comercial para orgaos publicos.
-- Migracao ADITIVA e IDEMPOTENTE: so cria o enum PropostaStatus e as tabelas Proposta,
-- PropostaItem e PropostaConfig (com indices, FK e a linha default de PropostaConfig). Nenhuma
-- tabela existente e alterada ou apagada, e nada toca o Athos. Sem FK para o cliente do Athos
-- (banco externo).

-- CreateEnum
DO $$
```

**Use the verified SQL from RESEARCH.md ("Migration Plan"):**
```sql
ALTER TABLE "Proposta" ADD COLUMN IF NOT EXISTS "numeroProposta" INTEGER;
ALTER TABLE "Proposta" ADD COLUMN IF NOT EXISTS "lancandoAthosEm" TIMESTAMP(3);
CREATE SEQUENCE IF NOT EXISTS "Proposta_numeroProposta_seq" START WITH 1 MINVALUE 1;
CREATE UNIQUE INDEX IF NOT EXISTS "Proposta_numeroProposta_key" ON "Proposta"("numeroProposta");
ALTER TABLE "PropostaItem" ALTER COLUMN "idproduto" DROP NOT NULL;
ALTER TABLE "PropostaItem" ALTER COLUMN "nomeAthos" DROP NOT NULL;
```
Note: the sequence is not in the Prisma schema (ASSUMED Prisma ignores it; confirm with `prisma migrate diff`). Validate in a disposable Postgres 16 only (never `orcamento-postgres` 5435 or `athos-teste` 5440), run twice for idempotency.

---

### `apps/backend/src/modules/propostas/propostas.service.ts` (service, CRUD)

**Analog:** same file. Read ranges: 170-190, 501-530, 691-730, 750-800, 1096-1135.

**Imports / error class pattern:** service throws `PropostaError(code, message, httpStatus)`. Keep this for every new error (`LIMITE_ITENS`, `PRECO_INDISPONIVEL`, `SEM_ITENS`, `ASSINANTE_OBRIGATORIO`, `CLIENTE_OBRIGATORIO`, `TRANSICAO_INVALIDA`).

**Athos-null-code list (lines 170-184):** `CODIGOS_ATHOS_DEFINITIVOS` is a `ReadonlySet<string>`. Keep it for `lancarNoAthos`. Gerar must not call Athos.
```typescript
const CODIGOS_ATHOS_DEFINITIVOS: ReadonlySet<string> = new Set([
  "ESCRITA_DESABILITADA",
  "VALOR_INVALIDO",
  "VALOR_FORA_DO_LIMITE",
  "CLIENTE_INEXISTENTE",
  "PRODUTO_INEXISTENTE",
  "PRODUTO_INATIVO",
  "QUANTIDADE_FRACIONADA",
  "CONFIG_INVALIDA",
  "FORMA_PAGAMENTO_INVALIDA",
  "PERMISSAO_NEGADA",
]);

/** Status em que o PDF oficial existe (proposta lancada no Athos). */
const STATUS_COM_PDF: readonly string[] = ["ENVIADA", "FECHADA", "CANCELADA"];
```
Change: `STATUS_COM_PDF` gate in `obterPdf` (service:374) must become `status in STATUS_COM_PDF && (numeroProposta != null || idorcamentoAthos != null)`.

**Add avulso (analog `adicionarItem`, lines 501-530):** keep the limit check and `carregarEditavel`; add the avulso branch BEFORE the Athos call. Limit check to reuse:
```typescript
  async adicionarItem(id: string, dto: AddItemPropostaDto): Promise<PropostaDetalhe> {
    const proposta = await this.carregarEditavel(id);
    if (proposta.itens.length >= MAX_LINHAS_PROPOSTA) {
      throw new PropostaError("LIMITE_ITENS", `A proposta aceita no maximo ${MAX_LINHAS_PROPOSTA} itens.`, 422);
    }

    // Todo item existe no Athos (D-05): inexistente, inativo ou sem preco e recusado.
    const produto = await this.athosOrcamento.obterProdutoProposta(dto.idproduto);
    if (!produto) {
      throw new PropostaError("PRODUTO_INEXISTENTE", "Produto nao encontrado ou inativo no Athos.", 422);
    }
```
Avulso branch (new): no `idproduto`, `nomeAthos` null, `precoBase` `0.000`, `precoUnitario` `0.00` if no ajuste, `custoUnitario` from DTO, unidade default `UN` (normalize empty to null; PDF uses `texto(item.unidade) ?? "UN"`).

**Item price pattern (lines 521-530):** `paraMilli(produto.preco)` in try/catch, `<= 0n` throws `PRECO_INDISPONIVEL`. For avulso the price can be zero (PRECO-ZERO tolerated in totals; blocked only in gerar).

**Margin over all (analog `aplicarPercentualEmTodos`, lines 691-724):** replace the PERCENTUAL body. Keep the `$transaction([...])` array form and `this.obter(id)` return.
```typescript
  async aplicarPercentualEmTodos(id: string, dto: AplicarPercentualDto): Promise<PropostaDetalhe> {
    const proposta = await this.carregarEditavel(id);
    let pctMilli: bigint;
    try {
      pctMilli = parsePercentualMilli(dto.percentual);
    } catch (err) {
      return converterErroCalculo(err);
    }
    const limpar = pctMilli === 0n;
    const valor = milliParaTexto(pctMilli);
    const ajuste: AjustePreco | null = limpar ? null : { tipo: "PERCENTUAL", valor };

    const atualizados = proposta.itens.map((item) => {
      const calculo = this.recalcularItem(item, milliDe(item.quantidade), ajuste);
      return { item, precoUnitario: centavosParaTexto(calculo.precoCentavos), totalLinha: centavosParaTexto(calculo.totalC) };
    });
    const total = this.totalCentavos(atualizados.map((a) => ({ quantidade: a.item.quantidade, precoUnitario: a.precoUnitario })));

    await this.prisma.$transaction([
      ...atualizados.map((a) =>
        this.prisma.propostaItem.update({
          where: { id: a.item.id },
          data: {
            ajusteTipo: limpar ? null : "PERCENTUAL",
            ajusteValor: limpar ? null : valor,
            precoUnitario: a.precoUnitario,
            totalLinha: a.totalLinha,
          },
        }),
      ),
      this.prisma.proposta.update({ where: { id }, data: { totalValor: centavosParaTexto(total) } }),
    ]);
    return this.obter(id);
  }
```
New `aplicarMargemEmTodos`: use `MARGEM` (never `limpar`); margin 0 = price equals cost; items with `custoUnitario <= 0` are skipped and returned in a `pulados` list. Do not write `ajusteTipo = null` on skipped items.

**Gerar (analog lines 750-800, the parts to KEEP and to REMOVE):**
Keep: status checks (lines 752-759), `ASSINANTE_OBRIGATORIO` (line 781-787 region), `SEM_ITENS`, `textoOpcional` for assinante, `capturarSnapshot()`, `updateMany` CAS with `pdfSnapshot`.
Remove: `CLIENTE_OBRIGATORIO` on `idclienteAthos` (replace with: Athos client OR `clienteOverride.razaoSocial`), `this.athosOrcamento.exigirEscritaPropostaAtiva()` (line 780, Pitfall 9), status `LANCANDO` and `lancandoEm`.
Verbatim CAS to REPLACE (lines 790-797 region), as the new basis:
```typescript
    const reserva = await this.prisma.proposta.updateMany({
      where: { id, status: "RASCUNHO" },
      data: {
        status: "LANCANDO",
        lancandoEm: new Date(),
        assinanteNome,
        assinanteCargo,
        assinanteCpf,
        pdfSnapshot: snapshot as unknown as Prisma.InputJsonValue,
      },
    });
    if (reserva.count !== 1) {
      throw new PropostaError("LANCAMENTO_EM_ANDAMENTO", "Esta proposta esta sendo lancada no Athos neste momento.", 409);
    }
```
New version: a single `$transaction` with `$queryRaw` `UPDATE "Proposta" SET status='ENVIADA', "numeroProposta"=nextval('"Proposta_numeroProposta_seq"'), "enviadaEm"=now(), ... WHERE id=... AND status='RASCUNHO' RETURNING "numeroProposta"`. Length 0 means 409 `TRANSICAO_INVALIDA`; `nextval` not consumed. Convert `bigint` with `Number()` (Pitfall 12).

**Lancar no Athos (new method, reuse Fase 55 flow):** the reservation uses `lancandoAthosEm`, not status. Reversal only zeroes `lancandoAthosEm` (never RASCUNHO, never clear `pdfSnapshot`). Reuse `reverterReserva` shape (lines 731-736) only as a reference for the new reversal; do not reuse it as-is.
```typescript
  private async reverterReserva(id: string): Promise<void> {
    // (Fase 55) volta para RASCUNHO e apaga pdfSnapshot. NAO usar para lancar-no-athos (Pitfall 6).
  }
```
Entry requirements: status `ENVIADA`; `idorcamentoAthos IS NULL`; `numeroProposta NOT NULL`; `idclienteAthos NOT NULL`; all items with `idproduto NOT NULL` (list avulsos); `exigirEscritaPropostaAtiva()`. Also reuse `resolverErroDoAthos` (line 854) and `finalizarLancamento` (line 888) and `recuperarLancamento` (line 963) as the ambiguous-error path; finalize only sets `idorcamentoAthos`, `senhaBalcao`, `athosData`, `athosHora`, and clears `lancandoAthosEm`.

**Lote / colar (new):** use the `$transaction([...])` array pattern from `aplicarPercentualEmTodos` above. Check `MAX_LINHAS_PROPOSTA` before writing (same 422 code as `adicionarItem`).

**Listar (lines 1096-1135):** the `q` handling is the extension point.
```typescript
    const q = query.q?.trim();
    if (q) {
      if (/^\d+$/.test(q) && Number(q) <= INT4_MAX) {
        where.idorcamentoAthos = Number(q);
      } else {
        // O filtro JSON do Prisma 5 (string_contains) nao tem `mode: "insensitive"`; a busca sem diferenciar
        // maiusculas usa ILIKE parametrizado (coringas de q escapados) e filtra a listagem pelos ids achados.
        const padrao = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
        const achadas = await this.prisma.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT "id" FROM "Proposta" WHERE "clienteSnapshot"->>'razaoSocial' ILIKE ${padrao} OR "clienteSnapshot"->>'nomeFantasia' ILIKE ${padrao}`,
        );
        where.id = { in: achadas.map((a) => a.id) };
      }
    }
```
Changes: digits -> `OR: [{numeroProposta}, {idorcamentoAthos}]`; `P-0001` -> `numeroProposta` only (parse helper); name search must also match `clienteOverride` (COALESCE with `clienteSnapshot`; Pitfall 5). Listing name reads `snapshot?.razaoSocial ?? snapshot?.nomeFantasia` (line ~1131); extend to `clienteOverride`.

---

### `apps/backend/src/modules/propostas/propostas-lista.util.ts` (utility, transform; NEW)

**Analog:** `apps/backend/src/modules/propostas/propostas-calc.util.ts` (pure, no Prisma, typed result, `export function`, error class with codes).

**Pattern to copy:** pure exported functions, typed interfaces, errors as a class with a code (`CalcPropostaError`, lines 20-35). Return per-line results; never throw (research Pattern 2).

Signature (from RESEARCH skeleton, to implement):
```typescript
export interface LinhaAnalisada { linha: number; textoOriginal: string; nome?: string; quantidade?: string; unidade?: string; erro?: string }
export function analisarListaProposta(texto: string): { linhas: LinhaAnalisada[] }
```
Rules order: skip empty lines; TAB -> columns; `;` -> columns (`nome; quantidade; unidade`); else number at start or end. Ambiguity (two numbers, or none) -> `erro`. Table cases from RESEARCH: "Tatame 1m x 1m 20cm, 48 un", "Caneta 10", "10 Caneta 2", "1.000 parafusos", TAB with 4 columns (ITEM | MATERIAL | UNIDADE | QUANTIDADE).

---

### `apps/backend/src/modules/propostas/propostas-calc.util.ts` (utility, transform; MODIFY)

**Analog:** same file.

**Price resolver (lines 154-184)**, reused for avulso margin. Keep `CUSTO_INDISPONIVEL` for margin without cost (services must catch and skip for margin-all):
```typescript
export function resolverPrecoUnitarioCentavos(entrada: {
  precoBaseMilli: bigint;
  custoMilli?: bigint;
  ajuste?: AjustePreco | null;
}): bigint {
  const { precoBaseMilli, custoMilli, ajuste } = entrada;
  let centavos: bigint;

  if (!ajuste) {
    centavos = precoBaseParaCentavos(precoBaseMilli);
  } else if (ajuste.tipo === "PERCENTUAL") {
    centavos = ajustarPrecoCentavos(precoBaseMilli, parsePercentualMilli(ajuste.valor));
  } else if (ajuste.tipo === "VALOR") {
    centavos = parsePrecoDigitadoCentavos(ajuste.valor);
  } else if (ajuste.tipo === "MARGEM") {
    if (custoMilli === undefined || custoMilli <= 0n) {
      throw new CalcPropostaError(
        "CUSTO_INDISPONIVEL",
        "Este produto nao tem custo cadastrado no Athos (Custo unit. zerado): a margem nao pode ser aplicada. Escolha outro tipo de ajuste.",
      );
    }
    centavos = ajustarPrecoCentavos(custoMilli, parseMargemMilli(ajuste.valor));
  } else {
    throw new CalcPropostaError("PRECO_INVALIDO", `Tipo de ajuste desconhecido: "${String((ajuste as AjustePreco).tipo)}".`);
  }

  if (centavos <= 0n) {
    throw new CalcPropostaError("PRECO_INVALIDO", "Preco unitario final deve ser maior que zero.");
  }
  return centavos;
}
```
Change: keep `PERCENTUAL` branch for legacy read; the new create/edit paths never produce it. Zero price must not throw in the TOTAL path (Pitfall 2): add a tolerant total helper next to `calcularLinhasProposta` (line 214) and keep the throwing variant for gerar.

**Limit constant (line 191):** `export const MAX_LINHAS_PROPOSTA = 200;` reuse.

---

### `apps/backend/src/modules/propostas/propostas.controller.ts` (controller, request-response)

**Analog:** same file.

**Class-level guard (lines 54-62) to REMOVE:**
```typescript
/**
 * @AdminOnly() na CLASSE: toda rota exige x-admin-api-key alem da chave interna global (T-55-19).
 * Custo e margem so aparecem nestas respostas administrativas (D-12). Nenhuma rota e da IA.
 * Rotas estaticas sao declaradas ANTES de `:id` para o Nest nao tentar parsear "produtos" como UUID.
 */
@ApiTags("Propostas")
@ApiSecurity("InternalApiKey")
@ApiHeader({ name: "x-admin-api-key", required: true })
@AdminOnly()
@Controller("propostas")
```
New: drop `@AdminOnly()` and `@ApiHeader(x-admin-api-key)` from the class; add `@AdminOnly()` per method ONLY on: `GET config`, `PATCH config`, `POST templates/preview`, `GET assinantes`? (Research Q10: CPF only for admin; apply Q1 rule only to CPF, decided: visible). Keep the route declaration order (static before `:id`).

**Route pattern (lines 188-197), rename aplicar-percentual to aplicar-margem:**
```typescript
  @Post(":id/aplicar-percentual")
  @ApiOperation({ summary: "Aplicar a mesma porcentagem ao preco base de todos os itens (0 limpa os ajustes)" })
  async aplicarPercentual(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: AplicarPercentualDto,
  ): Promise<PropostaDetalhe> {
    return this.propostasService.aplicarPercentualEmTodos(id, dto);
  }

  @Post(":id/gerar")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Gerar a proposta: lanca o orcamento no Athos (one-way) e emite o PDF oficial" })
  async gerar(@Param("id", new ParseUUIDPipe()) id: string, @Body() dto: GerarPropostaDto): Promise<PropostaGerada> {
```
Gerar summary changes to "sem Athos". Add `@Post(":id/lancar-no-athos")`, `@Post(":id/itens/lote")`, `@Post("lista/analisar")` (static, declare before `:id`). Keep `@Throttle({ default: THROTTLE_SENSITIVE })` on gerar, lancar, lote.

---

### `apps/backend/src/modules/propostas/dto/propostas.dto.ts` (DTO, request-response)

**Analog:** same file.

**Add item (lines 70-81), make `idproduto` optional and add avulso fields:**
```typescript
export class AddItemPropostaDto {
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  idproduto!: number;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(10000)
  quantidade!: number;
}
```
New: `@IsOptional() @IsInt() idproduto?`, plus `nome?` (`@MaxLength(200)`, required when no idproduto: validate in service), `unidade?` (`@MaxLength(10)`), `custoUnitario?` (`@IsNumber({ maxDecimalPlaces: 3 })`). Avoid `@IsIn` for unidade.

**Ajuste (lines 86-102):** `@IsIn(["PERCENTUAL", "VALOR", "MARGEM", "NENHUM"])` -> `@IsIn(["VALOR", "MARGEM", "NENHUM"])`. Keep `@IsNumber({ maxDecimalPlaces: 3 })`, `@Min(-99.999)`, `@Max(1000000)`.

**Update item (lines 105-128):** no custo field exists today; add `@IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(1000000) custoUnitario?: number;`. Custo edit: MARGEM recalcs price; VALOR keeps price.

**Aplicar (lines 131-136):** rename to `AplicarMargemDto` with `@Min(-99.999)` kept; margin 0 allowed.
```typescript
export class AplicarPercentualDto {
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(-99.999)
  @Max(1000)
  percentual!: number;
}
```

**Gerar (lines 183-193), keep `confirmar`, remove Athos wording from message; keep `assinanteNome` required (D-19):**
```typescript
export class GerarPropostaDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  assinanteNome!: string;

  @IsOptional() @IsString() @MaxLength(120) assinanteCargo?: string;
  @IsOptional() @IsString() @MaxLength(20) assinanteCpf?: string;

  @Equals(true, { message: "confirmar deve ser true: a geracao lanca o orcamento no Athos e nao pode ser desfeita" })
  confirmar!: boolean;
}
```
Change the `confirmar` message: gerar no longer touches Athos (emission is one-way for numbering only).

**New DTOs:** `AnalisarListaDto` (`@IsString() @MaxLength(20000) texto`), `AddItensLoteDto` (`@IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => AddItemPropostaDto)`). Copy `@ValidateNested` + `@Type` usage from `AjusteItemDto` (line 94-96).

---

### `apps/backend/src/modules/propostas/propostas-pdf.service.ts` (service, file-I/O; MODIFY)

**Analog:** same file. Lines 150-181.

**Current gating (lines 156-158) to REPLACE:**
```typescript
    if (proposta.idorcamentoAthos == null || !textoNaoVazio(proposta.athosData)) {
      throw pdfIndisponivel("A proposta ainda nao tem numero e data do Athos; o PDF oficial nao pode ser gerado.");
    }
    const numero = proposta.idorcamentoAthos;
```
New: `numero = numeroProposta` formatted `P-0001` when set; otherwise `idorcamentoAthos` (legacy). Data is `enviadaEm` in America/Sao_Paulo (not `athosData`).

**Object name (line 181) to change:**
```typescript
    const objectName = `${PREFIXO_OBJETO}/${numero}/Proposta-${numero}.pdf`;
    await this.storage.armazenarPdf(objectName, pdf);
```
New for numbered: `propostas/P-0001/Proposta-P-0001.pdf` (distinct prefix from legacy numeric folders, Pitfall 4). Legacy keeps the existing path.

Footer (line 178-180) `Proposta comercial nº ${numero}` reuses `numero` string.

---

### `apps/backend/src/modules/propostas/propostas-pdf.util.ts` (utility, transform; MODIFY)

**Analog:** same file. Lines 296-345.

**Guard (lines 301-302) to change:**
```typescript
  if (!previa && (proposta.idorcamentoAthos == null || !proposta.athosData)) {
    throw new Error("PDF oficial exige idorcamentoAthos e athosData (D-17).");
  }

  const dataEmissaoIso = previa ? hoje : (proposta.athosData as string);
  const horaBruta = previa ? null : texto(proposta.athosHora);
```
New: `!previa && numeroProposta == null && (idorcamentoAthos == null || !athosData)` throws; `dataEmissaoIso` from `enviadaEm` (format via `Intl.DateTimeFormat` with `timeZone: "America/Sao_Paulo"`, from RESEARCH "Code Examples"). Hour from `enviadaEm` as well for new numbering.

**Item code (line ~334-342 region, `codigo: String(item.idproduto)`):** avulso -> `""` (blank per decision). Unit default stays `texto(item.unidade) ?? "UN"` (Pitfall 17).

**Numero (line 341):**
```typescript
    numero: previa ? null : String(proposta.idorcamentoAthos),
```
New: `numero: previa ? null : (proposta.numeroProposta != null ? formatarNumeroProposta(n) : String(proposta.idorcamentoAthos))`.

**Totals (line ~332):** `const totais = entradasCalc.length > 0 ? calcularLinhasProposta(entradasCalc) : null;` - for previa with zero price, use the tolerant total helper; gerar must block zero price first.

**Client:** `montarCliente` already reads `clienteOverride` first (verified in research). Reuse, no change needed beyond the nome check.

---

### `apps/backend/src/modules/propostas/propostas-numero.util.ts` (utility, transform; NEW)

**Analog:** no exact analog. Use the formatting style of `propostas-calc.util.ts` (pure exports, one responsibility, JSDoc in Portuguese).
```typescript
export const formatarNumeroProposta = (n: number): string => `P-${String(n).padStart(4, "0")}`;
```
Add `parseNumeroProposta("P-0001")` returning number or null (used by search).

---

### Tests (MODIFY/NEW)

**Analog:** `apps/backend/src/modules/propostas/propostas-calc.util.test.ts` (pure unit tests) and `propostas.clone.it.test.ts` (env-guarded integration).

- `propostas-lista.util.test.ts` (NEW): table of cases from RESEARCH Wave 0 list.
- `propostas-numeracao.it.test.ts` (NEW): env flag `PROPOSTA_IT_PG=1`, disposable Postgres only. Two concurrent `gerar` produce distinct numbers; a failed CAS does not advance the sequence (read `last_value`, `is_called`).
- `propostas.lancamento.test.ts` (rewrite, 16 cases): gerar must not call Athos (`not.toHaveBeenCalled`), no flag.
- `propostas.http.test.ts`: `aplicar-percentual` -> 404; `aplicar-margem` present; `PERCENTUAL` on input -> 400; lote 201 -> 422 with nothing written; config/templates still 401 without admin.
- `propostas.service.test.ts`: avulso requires name; margin skips items without cost and reports them; `obterPdf` for numbered proposal without `idorcamentoAthos`.

Test-fake gap: `apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts` does not support `$transaction(async tx => ...)`, `$queryRaw`, `$executeRaw`. Extend it or test numbering only in real Postgres.

---

### `apps/frontend/src/lib/propostas-rotas.ts` (allowlist, request-response; MODIFY)

**Analog:** same file. Lines 39-51.

**Current rules (to REPLACE on lines 42-46):**
```typescript
  if (n === 2) {
    const [a, b] = segmentos;
    if (a === "clientes") return m === "GET" && ehInteiro(b);
    if (ehUuid(a) && b === "itens") return m === "POST";
    if (ehUuid(a) && b === "aplicar-percentual") return m === "POST";
    // Ciclo de vida da proposta (plano 55-18): cada rota com UM metodo.
    if (ehUuid(a) && (b === "gerar" || b === "recuperar" || b === "duplicar")) return m === "POST";
    if (ehUuid(a) && b === "status") return m === "PATCH";
    if (ehUuid(a) && (b === "pdf" || b === "previa")) return m === "GET";
    // Previa de template de proposta (plano 55-15): unica rota de templates liberada, so POST.
    if (a === "templates" && b === "preview") return m === "POST";
    return false;
  }
```
New: replace `aplicar-percentual` with `aplicar-margem`; add `lancar-no-athos` (POST); add `lista/analisar` (POST, n===2, `a === "lista" && b === "analisar"`); `itens/lote` is `n === 3` (`ehUuid(a) && b === "itens" && c === "lote"`, POST), must be checked before `ehUuid(c)` rule on line 55. Keep the rest. Config/templates remain admin-only (route.ts decides).

Also line 32 (`n === 1`, `GET produtos|assinantes`) stays; `GET` `:id` on line 35 stays open.

---

### `apps/frontend/src/app/api/propostas/[[...path]]/route.ts` (proxy route, request-response; MODIFY)

**Analog:** same file (lines 1-40) plus `apps/frontend/src/app/api/athos/clientes/route.ts` (uses `backendFetch` without session check, already open).

**Current pattern (lines 1-22):**
```typescript
import { NextRequest, NextResponse } from "next/server";

import { adminBackendFetch } from "@/lib/admin-backend-client";
import { requireAdminSession } from "@/lib/admin-session";
import { decidirAcessoProxy } from "@/lib/propostas-rotas";

type Contexto = { params: Promise<{ path?: string[] }> };

async function encaminhar(metodo: string, req: NextRequest, contexto: Contexto): Promise<NextResponse> {
  const { path } = await contexto.params;
  const decisao = decidirAcessoProxy({
    temSessao: requireAdminSession(req),
    metodo,
    segmentos: path ?? [],
    search: req.nextUrl.search,
  });
  if (!decisao.ok) {
    return NextResponse.json({ error: decisao.mensagem }, { status: decisao.status });
  }
```
New: choose `backendFetch` (only `x-internal-api-key`) for open routes and `adminBackendFetch` only for `config`, `templates/preview`. Compute `exigeAdmin` in `propostas-rotas.ts` (pure, testable). `temSessao` is only checked when `exigeAdmin`. Do not forward browser headers (existing comment).

---

### `apps/frontend/src/app/propostas/page.tsx` and `[id]/page.tsx` (page, request-response; MODIFY)

**Analog:** same files. Remove `PasswordGate` import (line 5 in both) and wrap (page.tsx lines 231-254, [id]/page.tsx lines 287-305). Keep the inner component as the page body.

Also in `[id]/page.tsx`, rename the action (lines 179-181):
```typescript
  const aplicarPercentual = useCallback(
    ...
      enviar("POST", "/aplicar-percentual", { percentual }, "Não foi possível aplicar o percentual."),
```
New: `aplicarMargem` posting `/aplicar-margem` with `{ margem }`. Prop at line 274 `onAplicarPercentual` renamed to `onAplicarMargem`.

Menu visibility: `apps/frontend/src/app/contas-receber/admin-shell.tsx:25` (`{ href: "/propostas", label: "Propostas", icon: "file-earmark-ruled" }`) stays visible (no change).

---

### `apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx` (component, request-response; MODIFY)

**Analog:** same file.

**Ajuste type (line 20):**
```typescript
  ajuste?: { tipo: "NENHUM" | "PERCENTUAL" | "VALOR" | "MARGEM"; valor?: number };
```
Change to `"NENHUM" | "VALOR" | "MARGEM"`. Keep `PERCENTUAL` only in a read-only legacy label.

**Limits (lines 37-38, 64, 74):** `PERCENTUAL_MIN/MAX` and `lerPercentual` removed from input; keep `MARGEM_MAX` validation (`lerMargem`).

**Mode switch (lines 160-180):** `mudarTipo` / `confirmarAjuste`; the ternary on line 172 becomes two-way:
```typescript
    const lida =
      tipo === "PERCENTUAL"
        ? lerPercentual(valorAjuste)
        : tipo === "MARGEM"
          ? lerMargem(valorAjuste)
          : lerPrecoFinal(valorAjuste);
```
New: `tipo === "MARGEM" ? lerMargem(valorAjuste) : lerPrecoFinal(valorAjuste)`.

**Apply-to-all (lines 341-400):** the `aplicar()` function at line 346 and the button at line 387 (`onClick={() => void aplicar()}`) become "Aplicar margem em todos os itens". Show the skipped list returned by the server.

**Custo editable:** add a numeric input per row; send `custoUnitario` in PATCH. Avulso badge (Claude's discretion) when `idproduto` is null.

---

### `apps/frontend/src/app/propostas/_componentes/busca-produto.tsx` (component, request-response; reference for NEW components)

**Analog:** same file. Use it for: quantity parse (`lerQuantidade`, lines 19-37, returns `{ valor } | { erro }`), `onAdicionar` contract (line 9: `(idproduto, quantidade) => Promise<string | null>`), debounced fetch to `/api/propostas/produtos` (lines 75), `aoClicarFora` / keyboard handling (lines 54, 130).

**Use for `item-avulso-form.tsx` (NEW):** same `lerQuantidade`-style helper for `quantidade`; field `nome` required (empty -> erro); `unidade` default "UN". Return contract `Promise<string | null>` (error message or null) to match.

**Use for `colar-lista-modal.tsx` (NEW):** textarea -> `POST /api/propostas/lista/analisar`; show preview rows (`linha`, `nome`, `quantidade`, `unidade`, `erro` highlighted); confirm via `POST /api/propostas/:id/itens/lote` with only valid rows. Avoid client-side parser duplication (Pitfall: parser lives in backend only).

---

### `apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx` (component; MODIFY)

**Analog:** same file. Button for "Lancar no Athos" (state: enabled only when all items have `idproduto` and client is Athos; otherwise show the list of missing things). "Gerar proposta" must not require Athos client (only client name). Read the file before editing (not excerpted in this map).

---

### `apps/frontend/src/app/propostas/_shared/formatadores.ts` and `tipos.ts` (utility/types; MODIFY)

**Analog:** same files.

**Lines 78-83 of formatadores.ts:**
```typescript
export type TipoAjusteTela = "NENHUM" | "PERCENTUAL" | "VALOR" | "MARGEM";
...
  const base: TipoAjusteTela[] = ["NENHUM", "PERCENTUAL", "VALOR"];
```
New: `TipoAjusteTela = "NENHUM" | "VALOR" | "MARGEM"` and `base = ["NENHUM", "VALOR", "MARGEM"]`. Lines 91-93 (`case "PERCENTUAL":`) become a legacy label only.

**tipos.ts line 47:** `tipo: "PERCENTUAL" | "VALOR" | "MARGEM";` -> `"VALOR" | "MARGEM"` for input; add `nomeAthos: string | null`, `idproduto: number | null`, `numeroProposta: number | null` to the types. Checker: `apps/frontend/scripts/checar-propostas-formatadores.mjs` (lines 95-103 on `tiposDeAjuste`) must be updated.

---

### `apps/frontend/src/app/propostas/_componentes/sugestao-cliente-chatwoot.tsx` (component, event-driven; NEW)

**Analog:** `apps/frontend/src/app/orcamento/novo/page.tsx` lines 245-257 (`chatwoot-dashboard-app:fetch-info` request):
```typescript
    const requestChatwootInfo = () => {
      try {
        // Formato oficial da doc do Chatwoot.
        window.parent?.postMessage("chatwoot-dashboard-app:fetch-info", "*");
        // Compatibilidade com integrações antigas que escutam objeto.
        window.parent?.postMessage({ event: "chatwoot-dashboard-app:fetch-info" }, "*");
      } catch {
        // Ignora falha fora de iframe/Chatwoot.
      }
    };
```
Do NOT copy the unchecked listener: Pitfall 14 requires `event.source === window.parent` and payload validation. Search query: `tomador-athos-search.tsx` lines 45-58 (`documento` for 11/14 digits, `idcliente` for numeric, `nome` otherwise, `take=8`). Suggestion never attaches by itself (operator confirms with one click).

---

### `apps/frontend/scripts/checar-propostas-rotas.mjs` (test; MODIFY)

**Analog:** same file. Lines 160-172 assert 401 without session for every listed route. Update: open routes (`propostas/:id`, `produtos`, `lista/analisar`, `lancar-no-athos`, `itens/lote`) must pass without session; `config`, `templates/preview` still 401. Also add `aplicar-percentual` -> not allowed (404).

## Shared Patterns

### Error codes and HTTP status
**Source:** `apps/backend/src/modules/propostas/propostas.service.ts` (`PropostaError` used throughout, e.g. `adicionarItem` line 503-505)
**Apply to:** all new service methods (lote, lancar, gerar, aplicarMargem, analisar).
```typescript
throw new PropostaError("LIMITE_ITENS", `A proposta aceita no maximo ${MAX_LINHAS_PROPOSTA} itens.`, 422);
```

### Money arithmetic (BigInt, ceil, no floats)
**Source:** `apps/backend/src/modules/propostas/propostas-calc.util.ts` (`ajustarPrecoCentavos`, `resolverPrecoUnitarioCentavos`, `parseMargemMilli`)
**Apply to:** any price computation (avulso, margin-all, custo edit). Never `Math.ceil` on floats (D-23).

### Compare-and-set atomicity
**Source:** `propostas.service.ts` `gerar` (lines 790-797 `updateMany({ where: { id, status: "RASCUNHO" } })`) and `$transaction([...])` array (lines 705-721)
**Apply to:** gerar (SQL UPDATE ... RETURNING with nextval), lancar (`lancandoAthosEm IS NULL` condition), lote (transaction array).

### Admin vs open routes
**Source:** `apps/backend/src/modules/security/admin.decorator` (`@AdminOnly()`) and the global `InternalAuthGuard` (`app.module.ts:69-71`). Frontend: `apps/frontend/src/lib/backend-client.ts` (`backendFetch`, internal key only) and `apps/frontend/src/lib/admin-backend-client.ts` (`adminBackendFetch`, internal + admin key).
**Apply to:** controller (method-level `@AdminOnly()` on config and templates only) and proxy (`backendFetch` by default).

### Idempotent migrations
**Source:** `apps/backend/prisma/migrations/20261128130000_add_proposta_comercial/migration.sql` (header comment; `DO $$` guards).
**Apply to:** the new migration (`ADD COLUMN IF NOT EXISTS`, `CREATE ... IF NOT EXISTS`, `DROP NOT NULL` repeatable).

### Chatwoot integration
**Source:** `apps/frontend/src/app/orcamento/novo/page.tsx` (lines 245-257 fetch-info request) and `apps/frontend/src/app/orcamento/[id]/tomador-athos-search.tsx` (lines 45-58 query).
**Apply to:** `sugestao-cliente-chatwoot.tsx` (add origin check and payload validation, see Pitfall 14).

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| Numeric sequence in SQL (`Proposta_numeroProposta_seq`) | migration | batch | No existing `nextval` usage in the Prisma schema; use RESEARCH.md "Code Examples" (verified on Postgres 16) |
| Parser `propostas-lista.util.ts` | utility | transform | No existing free-text list parser in propostas; implement per RESEARCH Pattern 2 and the case table |
| Sugestao de cliente pelo Chatwoot (confirm step) | component | event-driven | Only the request side exists (`orcamento/novo/page.tsx`); confirmation UI is new |

## Metadata

**Analog search scope:** `apps/backend/src/modules/propostas/`, `apps/backend/prisma/`, `apps/frontend/src/app/propostas/`, `apps/frontend/src/app/api/propostas/`, `apps/frontend/src/lib/`, `apps/frontend/src/app/orcamento/`
**Files scanned:** about 30 (targeted reads; no large file read in full)
**Tracked-source gate (#3645):** all analog paths above are under `apps/` and `.planning/`, tracked source; no gitignored mirror paths named. Checked with `git ls-files` for the main analogs (service, controller, DTO, calc util, schema, proxy route, allowlist, tabela-itens).
**Not excerpted (open for the planner to read when touching them):** `acoes-proposta.tsx`, `campos-cabecalho.tsx`, `cliente-painel.tsx`, `propostas.service.ts` lines 800-1000 (`lancar` helpers), `athos-orcamento.service.ts` `criarOrcamentoProposta` (line 838), `propostas-pdf.util.ts` `montarCliente`, `checar-propostas-formatadores.mjs`.
**Pattern extraction date:** 2026-11-28
