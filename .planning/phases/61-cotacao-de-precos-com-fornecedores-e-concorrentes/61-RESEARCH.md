# Phase 61: Cotacao de precos com fornecedores e concorrentes - Research

**Researched:** 2026-12-08
**Domain:** Purchase quotes (RFQ) with supplier replies via CSV filled by an external AI, last-price comparison (Athos + NF-e XML), supplier outreach via Chatwoot/e-mail, purchase-order PDF; papelaria and Box (same image, env-only differences)
**Confidence:** MEDIUM overall. HIGH for codebase reuse (all files opened). MEDIUM for the Athos purchase schema (DDL dump in the planning folder, not the live DB). LOW for Chatwoot WhatsApp channel behavior until a spike runs.

<user_constraints>
## User Constraints (from CONTEXT.md)

Copied verbatim from `.planning/phases/61-cotacao-de-precos-com-fornecedores-e-concorrentes/61-CONTEXT.md`. The planner must honor these.

### Locked Decisions
- **D-01:** Vale para papelaria e Box (regra geral do usuario: toda mudanca e para as duas lojas). Nada de
  configuracao especifica por loja alem do que ja vem do ambiente (Athos, Chatwoot, e-mail).
- **D-02:** Compras (fornecedores) e concorrentes/sites entram JUNTOS nesta fase (resposta 4b).
- **D-03:** O sistema NAO chama IA. Exporta um CSV modelo e importa o CSV preenchido, no mesmo padrao do CSV da
  proposta (Fase 58: `apps/frontend/src/app/propostas/_shared/importar-csv.ts`, separador `;`, UTF-8 com BOM e
  fallback Windows-1252, limites de linhas/caracteres, mensagens de erro por linha).
- **D-04:** O CSV exportado traz instrucoes/exemplo para a IA externa (como o CSV da proposta, D-18/D-19 da Fase 58)
  e identificadores estaveis por linha (item da cotacao e fornecedor) para a importacao casar sem ambiguidade.
- **D-05:** Concorrentes/sites (Kalunga, Mercado Livre, Amazon etc.) tambem por CSV preenchido por IA externa;
  sem scraping e sem API. Servem so de referencia para o preco de venda.
- **D-06:** Toda importacao gera uma tabela item x fornecedor para REVISAO antes de valer (operador corrige/descarta).
- **D-07:** Cada item da cotacao e associado ao produto do Athos como na proposta (busca no Athos como atalho;
  item avulso permitido; nome editavel so na cotacao, nunca altera o Athos).
- **D-08:** Mostrar ao lado de cada item o ultimo preco pago e de qual fornecedor, combinando as DUAS fontes e
  exibindo o MAIS RECENTE:
  - custo/compras do Athos (leitura);
  - notas de compra NF-e importadas da SEFAZ (`NotaEntrada` tipo `nfe`, origem `sefaz`, XML completo; papelaria ja
    tem 112 notas de 61 fornecedores, ultimos 90 dias) - preco unitario por item do XML.
- **D-09:** Alerta quando o preco cotado vier mais caro que o ultimo pago.
- **D-10:** Casamento item do XML -> produto do Athos: pelo codigo de barras (cEAN/cEANTrib) e/ou pela associacao ja
  feita na cotacao; o pesquisador define a estrategia e o que fazer quando nao casa.
- **D-11:** Cadastro de fornecedor: puxa do cadastro de fornecedor do Athos e completa no sistema (WhatsApp,
  e-mail, observacoes) sem alterar o Athos. Fornecedor que so existe nas notas da SEFAZ (CNPJ/nome) pode ser
  completado no sistema tambem.
- **D-12:** Sugestao de fornecedores: o sistema sugere quem ja vendeu aquele item (pelas notas de compra e pelo
  historico do Athos); o operador confirma/edita a lista antes de enviar.
- **D-13:** Envio da cotacao a cada fornecedor pelo Chatwoot (WhatsApp) e/ou e-mail, com a lista de itens
  (e o CSV/planilha anexo quando fizer sentido).
- **D-14:** Comparacao item a item: total por fornecedor e compra otimizada (mais barato por item).
- **D-15:** Gera pedido de compra (PDF e/ou mensagem) por fornecedor vencedor, enviado pelo mesmo canal.
  NAO lanca nada no Athos.

### Claude's Discretion
- Modelo de dados (cotacao, itens, fornecedores, respostas, precos de referencia), telas e navegacao no padrao
  `AdminShell`/`pa-*` da Fase 58, numeracao propria da cotacao, layout do PDF do pedido via `pdf-templates`.

### Deferred Ideas (OUT OF SCOPE)
CONTEXT.md has no `## Deferred Ideas` section. Its `<domain>` block lists these as out of scope; treat them as excluded:
- Chamar IA de dentro do sistema.
- Scraping ou API de sites (Kalunga, Mercado Livre, Amazon etc.).
- Lancar compra/pedido no Athos.
- Copiar codigo do repositorio Cotai (sem licenca).
</user_constraints>

<phase_requirements>
## Phase Requirements (PROPOSED - not yet in REQUIREMENTS.md)

REQUIREMENTS.md has no COT-* IDs; the roadmap lists this phase as "TBD". The IDs below are proposed so the planner can map plans to them. The roadmapper should add them to REQUIREMENTS.md and the traceability table.

| ID | Description (proposed) | Research Support |
|----|------------------------|------------------|
| COT-01 | Operador monta cotacao com itens ligados a produto do Athos (busca) ou avulsos; nome editavel so na cotacao | D-07; Athos read search in `athos-orcamento.service.ts` (see Standard Stack) |
| COT-02 | Sistema sugere fornecedores que ja venderam o item (NF-e + Athos); operador confirma/edita | D-12; Athos `entrada`/`entrada_item`; `NotaEntrada` (see Supplier Suggestion) |
| COT-03 | Cadastro de fornecedor vem do Athos e e completado no sistema (WhatsApp, e-mail, observacao) sem escrita no Athos; fornecedor so-SEFAZ completavel | D-11; `FornecedorRegistro` proposal |
| COT-04 | Exporta CSV modelo por fornecedor com instrucoes e IDs estaveis; importa CSV preenchido com as regras do CSV da proposta | D-03, D-04; `importar-csv.ts` |
| COT-05 | Importacao gera tabela item x fornecedor em estado PENDENTE; so ACEITA entra na comparacao | D-06 |
| COT-06 | Ultimo preco pago = mais recente entre Athos e NF-e XML, com fornecedor; alerta quando cotado for mais caro | D-08, D-09; Last Price section |
| COT-07 | Casamento item NF-e -> produto Athos por EAN, depois memoria de codigo do fornecedor, depois manual; nunca casamento automatico por nome | D-10; Item Matching section |
| COT-08 | Envio da cotacao a cada fornecedor por Chatwoot (WhatsApp) e/ou e-mail, com lista e CSV anexo; registro de envio | D-13; Sending Flow section |
| COT-09 | Comparacao: total por fornecedor (com cobertura) e compra otimizada por item | D-14; Comparison section |
| COT-10 | Pedido de compra (PDF e mensagem) por fornecedor vencedor, enviado pelo mesmo canal; numero proprio | D-15; PO section |
| COT-11 | Concorrentes/sites por CSV como referencia de preco de venda, separados dos fornecedores | D-05, D-02 |
| COT-12 | Mesmo comportamento em papelaria e Box (so env difere); nenhum caminho do modulo escreve no Athos | D-01; Security (guard tests) |
</phase_requirements>

## Summary

The phase is mostly a composition of existing building blocks: the Proposta module (item model, `P-NNNN` numbering, CSV reader, Athos product search, PDF via `QuotesPdfStorageService`, Chatwoot attachment send), the `NotaEntrada` NF-e store (Phase 60), the Athos read-only SQL path, and the cobranca SMTP sender. Reuse is high. The genuinely new work is in three places.

1. **Athos purchase history.** No code reads Athos purchase tables today. The planning DDL dump shows `entrada` (header, with `xml text`), `entrada_item` (lines with `idproduto`, `valorunitario`, `unidade`), `fornecedor` and `fornecedor_juridico`/`fornecedor_fisico` (names and CNPJ/CPF), and `referencia_fornecedor_produto` (supplier product code to Athos product). All are granted `SELECT` to `usuario_leitura`. These must be confirmed on the `athos-teste` clone before the planner locks SQL. The clone is PostgreSQL 14, so it cannot prove 9.0 syntax compatibility; syntax must be linted separately.
2. **NF-e item prices.** `NotaEntrada` stores the full XML only when `xmlCompleto` is true. Resumo rows have no item lines. Item prices need a parser (regex, matching the project convention) and, for performance, a child table (`NotaEntradaItem`) populated at import time.
3. **Chatwoot outreach to suppliers.** The existing `ChatwootService` can send text and attachments to a known conversation, but cannot create a contact or conversation. The official API requires `inbox_id` for contacts and `source_id` for conversations. WhatsApp first contact outside the 24-hour window needs an approved template. The channel type (Cloud API vs. other) is an open question that decides the design.

**Primary recommendation:** Build a tracer slice first (one quote, two items, one supplier CSV round-trip, Athos-only last price, comparison, PO PDF with no sending). Then add NF-e items and matching, then sending (Chatwoot + e-mail), then competitor CSV and hardening. Keep all Athos access in `lerSomenteLeitura`, add a guard test that no Athos write path exists, and treat supplier WhatsApp sending as blocked on Open Question 1.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Quote CRUD, items, numbering (C-NNNN) | API / Backend | Database (app Postgres via Prisma) | Business rules and sequence live in NestJS services, like `propostas.service` |
| Athos product search and cost/price reads | API / Backend | Database (Athos, read-only) | Only the backend may hold Athos credentials; `lerSomenteLeitura` enforces read-only |
| Supplier suggestion and last-price merge | API / Backend | Database (both) | Merge spans two databases (Athos PG and app PG); must run in service code, not SQL |
| NF-e XML item parsing | API / Backend | Database (`NotaEntradaItem` cache) | Regex parser in `integrations/nfse`; cache avoids re-parsing XML per request |
| CSV export/import and validation | Browser (generate/read file) | API / Backend (authoritative validation) | Same pattern as the proposta: the frontend normalizes, the server decides rules |
| Review table, comparison view, PO preview | Browser / Client | API / Backend (totals computed server-side) | Totals and "winner" must be one source of truth |
| Chatwoot and e-mail sending | API / Backend | External (Chatwoot, SMTP) | Credentials in env; never in the browser |
| PO PDF rendering and storage | API / Backend | Object storage (MinIO via `QuotesPdfStorageService`) | Same puppeteer + MinIO path as the proposta |
| Competitor price reference | Browser / Client (CSV) | API / Backend (store only) | No scraping; the server just stores rows tied to a quote item |

## Project Constraints (from CLAUDE.md and memory)

Extracted from `/root/SistemaOrcamento/CLAUDE.md`, its memory index, and the user's global CLAUDE.md. The planner must verify plans against these.

- **Athos is PostgreSQL 9.0.5, 32-bit.** Use `pg_catalog` and avoid newer features. Source: `memory/athos_postgres_9_0_5.md`. The project's own note in `.planning/STATE.md` (quick task 260905-gxv row) says: "SQL compativel com Postgres 9.0.5 (sem FILTER/LATERAL/GROUPING SETS)".
- **Athos production is not read-only by grant.** `memory/athos_postgres_9_0_5.md` says `usuario_leitura` "tem INSERT em `orcamento`" and "Nunca rodar escrita de teste nele". Test writes go only to the local `athos-teste` clone.
- **Do not connect to production Athos from research or spikes.** Spikes use the clone at `127.0.0.1:5440` (`memory/athos_postgres_9_0_5.md`).
- **Route through `/propostas`-style allowlists.** The frontend proxy denies any route not in `apps/frontend/src/lib/propostas-rotas.ts` (header comment: "qualquer outro metodo ou formato continua sendo 404").
- **No AskUserQuestion.** Present questions as a numbered list in text and wait for the reply (`memory/feedback_askuserquestion.md`).
- **Do not edit code without an explicit request** (`memory/feedback_nao_mexer_codigo.md`). Planning and research only; no source edits.
- **Athos observacao must not carry special characters** (`->`, arrows, emojis). Applies if any future write to Athos is considered (out of scope here).
- **Backend Athos PATCH rule** (`idfuncionario: 1`, no `datavencimento` change): not applicable; no Athos writes in this phase.
- **Agent communication in English; user in Portuguese** (`memory/feedback_agentes_ingles.md`).
- **Do not read `.env` secrets.** Env names are cited from code only.
- **Use the `bom-custo-design` skill for UI** (`.claude/skills/bom-custo-design/SKILL.md`, present in repo) and the `AdminShell`/`pa-*` components.

## Verified Values (quoted verbatim; every discrete value used in this document)

Each row was opened with `Read` in this session unless marked [CITED]. Quotes are exact.

| Claim | Source (line) | Verbatim quote |
|-------|---------------|----------------|
| NotaEntrada `origem` allowed values | `apps/backend/prisma/schema.prisma:457` | `tipo: nfse \| nfe. origem: adn \| sefaz \| sefaz-hom` |
| NotaEntrada `xmlCompleto` default | `apps/backend/prisma/schema.prisma:472` | `  xmlCompleto       Boolean   @default(false)` |
| Homologation origin excluded from entrada routes | `apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts:12` | `const ORIGEM_HOMOLOGACAO = "sefaz-hom";` |
| NF-e origin per environment | `apps/backend/src/modules/integrations/nfse/nfe-distribuicao.util.ts:53-55` | `export function origemNfe(ambiente: AmbienteNfe): "sefaz" \| "sefaz-hom" {` / `return ambiente === "producao" ? "sefaz" : "sefaz-hom";` |
| Summary NF-e has no full XML | `apps/backend/src/modules/integrations/nfse/nfe-distribuicao.service.ts:318` | `xmlCompleto: false,` (inside the `resumo` create, line 317 `xml: null,`) |
| Full NF-e marks XML complete | `nfe-distribuicao.service.ts:347` and `:360` | `xmlCompleto: true,` [CITED: grep] |
| Upgrade resumo to completa | `nfe-distribuicao.service.ts:355` | `if (!existente.xmlCompleto) {` [CITED: grep] |
| Daily DFe job | `apps/backend/src/modules/integrations/nfse/dfe-receita.job.ts:24` | `@Cron("10 4 * * *", { name: "dfe-receita", timeZone: "America/Sao_Paulo" })` |
| CSV line limit | `apps/frontend/src/app/propostas/_shared/importar-csv.ts:7` | `export const LIMITE_LINHAS_CSV = 200;` |
| CSV character limit | `apps/frontend/src/app/propostas/_shared/importar-csv.ts:8` | `export const LIMITE_CARACTERES_CSV = 20000;` |
| CSV line-limit message | `importar-csv.ts:13` | `"O arquivo passa de 200 linhas. Divida o arquivo em partes menores."` |
| CSV decoding (UTF-8 strict, then cp1252) | `importar-csv.ts:27` and `:29` | `new TextDecoder("utf-8", { fatal: true }).decode(bytes);` / `new TextDecoder("windows-1252").decode(bytes);` |
| Chatwoot env names | `apps/backend/src/modules/integrations/chatwoot/chatwoot.service.ts:11-13` | `this.config.get<string>("CHATWOOT_BASE_URL");` / `this.config.get<string>("CHATWOOT_ACCOUNT_ID");` / `this.config.get<string>("CHATWOOT_API_TOKEN");` |
| Chatwoot inbox gate | `apps/backend/src/modules/integrations/chatwoot/chatwoot-automation.service.ts:90-91` | `export function inboxPermitido(inboxId: number \| undefined, permitidos: number[]): boolean {` / `return inboxId !== undefined && permitidos.includes(inboxId);` |
| Inbox gate used in resolved handler | `chatwoot-automation.service.ts:241` | `if (!inboxPermitido(inboxId, this.getInboxesPermitidos())) {` [CITED: grep/sed] |
| SMTP env names | `apps/backend/src/modules/cobranca/email-envio.service.ts:117-120` | `this.config.get<string>("SMTP_HOST")` / `"SMTP_PORT"` / `"SMTP_USER"` / `"SMTP_PASS"` |
| SMTP sender env | `email-envio.service.ts:281` | `from: this.config.get<string>("SMTP_FROM"),` [CITED: grep] |
| Proposta number prefix | `apps/backend/src/modules/propostas/propostas-numero.util.ts:7` | `const PREFIXO = "P-";` |
| Route allowlist default | `apps/frontend/src/lib/propostas-rotas.ts:16` | `... qualquer outro metodo ou formato continua sendo 404.` |
| Athos read-only wrapper steps | `apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts:1098-1113` | `this.assertHostPermitido();` (1099), `await client.query("BEGIN");` (1109), `await client.query(SQL_SOMENTE_LEITURA);` (1110), `await client.query("ROLLBACK");` (1113) |
| Athos product select columns | `athos-orcamento.service.ts:303-308` | `precovendaproduto(p.idproduto) AS preco, estanapromocao(p.idproduto) AS empromocao,` / `p.valorcustounitario` |
| PDF template families | `apps/backend/prisma/schema.prisma:515-518` | `enum PdfTemplateFamilia {` / `ORCAMENTO` / `PROPOSTA` / `}` |
| Athos PG version and syntax rule | `.planning/STATE.md` (quick task row 260905-gxv) | "SQL compativel com Postgres 9.0.5 (sem FILTER/LATERAL/GROUPING SETS)" |
| Athos clone endpoint (memory, loaded in context) | `memory/athos_postgres_9_0_5.md` | "clone local `athos-teste` (Docker, `127.0.0.1:5440`, ... PG14)" [CITED] |
| NF-e fixture item literal | `apps/backend/src/modules/integrations/nfse/__fixtures__/nfe-573.xml` | `<cEAN>SEM GTIN</cEAN>` (every item; 5 `<det>` blocks) and `<vUnCom>43.2100000000</vUnCom>` |
| NF-e fixture provenance | same file | An outbound NF-e issued by the company to a third party. Its structure is useful; its customer data must not be copied into new fixtures. |

## Standard Stack

### Core (reuse; no new npm packages recommended)

| Library / Module | Version | Purpose | Why Standard |
|------------------|---------|---------|--------------|
| NestJS + class-validator DTOs | repo version | Controllers, DTO validation, guards | Existing pattern in `propostas.controller.ts` and `dto/propostas.dto.ts` |
| Prisma (app Postgres) | repo version (Prisma 5.22 per task context) | Quote, item, supplier, response, import, PO tables | Existing ORM; `Proposta` and `NotaEntrada` models are precedents |
| `AthosOrcamentoService.buscarProdutosProposta` | repo | Athos product search for item linking (read-only) | Same search the proposta uses (`athos-orcamento.service.ts`, function at line 1207 per grep) |
| `AthosOrcamentoService.lerSomenteLeitura` (private) | repo | Read-only transaction wrapper with host guard and statement timeout | Required for every new Athos query (see Pitfall 1) |
| `importar-csv.ts` (frontend `_shared`) | repo | CSV decode (UTF-8 then Windows-1252), tokenizer, limits | Reuse the rules; extract pure core if the backend must validate (see Architecture) |
| `propostas-numero.util.ts` | repo | `P-NNNN` formatting and parsing | Copy the pattern for `C-NNNN` (quote) and `PC-NNNN` (purchase order) |
| `NotaEntrada` (Phase 60) | repo | NF-e received, `xml`, `xmlCompleto`, `emitenteDocumento`, `dataEmissao` | Source of the second last-price channel and supplier suggestion |
| `ChatwootService` | repo | `searchContact`, `sendOutgoingMessage`, `sendAttachment`, `getConversation` | Reuse for existing conversations; add create contact/conversation (new) |
| `EmailEnvioService` transport pattern (nodemailer) | repo | SMTP via `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Reuse the transport; do not reuse the boleto-specific send code |
| `QuotesPdfStorageService` | repo | `renderHtmlFromSource`, `renderPdfMultipagina` (puppeteer), `armazenarPdf` (MinIO) | Same PDF path as the proposta; PO template as a Handlebars source |
| `pdf-templates` (`PdfTemplatesService`) | repo | Handlebars template store with families `ORCAMENTO` and `PROPOSTA` | Discretion item in CONTEXT; see PO section for the family question |
| `axios` | repo | Chatwoot HTTP calls | Existing usage in `chatwoot.service.ts` |
| `xml-crypto`, `pdf-lib` | repo | Already used (signature, PAdES) | Not needed for this phase |

### Supporting

| Library / Module | Version | Purpose | When to Use |
|------------------|---------|---------|-------------|
| `decodificarBytes` (from `importar-csv.ts`) | repo | Decode bytes to text with BOM strip | Every CSV import |
| `interpretarCsvItens` pattern | repo | Header detection, row line numbers, error messages | Template for supplier and competitor CSV parsers |
| `sanitizar` in `chatwoot.service.ts` `sendAttachment` | repo | Sanitizes file names in multipart header (T-54-06) | Always, for CSV attachments |
| Jest (`testRegex: .*\.test\.ts$`) | repo | Backend unit and integration tests | Validation Architecture |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Regex NF-e parser | An XML library (`fast-xml-parser`, `xml2js`) | Project convention is regex with no XML library (`nfe-distribuicao.util.ts`). A new dependency needs a legitimacy audit and changes the security surface. Keep regex, scoped per `<det>` block. |
| Parse XML on every request | `NotaEntradaItem` child table filled at import | Table is recommended: indexable by EAN and `cProd`, and avoids re-parsing up to 5 MB per note (`LIMITE_DOCZIP_BYTES`). |
| New PDF family `PEDIDO_COMPRA` in `PdfTemplateFamilia` | Code-owned Handlebars source for the PO | New enum value changes the shared template table and needs a migration. A code-owned source keeps `ORCAMENTO`/`PROPOSTA` active-template rules untouched. See PO section. |
| Chatwoot for suppliers | Official WhatsApp Cloud API direct | Out of scope for this codebase unless the channel is already Cloud API; see Open Question 1. |

**Installation:** None required. No new npm packages recommended.

**Version verification:** Not applicable (no new packages). Existing versions are the repo's `package.json` pins.

## Package Legitimacy Audit

No external packages are proposed for this phase, so the legitimacy gate has nothing to check. If the planner adds any package (for example an XML parser or a CSV library), run `gsd_run query package-legitimacy check --ecosystem npm <pkg>` before adding it and add a `checkpoint:human-verify` task.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| (none proposed) | - | - | - | - | - | - |

## Architecture Patterns

### System Architecture Diagram

```
 [Operator: /cotacoes UI]
        |  1. monta itens: busca Athos (read-only) OU item avulso
        v
 [Cotacao + CotacaoItem]  --(D-12 sugestao)--> [NotaEntradaItem + NotaEntrada]  (app PG, origem=sefaz)
        |                                  \--> [entrada, entrada_item, referencia_fornecedor_produto,
        |                                        fornecedor_juridico]               (Athos PG, SELECT only)
        |  2. export CSV modelo por fornecedor (IDs estaveis)
        v
 [CSV -> IA externa (fora do sistema)] --> resposta do fornecedor
        |
        |  3. import CSV preenchido (valida linha a linha, mesma regra da proposta)
        v
 [CotacaoResposta  situacao=PENDENTE] --(operador aceita)--> [ACEITA]
        |
        |--(D-08/D-09)--> ultimo preco pago: max(data) de Athos e NF-e  -> alerta se cotado > ultimo
        |--(D-14)-------> comparacao: total por fornecedor + otimizada por item (so ACEITA)
        |
        |  4. envio (decisao do operador, por fornecedor, com pausa humana)
        v
 [Chatwoot inbox de fornecedores (WhatsApp)]   [SMTP (nodemailer)]   (CSV + lista anexos)
        |
        |  5. pedido de compra por fornecedor vencedor
        v
 [PDF PO via QuotesPdfStorageService (puppeteer) -> MinIO] --> envio pelo mesmo canal
 X  NENHUM caminho escreve no Athos (guard test)
```

### Recommended Project Structure

```
apps/backend/src/modules/cotacoes/                 # new module (name is a proposal)
├── cotacoes.module.ts
├── cotacoes.controller.ts                         # routes: /cotacoes/...
├── cotacoes.service.ts                            # CRUD, status transitions, numbering
├── dto/cotacoes.dto.ts                            # class-validator DTOs
├── cotacao-csv.util.ts                            # pure: export/import rules (no Nest)
├── cotacao-ultimo-preco.util.ts                   # pure: merge Athos + NF-e, pick most recent
├── cotacao-casamento.util.ts                      # pure: EAN normalization, match ladder
├── cotacao-comparacao.util.ts                     # pure: totals in integer centavos
├── cotacao-sugestao.service.ts                    # supplier suggestion (two sources)
├── cotacao-envio.service.ts                       # Chatwoot + SMTP sending, pacing, log
├── cotacao-pedido-pdf.service.ts                  # PO PDF via QuotesPdfStorageService
└── __fixtures__/                                  # synthetic NF-e purchase XML, CSV samples

apps/backend/src/modules/integrations/athos/
└── athos-compras.service.ts                       # NEW read-only: entrada, entrada_item, fornecedor_*

apps/backend/src/modules/integrations/nfse/
└── nfe-item-parser.util.ts                        # NEW pure: det/prod extraction (regex)

apps/frontend/src/app/cotacoes/                    # pages (name is a proposal)
apps/frontend/src/app/api/cotacoes/[[...path]]/route.ts   # proxy, like propostas
apps/frontend/src/lib/cotacoes-rotas.ts            # allowlist (like propostas-rotas.ts)
apps/frontend/scripts/checar-cotacao-csv.mjs       # type-stripping check (like checar-csv-itens.mjs)
```

### Pattern 1: Athos read-only query (mandatory wrapper)

**What:** Every Athos query runs inside `lerSomenteLeitura`, which asserts the host, runs `BEGIN`, sets read-only, sets a statement timeout, runs the query, and `ROLLBACK`s.
**When to use:** All new Athos reads (suppliers, purchases, cost, references).
**Example:**
```typescript
// Source: apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts:1098-1113
//   private async lerSomenteLeitura<T>(leitura: (client: PoolClient) => Promise<T>): Promise<T> {
//     this.assertHostPermitido();
//     ... await client.query("BEGIN"); await client.query(SQL_SOMENTE_LEITURA);
//     await client.query(SQL_STATEMENT_TIMEOUT); const resultado = await leitura(client);
//     await client.query("ROLLBACK");
// Proposed use (ASSUMED shape; reuse the same private helper by making a sibling service call it):
const linhas = await this.lerSomenteLeitura(async (client) => {
  const r = await client.query<Record<string, unknown>>(SQL_ULTIMO_PRECO_ATHOS, [idsProduto]);
  return r.rows;
});
```

### Pattern 2: CSV in, two-step validation (same as Proposta)

**What:** The frontend decodes and tokenizes the file and emits a neutral row list; the server applies all business rules, returns per-line errors, and stores a review table.
**When to use:** Supplier reply import and competitor import.
**Note:** `interpretarCsvItens` returns `linhasOrigem` (line numbers) so errors can point to the original line. Keep that contract.

### Pattern 3: Stable identifiers in the CSV (D-04)

**What:** Each quote item gets a short code `I01`, `I02`... and each supplier gets `F01`, `F02`... Both are unique inside the quote. The quote code `C-0007` (from `P-NNNN` style numbering) scopes them globally.
**Why:** The external AI may reorder rows or change descriptions. The importer keys on `(cotacao, fornecedor, item)`, never on text.

### Pattern 4: Review table gate (D-06)

**What:** Imported values land as `CotacaoResposta.situacao = PENDENTE`. Only `ACEITA` rows feed the comparison, the last-price alert, and the PO. The operator can edit price, accept, or discard per row.

### Anti-Patterns to Avoid

- **Matching NF-e items to Athos by name (`xProd ILIKE`) automatically.** False positives are likely (e.g., `FITA DP FCE MASSA 19X2 ACRILICA TODAS` appears twice with different prices in the fixture). Name search is a suggestion only.
- **Using `produto.valorcustounitario` as "last paid".** It is the cadastro cost, not a purchase. It may be shown as a secondary label "custo cadastrado" only.
- **Comparing prices across different units.** `entrada_item.unidade` is `character varying(2)` in the DDL, and NF-e `uCom` can be `CX` while the quote unit is `UN`. Show the unit beside every price; suppress the price-alert when units differ.
- **Parsing XML with a global `tag()` for item fields.** The existing `tag()` in `nfe-distribuicao.util.ts` returns the first match in the whole document. Item fields must be read per `<det>` block.
- **Writing Athos "cache" tables.** Use app tables (`FornecedorRegistro`, `ProdutoFornecedorReferencia`) for memory and completion.

## Data Model (proposal; all names are [ASSUMED] until the planner decides)

```prisma
// Design proposal. Names follow Proposta/PropostaItem conventions.
enum CotacaoStatus {
  RASCUNHO
  ENVIADA
  EM_RESPOSTA
  COMPARADA
  PEDIDO_GERADO
  CANCELADA
}

model Cotacao {
  id            String         @id @default(uuid())
  numeroCotacao Int?           @unique     // Cotacao_numeroCotacao_seq, assigned on creation (stable CSV ids)
  status        CotacaoStatus  @default(RASCUNHO)
  observacao    String?        @db.Text
  criadoEm      DateTime       @default(now())
  atualizadoEm  DateTime       @updatedAt
  itens         CotacaoItem[]
  fornecedores  CotacaoFornecedor[]
  pedidos       PedidoCompra[]
}

model CotacaoItem {
  id              String   @id @default(uuid())
  cotacaoId       String
  codigo          String                    // "I01" (stable in the CSV)
  idprodutoAthos  Int?                      // null = item avulso
  nome            String                    // editable only in the quote (D-07)
  unidade         String?
  quantidade      Decimal  @db.Decimal(12, 3)
  codigoBarra     String?                   // from Athos codigobarra1 or NF-e cEAN, digits only
  // Last price is computed on read (D-08), not stored, so it cannot go stale.
  @@unique([cotacaoId, codigo])
}

model CotacaoFornecedor {
  id                   String   @id @default(uuid())
  cotacaoId            String
  codigo               String                // "F01"
  idfornecedorAthos    Int?                  // null = supplier only known from SEFAZ
  cnpjCpf              String?               // digits; alphanumeric CNPJ possible from 07/2026 (see Pitfall 7)
  nome                 String
  whatsapp             String?
  email                String?
  observacao           String?
  enviadoEm            DateTime?
  canalEnvio           String?               // "chatwoot" | "email"
  chatwootConversationId Int?
  @@unique([cotacaoId, codigo])
}

model CotacaoResposta {                       // one row per item x supplier
  id                   String   @id @default(uuid())
  cotacaoItemId        String
  cotacaoFornecedorId  String
  precoUnitario        Decimal? @db.Decimal(12, 4)
  prazoDias            Int?
  observacao           String?
  situacao             String                // PENDENTE | ACEITA | DESCARTADA
  importacaoId         String?
  @@unique([cotacaoItemId, cotacaoFornecedorId])
}

model CotacaoImportacao {                    // audit of each import (D-06)
  id          String   @id @default(uuid())
  cotacaoId   String
  tipo        String                         // "fornecedor" | "concorrente"
  arquivoNome String
  sha256      String
  linhasLidas Int
  linhasAceitas Int
  erros       Json
  criadoEm    DateTime @default(now())
}

model PrecoReferenciaConcorrente {           // D-05: sale-price reference only
  id          String   @id @default(uuid())
  cotacaoItemId String
  fonte       String                         // kalunga | mercadolivre | amazon | outro
  preco       Decimal  @db.Decimal(12, 4)
  url         String?                        // only http/https accepted (Pitfall 10)
  dataConsulta DateTime?
}

model FornecedorRegistro {                   // D-11: completion on top of Athos supplier data
  id                Int      @id @default(autoincrement())
  idfornecedorAthos Int?     @unique
  cnpjCpf           String?  @unique
  nome              String
  whatsapp          String?
  email             String?
  observacao        String?
  atualizadoEm      DateTime @updatedAt
}

model ProdutoFornecedorReferencia {          // memory of operator confirmations (never written to Athos)
  id               String   @id @default(uuid())
  cnpjCpf          String
  codigoFornecedor String                    // NF-e cProd
  idprodutoAthos   Int
  criadoEm         DateTime @default(now())
  @@unique([cnpjCpf, codigoFornecedor])
}

model NotaEntradaItem {                       // parsed once at import (see Pattern/Alternatives)
  id              Int      @id @default(autoincrement())
  notaEntradaId   Int
  nItem           Int
  cProd           String
  cEAN            String?
  cEANTrib        String?
  xProd           String
  ncm             String?
  cfop            String?
  uCom            String
  qCom            Decimal  @db.Decimal(16, 4)
  vUnCom          Decimal  @db.Decimal(20, 10)
  vProd           Decimal  @db.Decimal(12, 2)
  vDesc           Decimal? @db.Decimal(12, 2)
  idprodutoAthos  Int?
  @@unique([notaEntradaId, nItem])
  @@index([cEAN])
  @@index([cProd])
}

model PedidoCompra {
  id                   String   @id @default(uuid())
  cotacaoId            String
  cotacaoFornecedorId  String
  numeroPedido         Int?     @unique     // PC-NNNN from its own sequence
  total                Decimal  @db.Decimal(12, 2)
  pdfObjectName        String?
  enviadoEm            DateTime?
  canalEnvio           String?
  criadoEm             DateTime @default(now())
}
```

Notes on the model:
- `NotaEntrada` (existing) already has `emitenteDocumento` and `dataEmissao` (see Verified Values). The `NotaEntradaItem` child table is the recommended place for item-level data.
- Sequences follow the Proposta pattern (`Proposta_numeroProposta_seq`, cited in `apps/backend/prisma/migrations/20261128140000_add_proposta_numero_lote/migration.sql:12`). Format `C-NNNN` (quote) and `PC-NNNN` (purchase order) reuse `formatarNumeroProposta` logic.
- Do not reuse the `P-` prefix for quotes; `parseNumeroProposta` only accepts `P-`.

## Athos Purchase and Supplier Schema (cited from planning DDL dump; live confirmation required)

Source: `.planning/Discussão de Fase - Contas a Receber.md`, a JSON dump of Athos DDL. Line numbers below are from that file. Status: [CITED], not live-verified. Every table below has `GRANT SELECT ... TO usuario_leitura` in the dump.

| Table | Key columns used | Dump line | Notes |
|-------|------------------|-----------|-------|
| `entrada` | `identrada` (PK), `idfornecedor`, `numeronota`, `serie`, `modelo`, `nfechaveacesso`, `dataentrada` (dmdata), `dataemissao` (dmdata), `status` (boolean), `cancelada` (boolean), `cfop`, `impostovalortotalnota`, `xml` (text), `caminhoxml`, `obs` | 1306 | `xml text` exists: the Athos purchase XML can also be parsed. `status` meaning unknown. |
| `entrada_item` | `identradaitem` (PK), `identrada`, `idproduto` (integer), `referencia` (descricao_curta), `descricaoproduto`, `ncm`, `quantidade`, `valorunitario` (monetario), `valortotal`, `valordesconto`, `unidade` (varchar(2)), `cfop`, `sequenciaitem` | 1318 | `unidade` is only 2 characters. |
| `fornecedor` | `idfornecedor` (PK), `statusfornecedor` (boolean), `emailfornecedor`, `site`, `telefoneempresa`, `dddtelefoneempresa`, `observacao`, `idgrupofornecedor` | 1375 | No name column. A trigger `tg_alterarfornecedor` exists (irrelevant: no writes). |
| `fornecedor_juridico` | `idfornecedor`, `idfornecedorjuridico`, `razaosocial`, `nomefantasia`, `cnpj` (cnpj domain), `ie` | 1390 | PK is `(idfornecedor, idfornecedorjuridico)`: may return multiple rows per supplier; de-duplicate in joins. |
| `fornecedor_fisico` | `idfornecedor`, `nome`, `cpf` (cpf domain) | 1384 | Individual suppliers (CPF). |
| `referencia_fornecedor_produto` | `idreferenciafornecedorproduto` (PK), `idfornecedor`, `idproduto`, `referencia`, `descricaoproduto` | 1795 | Supplier code to Athos product. No UNIQUE on `(idfornecedor, referencia)`. |
| `pedido_fornecedor` / `item_pedido_fornecedor` | `datapedido`, `idfornecedor`, `totalpedido` / `idproduto`, `precocompra`, `qtdcomprada` | 1672 / 1483 | Purchase orders with price. Optional third price source; not in D-08. |
| `produto` | `idfornecedor`, `codigobarra1`, `codigobarra2`, `valorcustounitario`, `custorealunitario`, `dataultimaentrada` | `apps/backend/src/modules/integrations/athos/produto.types.ts` (read via cat) | `valorcustounitario` is the cadastro cost, not a purchase. |

Verified in-repo SQL that already reads Athos produto: `SQL_PROPOSTA_PRODUTOS_SELECT` at `apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts:303-311` selects `precovendaproduto(p.idproduto) AS preco`, `estanapromocao(p.idproduto) AS empromocao`, `pu.sigla AS unidade`, and `p.valorcustounitario`, and filters `p.statusproduto = true`.

## Item Matching Strategy (D-10)

For each NF-e item (`<det nItem="N">`):

1. **EAN.** Accept `cEAN` (then `cEANTrib`) only if it is all digits and 8, 12, 13 or 14 characters long. Reject the literal `SEM GTIN` and empty values (Verified: the NF-e fixture uses `SEM GTIN` in every item; see Verified Values). If accepted, look up Athos `produto` where `codigobarra1 = :ean OR codigobarra2 = :ean`, restricted to `statusproduto = true`. Exactly one hit: auto-match (reason `ean`). Two or more hits: ambiguous, go to manual. Zero hits: go to step 2.
2. **Supplier code memory.** Resolve supplier CNPJ to `idfornecedor` (Athos `fornecedor_juridico.cnpj`), then find `idproduto` in `referencia_fornecedor_produto` where `referencia = cProd`. Then check the app table `ProdutoFornecedorReferencia(cnpjCpf, codigoFornecedor = cProd)` (operator confirmations). Also check Athos `entrada_item.idproduto` from earlier purchases by the same supplier with `referencia = cProd`. Each hit is a suggestion until the operator confirms, then it is stored in `ProdutoFornecedorReferencia`.
3. **Manual.** Use the existing Athos search (`buscarProdutosProposta`, which matches description, reference, and `codigobarra1` with ILIKE) or keep the item as ad-hoc (avulso). Never match automatically by name.

Pitfalls specific to matching: see Pitfalls 6, 7, and 8.

## Supplier Suggestion (D-12)

Candidates for item `X` (Athos product id) come from:
- Athos: `entrada_item` joined to `entrada` on `identrada`, where `idproduto = X` and `cancelada` is not true; supplier from `entrada.idfornecedor`. Also `produto.idfornecedor` as "fornecedor cadastrado" (weak signal).
- App: `NotaEntradaItem` joined to `NotaEntrada`, where `idprodutoAthos = X`, `tipo = 'nfe'`, `origem = 'sefaz'`, `canceladaEm` null, `xmlCompleto = true`; supplier from `emitenteDocumento`/`emitenteNome`.

Merge key: CNPJ digits (Athos `fornecedor_juridico.cnpj` to NotaEntrada `emitenteDocumento`). Rank by most recent purchase, then count of purchases. Show each suggestion with its source ("Athos" or "NF-e") and date. The operator confirms or edits (D-12). Dedupe by NF-e chave (`entrada.nfechaveacesso` to `NotaEntrada.chaveAcesso`): the same purchase may exist in both systems.

## Last Price Computation (D-08, D-09)

Two candidate rows per item, then pick the most recent:

- **Athos:** latest `entrada_item.valorunitario` for `idproduto = X`, joined to `entrada`, ordered by `entrada.dataemissao DESC, entrada.identrada DESC`, excluding cancelled. Use a window function (`row_number() OVER (PARTITION BY ei.idproduto ORDER BY ...)`) rather than `DISTINCT ON` or `LATERAL` (LATERAL is not supported on 9.0; see Pitfall 1). Athos `dataemissao` is `dmdata`; cast carefully and compare by calendar day in America/Sao_Paulo.
- **NF-e:** latest `NotaEntradaItem.vUnCom` for the item (matched via Athos id, EAN, or memory), joined to `NotaEntrada` with the filters in Supplier Suggestion. Compare `dataEmissao` (which is `dhEmi` with timezone) by calendar day in America/Sao_Paulo.

Rules:
- Most recent by calendar day wins. A tie is a planner decision (see Open Question 5).
- Show the supplier name and date with the price and unit.
- Alert (D-09) when `precoCotado > ultimoPreco` and units are equal. Units differ: show the price, no alert.
- Do not use `valorcustounitario` or `custorealunitario` as "last paid".
- Fallback when Box has no NF-e data: Athos only, label "somente Athos".

## Comparison (D-14)

- Use integer arithmetic. Prices have up to 4 decimals (`Decimal(12,4)`), quantities 3 decimals. Multiply in scaled BigInt (for example, price in 1e-4 units times quantity in 1e-3 units), then round to centavos only for display. This mirrors the BigInt approach stated for the Proposta margin (`P56-M1`, `.planning/REQUIREMENTS.md`).
- **Total per supplier** = sum over ACEITA rows of `quantidade * precoUnitario`, plus coverage = priced items / total items.
- **Optimized per item** = cheapest ACEITA price per item (tie: shorter `prazoDias`, then supplier code).
- **Optimized total** = sum of the per-item minima.
- Totals across suppliers with different coverage are not comparable. Mark them "nao comparavel" unless coverage is complete, and show the optimized total as the decision aid.

## PO (Purchase Order) Generation (D-15, Claude's Discretion)

- **Content:** per winning supplier, items awarded, quantities, unit prices, totals, delivery days, and the buyer's identity from env `EMPRESA_*` (the Proposta uses these; see `PdfSnapshotProposta` and `propostas-pdf.service.ts`). Supplier identity from `CotacaoFornecedor`. Payment terms and delivery are operator inputs (see Open Question 6).
- **Rendering:** `QuotesPdfStorageService.renderHtmlFromSource(source, context)` (line 318) then `renderPdfMultipagina(html, { rodape })` (line 334, puppeteer), stored with `armazenarPdf(objectName, buffer)` (line 381, MinIO).
- **Template family:** The Discretion item says "via `pdf-templates`". The `PdfTemplateFamilia` enum has only `ORCAMENTO` and `PROPOSTA` (Verified: `schema.prisma` lines 515-518). Adding `PEDIDO_COMPRA` needs a migration. On PostgreSQL before 12, `ALTER TYPE ... ADD VALUE` cannot run inside a transaction block [ASSUMED]. Recommended for phase 1: a code-owned Handlebars source for the PO, rendered by the same storage service, with no change to the shared template table. Revisit once the PO layout is approved.
- **Numbering:** `PC-NNNN` from its own sequence, assigned when the PO is generated (mirrors `P56-G2`).
- **Message:** a plain-text summary for WhatsApp/e-mail alongside the PDF. No Athos write.

## Sending Flow (D-13)

**Chatwoot (WhatsApp):**
1. Resolve contact: existing `ChatwootService.searchContact(query)` (line 10). If none, create one: `POST /api/v1/accounts/{account_id}/contacts` with `inbox_id` (required) and `phone_number`, `name` (optional) [CITED: developers.chatwoot.com contacts create].
2. Resolve conversation: `POST /api/v1/accounts/{account_id}/conversations` requires `source_id` (required), with optional `inbox_id`, `contact_id`, and an optional `message` object that may carry `template_params` for WhatsApp [CITED: developers.chatwoot.com conversations create]. Exact `source_id` semantics for a WhatsApp inbox are unconfirmed (see Assumptions A1).
3. Send text: existing `sendOutgoingMessage(conversationId, message)` (line 60). Send CSV: existing `sendAttachment(conversationId, buffer, fileName, contentType, opts)` (line 278), which uses `attachments[]` multipart [CITED: developers.chatwoot.com messages create].
4. Outside the 24-hour customer-service window, WhatsApp accepts only approved template messages [CITED: Meta WhatsApp Cloud API send-messages doc, via search result]. First contact with a supplier who has not written in 24 hours therefore needs a template, which in Chatwoot goes through `message.template_params`.
5. Use a dedicated supplier inbox that is not in the automation's permitted inbox list. `inboxPermitido` (`chatwoot-automation.service.ts:90-91`) gates the CSAT/closing automation (`:241`). Otherwise a resolved supplier conversation could trigger customer messages.

**E-mail:** nodemailer transport from the SMTP env names (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` for sender). Attach the CSV model and, for POs, the PDF. Do not add the boleto tracking pixel or confirmation links (those are cobranca-specific).

**Pacing and idempotency:** Send one supplier at a time with a randomized human-like delay (see Pitfall 9). Record `enviadoEm`, `canalEnvio`, and `chatwootConversationId` per supplier. Block a second send without explicit confirmation.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| CSV decoding (BOM, Windows-1252) | A new decoder | `decodificarBytes` (`importar-csv.ts`, line 24) | Already handles UTF-8 with fatal flag and cp1252 fallback |
| CSV tokenizing (quotes, CRLF) | A new tokenizer | `tokenizar` / `detectarSeparador` (not exported; export or extract) | RFC 4180 single-pass tokenizer already tested |
| Product search on Athos | New SQL | `buscarProdutosProposta` | Matches description, reference, and barcode; read-only |
| `C-NNNN` / `PC-NNNN` formatting | New formatter | Copy `propostas-numero.util.ts` pattern | Parse and format rules already tested |
| PDF rendering | New renderer | `QuotesPdfStorageService.renderHtmlFromSource` + `renderPdfMultipagina` | Same puppeteer and MinIO path as proposta |
| SMTP transport | New mailer | nodemailer via existing `SMTP_*` env | Credentials already configured per deploy |
| Chatwoot HTTP | New client | `ChatwootService` (add two methods) | Keeps `CHATWOOT_*` env handling in one place |
| XML parsing | `fast-xml-parser` or similar | Regex per `<det>` block, as in `nfe-distribuicao.util.ts` | Project convention; no XML parser dependency; no entity expansion risk |
| Human pacing | New timer logic | Existing delay approach from Phase 51 (`atraso aleatorio humano`, see `chatwoot-automation.service.ts`) | Already tuned for WhatsApp |
| GTIN validation | Full GS1 check-digit verifier | Length and digit rules (Item Matching) | The SEFAZ CCG check (rejection 890) is the authority, not us; a valid-format GTIN may still not match Athos |

**Key insight:** Most of this phase is orchestration of existing modules. The custom code is the matching ladder, the last-price merge, the comparison math, and the Chatwoot create calls.

## Common Pitfalls

### Pitfall 1: Athos is PostgreSQL 9.0.5, and the clone is not
**What goes wrong:** SQL that runs on the `athos-teste` clone (PG 14) fails on production Athos (PG 9.0.5), or the reverse.
**Why it happens:** The clone is PG 14 (`memory/athos_postgres_9_0_5.md`: "clone local `athos-teste` (Docker, `127.0.0.1:5440`, ... PG14)"), so it accepts `LATERAL`, `FILTER`, and newer functions.
**How to avoid:** No `LATERAL`, `FILTER`, `jsonb`, `GROUPING SETS`, or `pg_sequence_last_value()`. Use window functions and plain joins. Add a lint test that scans new Athos SQL for these tokens. Verified project note: `.planning/STATE.md` quick task 260905-gxv: "SQL compativel com Postgres 9.0.5 (sem FILTER/LATERAL/GROUPING SETS)". [ASSUMED: window functions and `DISTINCT ON` exist in 9.0; planner should confirm against 9.0 docs or avoid `DISTINCT ON`.]
**Warning signs:** Clone tests pass, production query errors with a syntax error.

### Pitfall 2: `usuario_leitura` can write `orcamento`
**What goes wrong:** Trusting the DB grant as the write guard. The memory note says `usuario_leitura` "tem INSERT em `orcamento`".
**How to avoid:** Code-level guard: a test that asserts no `INSERT`, `UPDATE`, or `DELETE` appears in `athos-compras.service.ts` and that every Athos call goes through `lerSomenteLeitura`.

### Pitfall 3: Summary NF-e rows have no items
**What goes wrong:** Last-price or suggestion silently ignores most NF-e purchases.
**Why it happens:** `resumo` rows are stored with `xmlCompleto: false` and `xml: null` (Verified: `nfe-distribuicao.service.ts:318`). Full XML arrives only after ciência (see Pitfall 4).
**How to avoid:** Report coverage: "N notas com itens de M no total". Never infer price from `valorTotal` on a summary.

### Pitfall 4: Freshness is daily, and ciência is irreversible
**What goes wrong:** Operator expects a purchase from today to appear in last price.
**Why it happens:** The NF-e distribution job runs once a day at 04:10 America/Sao_Paulo (Verified: `dfe-receita.job.ts:24`, `@Cron("10 4 * * *", { name: "dfe-receita", timeZone: "America/Sao_Paulo" })`). Automatic ciência is registered for summaries (`nfe-manifestacao.service.ts`, Phase 60-10), and ciência cannot be undone.
**How to avoid:** Show "NF-e sincronizada em" date. Do not add new ciência triggers in this phase.

### Pitfall 5: `SEM GTIN` is a literal, not a barcode
**What goes wrong:** All items of a purchase match the same Athos product, or a `SEM GTIN` item matches nothing and is shown as "EAN".
**How to avoid:** Reject `SEM GTIN` before any lookup. Verified in fixture: every `cEAN` and `cEANTrib` in `nfe-573.xml` is `SEM GTIN`. The literal is documented by SEFAZ NT 2017.001 for products without GTIN [CITED: gs1br NT 2017.001 via search snippet; MEDIUM].

### Pitfall 6: Multiple Athos products share one barcode
**What goes wrong:** `codigobarra1` or `codigobarra2` equal the NF-e EAN on two active products.
**How to avoid:** Ambiguous = manual. Never pick the first row. Test with two products sharing a barcode.

### Pitfall 7: Alphanumeric CNPJ
**What goes wrong:** Supplier CNPJ from NF-e no longer matches Athos `cnpj`.
**Why it happens:** `documentoDe` accepts `[A-Z0-9]{12}\d{2}` for CNPJ since 07/2026 (Verified: `nfe-distribuicao.util.ts` ~lines 230-234, comment mentions NT 2014.002 v1.40 and the chave rule at line 223-227). Athos `cnpj` domain format is unknown.
**How to avoid:** Compare normalized strings and keep the NF-e value unchanged; treat a non-match as "fornecedor nao vinculado" rather than an error. [ASSUMED: Athos stores digits only.]

### Pitfall 8: Units and decimals in NF-e and Athos
**What goes wrong:** Comparing a per-box price with a per-unit quote, or misreading XML price precision.
**How to avoid:** `vUnCom` is per `uCom`; it has 10 decimals in the fixture (`43.2100000000`, Verified). Compare unit codes exactly; no alert when they differ. `entrada_item.unidade` is `varchar(2)` (DDL).

### Pitfall 9: WhatsApp ban and template window
**What goes wrong:** Mass sending from a personal-style WhatsApp channel gets the number banned, or free-form messages to new suppliers fail with an expired window.
**Why it happens:** Project already worries about WhatsApp ban risk (Phase 49 note in `.planning/STATE.md`: "mudança em massa sem risco de ban no WhatsApp"). Meta: outside the window only templates [CITED].
**How to avoid:** Pacing with random delay, max N suppliers per batch (planner decides N), explicit operator confirmation, and a template path. Depends on Open Question 1.

### Pitfall 10: Competitor URLs
**What goes wrong:** A `javascript:` URL in the competitor CSV is rendered as a link in the UI.
**How to avoid:** Accept only `http://` and `https://`; store the rest as text without a link.

### Pitfall 11: CSV formula injection in exports
**What goes wrong:** A supplier name or observation starting with `=`, `+`, `-`, or `@` runs as a formula when the CSV is opened in a spreadsheet.
**How to avoid:** Prefix such cells with a single quote or a tab, per OWASP guidance; OWASP notes the tab approach can leave a visible character after re-save [CITED: community.owasp.org/attacks/CSV_Injection]. Apply to every export cell from user or Athos data.

### Pitfall 12: Price decimal ambiguity in imported CSV
**What goes wrong:** `1.250` read as 1.25 (instead of 1250), or `12.50` read with a comma rule.
**Why it happens:** The Proposta reader only normalizes quantity. Its rule is "1.234,56" becomes "1234,56" and "1.000" without a comma is left as is for the server to flag ([CITED: `importar-csv.ts`, `normalizarQuantidade`, read via cat]).
**How to avoid:** Define one price grammar. Accept `12,50`, `1234,50`, `1.234,50`, and `12.50`. Reject `1.250` (a dot followed by exactly three digits and no comma) with an error message that asks for `1250,00` or `1250.00`. Test each form.

### Pitfall 13: Re-imports and duplicate rows
**What goes wrong:** The AI returns two rows for the same `(cotacao, fornecedor, item)`.
**How to avoid:** Reject duplicates in the same file (both lines flagged). Re-importing the same file creates a new `CotacaoImportacao` with the same `sha256`; the review table keeps the latest accepted value per key.

### Pitfall 14: Partial coverage makes totals misleading
**What goes wrong:** A supplier quoting 8 of 10 items looks cheapest.
**How to avoid:** Show coverage; "nao comparavel" for totals unless complete (see Comparison).

## Code Examples

### Verified existing CSV constants (for the new supplier CSV, same limits)
```typescript
// Source: apps/frontend/src/app/propostas/_shared/importar-csv.ts:7-8 (Read this session)
export const LIMITE_LINHAS_CSV = 200;
export const LIMITE_CARACTERES_CSV = 20000;
```

### Proposed CSV column layout (ASSUMED; planner decides names)
```text
# Supplier reply model (UTF-8 with BOM, separator ;, CRLF)
cotacao;fornecedor;item;descricao;quantidade;unidade;preco_unitario;prazo_dias;observacao
C-0007;F02;I01;Papel A4 75g resma;10;RESMA;;;
C-0007;F02;I02;Caneta esferografica azul;50;UN;;;
```
Rules: rows whose `(cotacao, fornecedor, item)` is unknown are rejected with the source line number; blank `preco_unitario` stays PENDENTE, not an error. Lines starting with `#` are instructions, skipped by the importer (the proposta importer does not do this yet; add it and test it, because D-04 requires instructions inside the CSV).

### Competitor reference model (ASSUMED)
```text
cotacao;item;fonte;preco_unitario;url;data_consulta;observacao
C-0007;I01;kalunga;23,90;https://exemplo.com/produto;2026-12-08;
```

### Chatwoot calls (endpoints CITED; env names VERIFIED)
```typescript
// Env names: chatwoot.service.ts:11-13 (Read this session)
//   this.config.get<string>("CHATWOOT_BASE_URL"); ("CHATWOOT_ACCOUNT_ID"); ("CHATWOOT_API_TOKEN")
// Create contact (CITED: developers.chatwoot.com/api-reference/contacts/create-contact.md)
// POST {base}/api/v1/accounts/{account_id}/contacts   body: { inbox_id, name?, phone_number?, identifier? }
// Create conversation (CITED: .../conversations/create-new-conversation.md)
// POST {base}/api/v1/accounts/{account_id}/conversations  body: { source_id, inbox_id?, contact_id?, message?: { content, template_params? } }
// Send message with attachment (CITED: .../messages/create-new-message.md)
// POST {base}/api/v1/accounts/{account_id}/conversations/{conversation_id}/messages  multipart: attachments[]
```

### NF-e item extraction (regex per `<det>`; ASSUMED shape, structure VERIFIED from fixture)
```typescript
// Fixture structure (Read this session): <det nItem="1"><prod><cProd>..</cProd><cEAN>SEM GTIN</cEAN>
//   <xProd>..</xProd><NCM>..</NCM><CFOP>..</CFOP><uCom>UN</uCom><qCom>1.0000</qCom>
//   <vUnCom>43.2100000000</vUnCom><vProd>43.21</vProd><cEANTrib>SEM GTIN</cEANTrib>...</prod><imposto>...</imposto></det>
const RE_DET = /<det nItem="(\d+)">([\s\S]*?)<\/det>/g;   // per block; never global tag() on whole doc
// Within a block, read cProd, cEAN, xProd, NCM, CFOP, uCom, qCom, vUnCom, vProd, cEANTrib (each first match in the block).
```

### Athos last-purchase price (9.0-safe shape; table/column names CITED from DDL)
```sql
-- Table and column names from the planning DDL dump (CITED). Semantics of cancelada: ASSUMED.
-- No LATERAL, no FILTER, no jsonb (Athos PG 9.0.5).
SELECT r.idproduto, r.valorunitario, r.unidade, r.idfornecedor, r.dataemissao, r.identrada
FROM (
  SELECT ei.idproduto, ei.valorunitario, ei.unidade, e.idfornecedor, e.dataemissao, e.identrada,
         row_number() OVER (PARTITION BY ei.idproduto
                            ORDER BY e.dataemissao DESC, e.identrada DESC, ei.identradaitem DESC) AS rn
  FROM entrada_item ei
  JOIN entrada e ON e.identrada = ei.identrada
  WHERE ei.idproduto = ANY($1::int[])
    AND COALESCE(e.cancelada, false) = false
) r
WHERE r.rn = 1;
-- One row per product. The identradaitem tie-break keeps the result deterministic when two lines share a date.
-- ANY($1::int[]) is the same form used in athos-orcamento.service.ts (SQL at line 249, per grep).
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Chatwoot conversation creation without `source_id` | `source_id` required for conversation create | Current Chatwoot API reference [CITED] | Plan an explicit source_id resolution step and spike it |
| NF-e GTIN without literal | `SEM GTIN` literal required when no GTIN | NT 2017.001 [CITED, search snippet] | Treat the literal as "no barcode" |
| NF-e CNPJ digits only | Alphanumeric CNPJ allowed in the first 12 positions from 07/2026 (repo comment cites NT 2014.002 v1.40) | Repo `nfe-distribuicao.util.ts` | Normalize supplier identity carefully |

**Deprecated / avoid:**
- Using `information_schema` on Athos (`memory/athos_postgres_9_0_5.md`): use `pg_catalog`.

## Assumptions Log

> Claims tagged [ASSUMED] in this research. The planner and discuss-phase must confirm these before locking decisions.

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | For a WhatsApp inbox, the conversation `source_id` is resolved by the contact-inbox created from the contact, not supplied freely | Sending Flow | Outreach code creates conversations that never reach the supplier; needs a spike |
| A2 | Free-form first contact to a supplier fails unless the supplier wrote within 24 hours, so a template path is required | Sending Flow, Pitfall 9 | Design depends on channel type (Open Question 1) |
| A3 | PostgreSQL 9.0 supports `row_number() OVER` (window functions) | Last Price | Query fails on production; mitigate by lint and provider check |
| A4 | A GTIN is 8, 12, 13 or 14 digits (GS1 standard) | Item Matching | Valid barcodes rejected or invalid ones accepted; the SEFAZ check remains the authority |
| A5 | `entrada.cancelada = true` means cancelled and `entrada.status` is not needed for filtering | Last Price, Supplier Suggestion | Cancelled purchases counted as last price |
| A6 | `entrada_item.valorunitario` is per unit of `entrada_item.unidade` | Last Price, Comparison | Wrong unit comparisons |
| A7 | Athos `fornecedor_juridico.cnpj` stores digits only | Pitfall 7, Supplier Suggestion | Suppliers not linked across systems |
| A8 | `referencia_fornecedor_produto.referencia` holds the supplier's product code (the NF-e `cProd`) | Item Matching | Supplier memory does not help |
| A9 | Chatwoot accepts `text/csv` attachments and delivers them on WhatsApp | Sending Flow | CSV must go by e-mail only |
| A10 | Box has its own Athos database and its own NF-e distribution state | Last Price fallback | Box may have no NotaEntrada rows; code must degrade |
| A11 | `vUnCom` (excluding freight, IPI, ST) is the price baseline for "preco unitario" | Last Price | Price understated versus effective cost |
| A12 | Share of the 112 papelaria NF-e rows with `xmlCompleto = true` is unknown | Pitfall 3, Open Question 8 | Last-price coverage may be low |
| A13 | Price alert is strictly "greater than" with no tolerance | Last Price | Noisy alerts or missed alerts |
| A14 | The Proposta CSV importer lacks `#`-comment skipping, so the supplier CSV needs it added | CSV layout | Instruction lines break the importer |

**If this table is empty:** not applicable; 14 items need confirmation.

## Open Questions

1. **Which WhatsApp channel backs the Chatwoot inbox for suppliers (Cloud API, Evolution-style, or other)?**
   - What we know: The repo's promo microsite uses Evolution API for WhatsApp messages (`.planning/STATE.md`, quick task 260913-ivr). Chatwoot's own channel type is not in the repo.
   - What's unclear: Whether free-form first contact is possible, and whether templates are required.
   - Recommendation: Check the Chatwoot inbox type in the admin before planning Plan 4 (sending). If Cloud API, plan template support.

2. **Should supplier outreach use a dedicated Chatwoot inbox?**
   - What we know: Automation acts only on permitted inboxes (`chatwoot-automation.service.ts:241`).
   - What's unclear: Whether the existing permitted list covers the supplier conversations.
   - Recommendation: Yes, a separate inbox outside the automation list.

3. **Does Box have NF-e distribution and its own Athos?**
   - What we know: D-01 says Box uses the same image and only env differs. Phase 60 `NotaEntrada` is described as papelaria's data.
   - What's unclear: Whether Box has NF-e purchases stored.
   - Recommendation: Design the last-price path to degrade to "somente Athos" and confirm before testing Box.

4. **Which date basis for "most recent": NF-e `dataEmissao` or Athos `entrada.dataemissao`, and which source wins a tie?**
   - Recommendation: Calendar day in America/Sao_Paulo; on a tie show both and do not alert.

5. **Price alert: strictly greater, or with tolerance?**
   - Recommendation: Strictly greater, no tolerance (A13). The ±R$2 tolerance in memory is for bank reconciliation, not prices.

6. **PO inputs: payment terms, delivery days, and the buyer's data source.**
   - What we know: `PropostaConfig` holds the seller's bank data (not the buyer's). The buyer identity comes from `EMPRESA_*` env (used by the Proposta PDF).
   - Recommendation: Operator enters payment terms and delivery per supplier; buyer from env.

7. **Should suppliers receive the CSV model, the PDF, both, or the text only?**
   - D-13 says "com a lista de itens (e o CSV/planilha anexo quando fizer sentido)". Recommendation: CSV model attached for quote requests; PDF for PO only.

8. **How many papelaria NF-e rows are full (`xmlCompleto = true`)?**
   - Recommendation: Operator runs a count on the papelaria app DB before planning: `SELECT "xmlCompleto", COUNT(*) FROM "NotaEntrada" WHERE tipo = 'nfe' GROUP BY 1;` (table name per Prisma model, confirm casing).

9. **E-mail sender identity for supplier messages.**
   - The cobranca sender uses one Gmail SMTP account (`SMTP_FROM`). Should supplier quotes go from the same identity?

10. **Name for `C-NNNN` quote and `PC-NNNN` PO prefixes.**
    - Recommendation: `C-` for quote, `PC-` for purchase order (distinct from `P-`).

## Suggested Plan Breakdown (coarse, per `.planning/config.json` granularity)

**Wave 0 (spikes and fixtures; no product code):**
- S1: clone introspection on `athos-teste` (127.0.0.1:5440): confirm `entrada`, `entrada_item`, `fornecedor_juridico`, `referencia_fornecedor_produto` column names and types (`monetario`, `cnpj`, `dmdata`), `cancelada`/`status` semantics, sample joins, and counts. Run 9.0-syntax lint on every query.
- S2: Chatwoot spike on a test inbox: create contact, create conversation with `source_id`, send text, send CSV attachment. Human checkpoint.
- S3: papelaria NF-e coverage count (Open Question 8) and EAN distribution sample (operator-run).
- Synthetic purchase NF-e fixture (do NOT reuse `nfe-573.xml`: it is an outbound NF-e with a real customer's CNPJ, address, and signature). Create a new synthetic XML with 3 items: one EAN, one `SEM GTIN`, one duplicate `cProd` with two prices.

**Plan 61-01 (tracer, backend + frontend):** data model, `C-NNNN` sequence, quote CRUD, items (Athos search reuse and avulso), status. Proxy allowlist entry.

**Plan 61-02 (tracer):** `athos-compras.service.ts` read-only (entrada, fornecedor, last price for item ids) with `lerSomenteLeitura` and the 9.0 lint and no-write guard tests.

**Plan 61-03 (tracer):** supplier CSV export (IDs, instructions, `#` comments), import (price grammar, limits, errors by line), review table PENDENTE/ACEITA, comparison (ACEITA only), last-price alert (Athos only).

**Plan 61-04:** PO PDF (code-owned template, `PC-NNNN`), no sending yet.

**Plan 61-05:** NF-e items: `NotaEntradaItem` parser, backfill job for `xmlCompleto` rows, EAN and memory matching, supplier suggestion merging both sources, supplier registry (`FornecedorRegistro`).

**Plan 61-06:** Sending: Chatwoot create contact and conversation, text and CSV attachment, template path (depends on Open Question 1), e-mail sending, pacing, send log.

**Plan 61-07:** Competitor CSV (`PrecoReferenciaConcorrente`), reference view next to sale price (`precovendaproduto` via existing search), URL scheme validation.

**Plan 61-08 (hardening):** CSV formula escaping, rate limits, Box degrade-path test, UAT checklist for both stores.

**Tracer-first slice:** Plan 61-01 + 61-02 + 61-03 + 61-04 on Athos data only. This proves the data model, CSV round-trip, Athos read path, comparison, and PO without touching NF-e or Chatwoot.

## Environment Availability

Probed in this session (2026-12-08):

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js (type-stripping checks need >= 22.18) | `checar-*.mjs` scripts | Yes | v22.22.1 | - |
| Athos clone (`athos-teste`, PG 14) on `127.0.0.1:5440` | Spikes S1, clone integration tests | Yes (TCP port open) | PG 14 per memory | - |
| `pg_isready` client | Quick health check of clone | No (package not installed; "You must install at least one postgresql-client") | - | Use `node` `pg` client or TCP check |
| Docker | Clone management, app containers | Yes (containers `orcamento-backend`, `orcamento-frontend` running) | - | - |
| Athos production (`192.168.33.198`) | Live verification | Not probed (must NOT be connected from research) | 9.0.5 | Use clone + DDL dump |
| Chatwoot (`CHATWOOT_*` env) | Sending | Not probed (env not read by design) | - | Spike S2 with a test inbox |
| SMTP (`SMTP_*` env) | E-mail sending | Not probed | - | Mock transport in tests |
| MinIO (PDF storage) | PO storage | Not probed | - | `renderPdfMultipagina` output in memory for tests |
| puppeteer (Chromium) | PO rendering | Present as backend dependency (`puppeteer` in `apps/backend/package.json`) | repo pin | - |

**Missing dependencies with no fallback:** None blocking research. Chatwoot WhatsApp behavior must be confirmed by spike S2 (human checkpoint) before the sending plan.

**Missing dependencies with fallback:** Live Athos verification (use clone and DDL dump); live Chatwoot (test inbox spike).

## Validation Architecture

> Included: `workflow.nyquist_validation` is not set to false in `.planning/config.json` (the key is absent).

### Test Framework

| Property | Value |
|----------|-------|
| Backend framework | Jest, `testRegex: '.*\\.test\\.ts$'` ([CITED: grep of `apps/backend/jest.config.js` line 5]) |
| Backend config file | `apps/backend/jest.config.js` |
| Frontend checks | Type-stripping scripts `apps/frontend/scripts/checar-*.mjs` (e.g., `checar-csv-itens.mjs`, requires Node >= 22.18) |
| Athos clone integration | `*.clone.it.test.ts` pattern (e.g., `athos-proposta.clone.it.test.ts`) |
| Quick run command | `cd apps/backend && npx jest src/modules/cotacoes --testPathPattern="cotacao-(csv|ultimo|casamento|comparacao)"` |
| Full suite command | `cd apps/backend && npx jest` (and `node apps/frontend/scripts/checar-csv-itens.mjs` plus the new checker) |

### Phase Requirements -> Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| COT-01 | Quote items: Athos-linked and avulso; name edit does not change Athos | unit | `npx jest cotacoes.service` | No - Wave 0 |
| COT-02 | Supplier suggestion merges Athos and NF-e, dedupes by chave | unit + clone IT | `npx jest cotacao-sugestao` ; `npx jest athos-compras.clone.it` | No - Wave 0 |
| COT-03 | Registry completion; Athos data not written | unit | `npx jest fornecedor-registro` | No - Wave 0 |
| COT-04 | CSV export/import: BOM, cp1252, `;`, `#` comments, limits 200/20000, unknown ids, duplicates, price grammar, formula escape | unit + frontend check | `npx jest cotacao-csv` ; `node apps/frontend/scripts/checar-cotacao-csv.mjs` | No - Wave 0 |
| COT-05 | Only ACEITA feeds comparison and alert | unit | `npx jest cotacao-comparacao` | No - Wave 0 |
| COT-06 | Last price picks most recent; excludes cancelled; alert only when same unit and greater | unit | `npx jest cotacao-ultimo-preco` | No - Wave 0 |
| COT-07 | EAN ladder: `SEM GTIN` ignored, ambiguous EAN -> manual, cProd memory, no name auto-match | unit | `npx jest cotacao-casamento` | No - Wave 0 |
| COT-08 | Chatwoot create contact/conversation/send and SMTP send with mocks; send log; pacing | unit (mocks) + manual spike | `npx jest cotacao-envio` | No - Wave 0 |
| COT-09 | Totals in integer math; coverage flag; optimized per item | unit | `npx jest cotacao-comparacao` | No - Wave 0 |
| COT-10 | PO PDF renders; `PC-NNNN` format; no Athos write | smoke + unit | `npx jest cotacao-pedido-pdf` | No - Wave 0 |
| COT-11 | Competitor import; URL scheme; separate from supplier rows | unit | `npx jest cotacao-concorrente` | No - Wave 0 |
| COT-12 | No Athos write path; PG 9.0 lint; both stores share code | guard + lint | `npx jest athos-compras.guard` ; `npx jest sql-9-0-lint` | No - Wave 0 |

### Sampling Rate

- **Per task commit:** the quick run command above.
- **Per wave merge:** `cd apps/backend && npx jest` plus the frontend checkers.
- **Phase gate:** full backend suite green, `tsc -p tsconfig.build.json` clean, frontend build clean, and the manual UAT checklist (send to Chatwoot test inbox, e-mail round-trip, PO PDF visual check) signed off.

### Wave 0 Gaps

- [ ] `apps/backend/src/modules/cotacoes/*.test.ts` covering COT-01..COT-11 (none exist)
- [ ] `apps/backend/src/modules/integrations/athos/athos-compras.guard.test.ts` (no-write guard + 9.0 lint)
- [ ] `apps/backend/src/modules/integrations/athos/athos-compras.clone.it.test.ts` (clone only; never prod)
- [ ] Synthetic purchase NF-e fixture (new; do not use `nfe-573.xml` which contains a real customer's data)
- [ ] CSV fixtures: UTF-8 BOM, Windows-1252, `#` comments, decimal-comma price, `1.250` ambiguous, formula-leading cell
- [ ] `apps/frontend/scripts/checar-cotacao-csv.mjs` (type-stripping check like `checar-csv-itens.mjs`)
- [ ] Framework install: none needed (Jest and scripts exist)

## Security Domain

> Required: `security_enforcement` is not set to false (absent = enabled).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | yes | Existing internal API key on all routes (propostas controller header: "As rotas exigem so a chave interna (InternalAuthGuard global)"); no new auth |
| V3 Session Management | yes (admin screens) | Existing `requireAdminSession` in frontend proxy for admin-only routes |
| V4 Access Control | yes | Decide per route whether supplier and price data need `@AdminOnly()` (propostas keeps sensitive config admin-only). Recommendation: admin-only for PO send and supplier registry writes. |
| V5 Input Validation | yes | class-validator DTOs; CSV limits 200 lines and 20000 characters (Verified `importar-csv.ts:7-8`); strict id matching; URL scheme check |
| V6 Cryptography | no new | Never hand-roll; no new crypto |
| V7 Error Handling and Logging | yes | Log ids and error messages only; never XML, CNPJ, or contact details (pattern in `cobranca-notas-entrada.service.ts` `gerarPdf`: "Log so com id e mensagem do erro; nunca o XML, a chave nem o nome do fornecedor") |
| V8 Data Protection | yes | Supplier contact data (phone, e-mail, CPF of individual suppliers) stays in app DB; competitor export must not include supplier data |
| V12 Files and Resources | yes | CSV size limit; attachment file name sanitized (`chatwoot.service.ts` `sendAttachment`, comment "fileName e contentType entram crus no cabecalho do multipart: sanitizar (T-54-06)") |
| V13 API | yes | JSON only; no XML external entities (regex parser, no XML library) |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Accidental Athos write from a new query | Tampering | `lerSomenteLeitura` only; guard test scanning SQL for INSERT/UPDATE/DELETE; read-only transaction |
| CSV formula injection in exports | Tampering | Escape leading `= + - @ TAB CR LF` per OWASP (Pitfall 11) |
| Supplier A receives supplier B's prices | Information disclosure | Per-supplier export generated from `CotacaoFornecedor` only; test with two suppliers |
| Forged item or supplier id in imported CSV | Tampering | Keys resolved only against the quote's own items and suppliers; unknown ids rejected |
| Competitor URL with script scheme | XSS | Accept only http and https (Pitfall 10) |
| WhatsApp or e-mail spam to suppliers | Denial of service / reputation | Operator confirmation, pacing, per-send log, batch cap |
| Repudiation of sent quotes | Repudiation | `enviadoEm`, `canalEnvio`, `chatwootConversationId` stored per supplier; import audit table |
| SQL injection via search text | Tampering | Parameterized queries; reuse `escaparLike` pattern from `buscarProdutosProposta` |
| Secrets in logs or CSV | Information disclosure | Env only (`CHATWOOT_API_TOKEN`, `SMTP_PASS`); never in export or logs |

## Sources

### Primary (HIGH confidence; read in this session)
- `apps/frontend/src/app/propostas/_shared/importar-csv.ts` lines 7-8, 10-17, 24-29 (Read)
- `apps/backend/src/modules/integrations/nfse/nfe-distribuicao.util.ts` lines 37-55 (Read)
- `apps/backend/prisma/schema.prisma` lines 455-486 (NotaEntrada) (Read)
- `apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts` lines 10-14 (Read)
- `apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts` lines 303-311, 1098-1113 (Read)
- `apps/backend/src/modules/integrations/chatwoot/chatwoot.service.ts` lines 10-16 (Read)
- `apps/backend/src/modules/cobranca/email-envio.service.ts` lines 116-124 (Read)
- `apps/backend/src/modules/integrations/chatwoot/chatwoot-automation.service.ts` lines 90-95 (Read)
- `apps/backend/src/modules/propostas/propostas-numero.util.ts` lines 7-12 (Read)
- `apps/frontend/src/lib/propostas-rotas.ts` lines 16-21 (Read)
- `apps/backend/src/modules/integrations/nfse/nfe-distribuicao.service.ts` lines 316-327 (Read) and 318, 347, 355, 360 (grep)
- `apps/backend/src/modules/integrations/nfse/dfe-receita.job.ts` lines 22-25 (Read)
- `apps/backend/src/modules/integrations/nfse/__fixtures__/nfe-573.xml` (Read; outbound NF-e, fixture structure only)
- `.planning/Discussão de Fase - Contas a Receber.md` lines 1306, 1318, 1375, 1390, 1795 (Read; Athos DDL dump, CITED not live)
- `.planning/STATE.md` (Read; quick task 260905-gxv note on PG 9.0 syntax)
- `.planning/phases/61-cotacao-de-precos-com-fornecedores-e-concorrentes/61-CONTEXT.md` (Read)
- `.planning/REQUIREMENTS.md`, `.planning/config.json` (Read)

### Secondary (MEDIUM confidence; official docs fetched or search summaries)
- [Chatwoot API: create conversation](https://developers.chatwoot.com/api-reference/conversations/create-new-conversation.md) (WebFetch; fields `source_id` required, `inbox_id`, `contact_id`, `message.template_params`)
- [Chatwoot API: create contact](https://developers.chatwoot.com/api-reference/contacts/create-contact.md) (WebFetch; `inbox_id` required)
- [Chatwoot API: create message](https://developers.chatwoot.com/api-reference/messages/create-new-message.md) (WebFetch; `attachments[]` multipart, `message_type`, `private`)
- [Chatwoot docs index](https://developers.chatwoot.com/llms.txt) (WebFetch)
- [Meta WhatsApp Business Platform: send messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages.md) (WebSearch summary: service window and template requirement)
- [SEFAZ/GS1-BR NT 2017.001 GTIN validation](https://www.gs1br.org/EM2018/sefaz/nt12/NT_2017_001_v1%2020_Valida%c3%a7%c3%b5es_do_GTIN.pdf) (WebSearch summary: literal "SEM GTIN")
- [OWASP CSV Injection](https://community.owasp.org/attacks/CSV_Injection) (WebFetch; formula characters and mitigation)

### Tertiary (LOW confidence)
- Chatwoot WhatsApp `source_id` behavior (no fetched source; Assumption A1)
- PostgreSQL 9.0 window-function support (Assumption A3)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH (all reused modules read in this session)
- Athos purchase schema: MEDIUM (DDL dump, not live; clone spike S1 required)
- NF-e item parsing: HIGH for structure (fixture), MEDIUM for supplier CNPJ normalization (Pitfall 7)
- Chatwoot sending: MEDIUM for endpoints (official docs), LOW for WhatsApp behavior (Open Question 1, spike S2)
- Pitfalls: HIGH for codebase-specific items, MEDIUM for external (GTIN, WhatsApp window, CSV injection)

**Research date:** 2026-12-08
**Valid until:** 30 days for codebase and Athos schema facts (stable); 7 days for Chatwoot and WhatsApp behavior (fast-moving, verify before sending plan).
