---
phase: quick-261212-cmy
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/backend/prisma/schema.prisma
  - apps/backend/prisma/migrations/20261212120000_add_nota_entrada_manifestacao/migration.sql
  - apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.util.ts
  - apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.util.test.ts
  - apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.service.ts
  - apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.service.test.ts
  - apps/backend/src/modules/integrations/nfse/nfse.module.ts
  - apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts
  - apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts
  - apps/backend/src/modules/cobranca/dto/manifestar-nota-entrada.dto.ts
  - apps/backend/src/modules/cobranca/dto/baixar-notas-entrada-zip.dto.ts
  - apps/backend/src/modules/cobranca/cobranca-notas-entrada.test.ts
  - apps/backend/src/modules/cobranca/cobranca-notas-entrada.zip.test.ts
  - apps/frontend/src/app/api/cobranca/notas-entrada/[id]/manifestacao/route.ts
  - apps/frontend/src/app/api/cobranca/notas-entrada/zip/route.ts
  - apps/frontend/src/app/notas-entrada/notas-entrada-util.ts
  - apps/frontend/src/app/notas-entrada/notas-entrada-lista.tsx
  - apps/frontend/src/app/notas-entrada/manifestacao-dialogo.tsx
  - apps/frontend/scripts/checar-notas-entrada.mjs
autonomous: true
requirements: ["QUICK-261212-cmy"]

estimate:
  tokens: 190000
  raw_tokens: 190000
  tasks: 4
  confidence: low

must_haves:
  truths:
    - "On /notas-entrada every NF-e entry note (tipo nfe, not cancelled) shows three buttons: Confirmar (tpEvento 210200, descEvento Confirmacao da Operacao), Desconheço (210220, Desconhecimento da Operacao) and Não realizada (210240, Operacao nao Realizada, mandatory justification xJust of 15 to 255 characters validated in the DTO, the service, the pure util and the frontend) (D-01)"
    - "Every button opens a confirmation dialog that says the answer is registered at SEFAZ in the company name and cannot be undone; nothing is sent before the user confirms (D-05)"
    - "SEFAZ acceptance (cStat 135 or 136, or 573 duplicity treated as already registered, exactly as registradoOuDuplicado does for the ciencia) stores status registrada + tipo + date + protocolo, hides the buttons and shows the pill Confirmada, Desconhecida or Não realizada; a rejection keeps the buttons and shows cStat + xMotivo sanitized (D-06)"
    - "The automatic Ciencia da Operacao (210210) code and its tests are byte-for-byte unchanged: nfe-manifestacao.util.ts, nfe-manifestacao.service.ts and nfe-manifestacao.test.ts have no diff against HEAD (D-02)"
    - "The conclusive event uses the same flag (NFE_DISTRIBUICAO_ATIVA exact text true), the same A1 certificate, the same ambiente (lerAmbienteNfe, default homologacao) and only touches notes whose origem equals origemNfe(ambiente); a sefaz note never gets an event in homologacao and a sefaz-hom note never gets one in producao (D-04, D-07)"
    - "Store without certificate or with the flag off (Box today): the list response carries manifestacao.disponivel false with a PT-BR motivo, the buttons render disabled with that reason, nothing crashes and no SEFAZ call is made (D-08)"
    - "No event for NFS-e, cancelled notes, invalid keys or notes whose key carries the company CNPJ; two concurrent submissions produce one SEFAZ call (atomic updateMany claim to status enviando, stale after 5 minutes) (D-09, D-10)"
    - "Logs hold only the tipo code, the ambiente and result counters or err.code; never chave de acesso, CNPJ, XML, PEM, justification text or the axios error object; no test touches the real SEFAZ (D-11, D-12)"
    - "The migration only adds six nullable columns to NotaEntrada with IF NOT EXISTS and is never applied to the production DATABASE_URL (D-13)"
    - "The user selects notes with row checkboxes (plus select all), clicks Baixar Selecionadas (ZIP) and gets one ZIP with XML + PDF per note named like the single downloads (Entrada-NFe-12345.xml/.pdf), at most 50 notes, with LEIA-ME.txt listing every skipped note (somente resumo, not found, PDF failure) (D-16)"
  artifacts:
    - path: "apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.util.ts"
      provides: "EVENTOS_CONCLUSIVOS constants, justification rules, montarEventoManifestacao, extrairProtocoloEvento, avaliarElegibilidade (pure, no network)"
    - path: "apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.service.ts"
      provides: "NfeManifestacaoConclusivaService.disponibilidade() and manifestar(id, tipo, justificativa)"
    - path: "apps/backend/prisma/migrations/20261212120000_add_nota_entrada_manifestacao/migration.sql"
      provides: "Additive nullable columns manifestacaoTipo/Status/Em/Justificativa/UltimoErro/Protocolo"
    - path: "apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts"
      provides: "POST /cobranca/notas-entrada/:id/manifestacao and POST /cobranca/notas-entrada/zip"
    - path: "apps/frontend/src/app/notas-entrada/manifestacao-dialogo.tsx"
      provides: "Confirmation dialog with justification textarea for Não realizada"
    - path: "apps/frontend/src/app/api/cobranca/notas-entrada/zip/route.ts"
      provides: "Frontend proxy of the batch ZIP (max 50 ids)"
  key_links:
    - from: "apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.service.ts"
      to: "apps/backend/src/modules/integrations/nfse/nfe-manifestacao.util.ts"
      via: "reuses assinarEvento, montarEnvelopeEvento, cabecalhosEvento, interpretarRetEnvEvento, registradoOuDuplicado, urlRecepcaoEvento unchanged"
    - from: "apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts"
      to: "apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.service.ts"
      via: "disponibilidade() feeds the list response; manifestar() is called by the POST route"
    - from: "apps/frontend/src/app/notas-entrada/notas-entrada-lista.tsx"
      to: "apps/frontend/src/app/api/cobranca/notas-entrada/[id]/manifestacao/route.ts"
      via: "manifestacao-dialogo.tsx POSTs { tipo, justificativa? } and refreshes the list on success"
    - from: "apps/frontend/src/app/api/cobranca/notas-entrada/zip/route.ts"
      to: "apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts"
      via: "backendFetch POST /cobranca/notas-entrada/zip with only { ids }"
---

<objective>
NF-e de entrada, quick task 261212-cmy: (A) conclusive recipient manifestation buttons on /notas-entrada and (B) batch ZIP download of the selected entry notes. Work and report in English; every user-facing string in Brazilian Portuguese.

Locked user decisions, numbered for traceability:
- D-01: three buttons per NF-e (tipo nfe): "Confirmar" = Confirmacao da Operacao tpEvento 210200; "Desconheço" = Desconhecimento da Operacao 210220; "Não realizada" = Operacao nao Realizada 210240 with mandatory justification xJust 15 to 255 chars (validated backend and frontend). descEvento strings and the xJust rules are constants with a unit test.
- D-02 (1a): the automatic Ciencia da Operacao 210210 stays exactly as is; its util, service and test files are not edited.
- D-03 (2b): any user who can use the notas-entrada screen can use the buttons: same guards as the existing notas-entrada routes (backend: global InternalAuthGuard, no @Public and no extra guard; frontend proxy: requireAdminSession, which in this app is the screen's own password-gate session that the list/xml/pdf proxies already require). No stricter role check is added.
- D-04 (3a): user tests first on Bom Custo (papelaria) in SEFAZ homologacao; nothing beyond honoring the existing NFE_DISTRIBUICAO_AMBIENTE logic (lerAmbienteNfe, tpAmbNfe, origemNfe, urlRecepcaoEvento).
- D-05: confirmation dialog warning that the response cannot be undone at SEFAZ.
- D-06: one conclusive response per note; on SEFAZ acceptance store it, hide the buttons, show pill Confirmada / Desconhecida / Não realizada; on rejection show cStat + xMotivo sanitized and keep the buttons.
- D-07: same flag NFE_DISTRIBUICAO_ATIVA, same A1 certificate, same ambiente; origem sefaz and sefaz-hom never cross.
- D-08: store without certificate or with the flag off: buttons disabled with a clear reason, no crash; availability exposed in the list response.
- D-09: never for the company itself as emitter (CNPJ in the key), never for NFS-e or cancelled notes.
- D-10: prevent concurrent double submission (conditional update to status enviando).
- D-11: logs never contain chave de acesso, CNPJ, XML, PEM, justification or the axios error object; only counts and err.code.
- D-12: tests never call the real SEFAZ (mock axios and https exactly as nfe-manifestacao.test.ts does).
- D-13: new additive Prisma migration (nullable columns), existing folder naming; NEVER applied to the production DATABASE_URL.
- D-14: applies to both stores (same image); new proxy routes get contract cases in apps/frontend/scripts/checar-notas-entrada.mjs (there is no separate allowlist file: the proxy route file plus this check script are the allowlist).
- D-15: commit trailer "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; stage explicit paths only; never stage .claude/settings.local.json, .planning/config.json, .planning/state.json, .planning/STATE.md, memory/MEMORY.md, apps/frontend/next-env.d.ts, the 41-VERIFICATION.md file or any untracked file not created by this task.
- D-16 (scope addition): batch download on /notas-entrada following the existing issued-notes pattern (POST notas/zip, BaixarNotasZipDto, zip-store.util STORE zip with no new npm dependency, LEIA-ME.txt for pending items): checkbox on each row plus select-all, button Baixar Selecionadas (ZIP), max 50 notes per ZIP, XML + PDF per note with the same file names as the single downloads, notes without full XML skipped and listed in LEIA-ME.txt, same guards as the other notas-entrada routes, tests with fake prisma. The button label follows the app's existing Title Case ("Baixar Selecionadas (ZIP)", as in contas-receber).

Purpose: the operator answers the supplier NF-e to SEFAZ without leaving the system and can download the fiscal files of many entry notes at once.
Output: Prisma migration + util + service for the conclusive events, two new backend routes, two frontend proxies, the dialog, checkboxes and ZIP button, and the tests/check scripts that prove them.

Decomposition note: tracer-first was not applied. The caller fixed a layered backend / route / UI decomposition for this quick task, and the SEFAZ transport (SOAP envelope, XMLDSig signing, mTLS, ambiente, response parsing) is already proven end to end by the shipped 210210 ciencia, whose helpers the new service reuses unchanged; that existing path plays the tracer role. Task 1 still proves the full send path (build, sign, post, parse, persist) with mocks before any route or UI exists.

Facts the executor must keep in mind:
- The list and the single downloads hide origem sefaz-hom (existing behavior, asserted by an existing test; D-04 forbids changing it). Consequence: while NFE_DISTRIBUICAO_AMBIENTE is homologacao every visible NF-e is origem sefaz, so the buttons show disabled with the "outro ambiente" reason, and the real homologacao exercise is a direct POST to the backend route (internal key header) against the id of a sefaz-hom note, because the POST route evaluates eligibility by origem equal to origemNfe(ambiente), not through the list filter. Report this to the user in the summary.
- If an operator answers a note before the automatic ciencia ran, a later ciencia attempt may be rejected by SEFAZ and use up to 3 attempts; harmless, and D-02 forbids touching that code. Mention in the summary, do not "fix".
- The layout details of the new events (detEvento with descEvento and xJust, nSeqEvento 1, Id = ID + tpEvento + chave + 01) follow the NT 2012.002 layout as implemented by sped-nfe sefazManifesta and are proven only in homologacao, like the existing ASSUMED items of the ciencia; say so in the util header comment.
- Frontend util files stay import-free with erasable TypeScript only (the check script imports them with Node type stripping, Node 22.18 or newer).
- Never run prisma migrate dev, migrate deploy or db push. The only prisma commands allowed are validate and generate, always with the throwaway DATABASE_URL shown in the verify lines.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@CLAUDE.md
@apps/backend/src/modules/integrations/nfse/nfe-manifestacao.util.ts
@apps/backend/src/modules/integrations/nfse/nfe-manifestacao.service.ts
@apps/backend/src/modules/integrations/nfse/nfe-manifestacao.test.ts
@apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts
@apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts
@apps/backend/src/modules/cobranca/cobranca-notas.controller.ts
@apps/backend/src/modules/cobranca/zip-store.util.ts
@apps/frontend/src/app/notas-entrada/notas-entrada-lista.tsx
@apps/frontend/src/app/notas-entrada/notas-entrada-util.ts
@apps/frontend/scripts/checar-notas-entrada.mjs
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Migration, pure util and NfeManifestacaoConclusivaService with tests</name>
  <files>apps/backend/prisma/schema.prisma, apps/backend/prisma/migrations/20261212120000_add_nota_entrada_manifestacao/migration.sql, apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.util.ts, apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.util.test.ts, apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.service.ts, apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.service.test.ts</files>
  <read_first>
    apps/backend/src/modules/integrations/nfse/nfe-manifestacao.util.ts
    apps/backend/src/modules/integrations/nfse/nfe-manifestacao.service.ts
    apps/backend/src/modules/integrations/nfse/nfe-manifestacao.test.ts
    apps/backend/src/modules/integrations/nfse/nfe-distribuicao.util.ts
    apps/backend/prisma/migrations/20261203150000_add_nota_entrada/migration.sql
  </read_first>
  <reversibility rating="one-way">An accepted conclusive event cannot be undone at SEFAZ; the human already settled this (locked decisions D-05, D-06, D-04) and the dialog plus homologacao-first gate are the mitigation, so no new checkpoint is inserted. The migration itself is reversible (nullable columns).</reversibility>
  <behavior>
    Util tests (nfe-manifestacao-conclusiva.util.test.ts):
    - EVENTOS_CONCLUSIVOS holds exactly three entries: confirmacao 210200 "Confirmacao da Operacao" no justification; desconhecimento 210220 "Desconhecimento da Operacao" no justification; nao_realizada 210240 "Operacao nao Realizada" justification required. No entry exists for 210210 and tipos "ciencia", "__proto__" and "" are rejected by the builder. JUSTIFICATIVA_MIN is 15 and JUSTIFICATIVA_MAX is 255.
    - montarEventoManifestacao("confirmacao") contains the envEvento wrapper, idLote, infEvento Id ID210200 + chave + 01, cOrgao 91, tpAmb as given, CNPJ, chNFe, dhEvento, tpEvento 210200, nSeqEvento 1, verEvento 1.00 and detEvento with only descEvento (no xJust); the same for desconhecimento with 210220.
    - nao_realizada: detEvento is descEvento followed by xJust holding the NORMALIZED justification, XML-escaped (ampersand, less-than, greater-than, quotes); "Mercadoria não recebida & devolvida" becomes "Mercadoria nao recebida &amp; devolvida".
    - Builder throws for: nao_realizada without justification, with 14 characters, with 256 characters; justification given for confirmacao or desconhecimento; invalid chave (43 or 45 chars, letters in the numeric positions), invalid cnpj (formatted or short), tpAmb 3, idLote with markup, dhEvento garbage.
    - normalizarJustificativa: strips accents, replaces characters outside printable ASCII (emoji, control, tab, newline) by a space, collapses whitespace runs, trims; non-string gives empty. validarJustificativa returns ok with the normalized text for 15 to 255 characters and a PT-BR mensagem otherwise; the length is measured AFTER normalization ("   abc   " style padding does not count).
    - assinarEvento (existing function, unchanged) applied to the new XML verifies with the throwaway certificate (same SignedXml check as the existing test) and the signature Reference URI is the new Id; altering one byte of infEvento breaks it.
    - extrairProtocoloEvento returns the 15-digit nProt of the retEvento whose chNFe equals the chave (also with a namespace prefix), null for missing, non-15-digit, empty or garbage input, never throws.
    - sanearTextoSefaz drops everything from a PEM header onward and control characters; textoErroSefaz gives "cStat 489: motivo" truncated to 200 characters.
    - avaliarElegibilidade matrix (order nao_nfe, cancelada, registrada, enviando fresh, indisponivel, outro_ambiente, chave_invalida, propria_empresa): NFS-e blocked; cancelled blocked; status registrada blocked even when the store is unavailable; status enviando blocked only when atualizadoEm is within 5 minutes of agora (stale enviando and erro are allowed); unavailable store blocked with ctx.motivoIndisponivel; origem sefaz-hom with ambiente producao blocked and sefaz with homologacao blocked; key with the company CNPJ at positions 6 to 20 blocked; a normal sefaz NF-e in producao allowed; every result carries the PT-BR motivo and a codigo.

    Service tests (nfe-manifestacao-conclusiva.service.test.ts), all with jest.mock of axios and nfse-nacional-cert.util, throwaway certificate from gerarCertificadoTeste, fake prisma, Date.now spied (D-12):
    - disponibilidade: flag undefined, "", "false", "TRUE", "1", " true" give disponivel false with a motivo and no certificate read; flag "true" with certificate missing, with CNPJ not 14 digits, or with the loader throwing a message that contains the PEM gives disponivel false and a generic motivo without the PEM; flag "true" plus certificate gives disponivel true, ambiente homologacao and origemAmbiente sefaz-hom by default; only the exact text producao gives producao and sefaz.
    - manifestar rejects with ServiceUnavailableException when unavailable, before any prisma or axios call.
    - Happy path confirmacao in homologacao: claim updateMany where contains id, tipo nfe, origem sefaz-hom, canceladaEm null and an OR of null status, erro, and enviando with atualizadoEm less than agora minus 300000 ms; claim data sets manifestacaoStatus enviando, manifestacaoTipo, manifestacaoJustificativa null, manifestacaoUltimoErro null; exactly one post to the hom1 RecepcaoEvento URL with tpAmb 2 and a body whose only tpEvento is 210200, signature verifying, httpsAgent rejectUnauthorized true, timeout 30000, responseType text, maxContentLength 20 MiB; final updateMany sets registrada, manifestacaoEm, manifestacaoProtocolo from nProt, manifestacaoUltimoErro null; result is ok with duplicada false. Same for desconhecimento (210220) and for ambiente producao (production URL, tpAmb 1, origem sefaz).
    - cStat 136 is accepted; cStat 573 is accepted with duplicada true and the pill state registrada.
    - nao_realizada sends xJust with the normalized text and stores manifestacaoJustificativa normalized; without justification or with 14 characters it throws BadRequestException before any prisma call; confirmacao with a justification throws BadRequestException.
    - SEFAZ rejection (retEvento cStat 489 with a motivo carrying a PEM tail and more than 200 characters, or lote cStat other than 128, or lote 128 without retEvento): UnprocessableEntityException whose message contains cStat and the sanitized motivo; the status becomes erro with manifestacaoUltimoErro truncated to 200 characters; a second call is claimable again (status erro is in the claim OR).
    - Communication failure (axios rejects with code ECONNRESET and a message and config that contain the PEM; HTTP status other than 200; 200 with unparsable body): BadGatewayException, the claim is released to status erro with a generic "falha de comunicacao" text, nothing from the error object reaches logs, response or update data.
    - Ineligible notes: not found gives NotFoundException; NFS-e, cancelled, other-ambiente origem, invalid key and own-CNPJ key give UnprocessableEntityException with no claim and no post; status registrada and fresh enviando give ConflictException; stale enviando proceeds.
    - Concurrency: the claim updateMany answering count 0 gives ConflictException with no post; two concurrent manifestar calls where the fake claim answers count 1 then 0 produce exactly one post.
    - Final write failure after an accepted event (update rejecting with an error message holding the PEM and code P2002) gives InternalServerErrorException with a generic message, and logs only the Prisma code.
    - Logs (log, warn, error JSON) contain neither the chave, the company CNPJ, the justification text, "&lt;", "<", "PRIVATE KEY" nor the PEM body; they do contain the tipo code.
  </behavior>
  <action>
    Implement per D-01, D-02, D-04, D-06, D-07, D-09, D-10, D-11, D-12, D-13. Write the failing tests first, then the code.

    1. apps/backend/prisma/schema.prisma: in model NotaEntrada, right after cienciaUltimoErro, add six optional fields with a short doc comment explaining the values: manifestacaoTipo String? (confirmacao, desconhecimento or nao_realizada), manifestacaoStatus String? (enviando, registrada or erro), manifestacaoEm DateTime?, manifestacaoJustificativa String?, manifestacaoUltimoErro String?, manifestacaoProtocolo String?. No index, no default, no change to any other model.

    2. Create apps/backend/prisma/migrations/20261212120000_add_nota_entrada_manifestacao/migration.sql (the timestamp is later than 20261211120000_proposta_preco_3_casas). Header comment in the style of 20261203150000_add_nota_entrada: additive, idempotent, DDL only, nullable columns, no data statements, touches nothing outside NotaEntrada. Body: six statements of the form ALTER TABLE "NotaEntrada" ADD COLUMN IF NOT EXISTS "<column>" <type>; with TEXT for the four text columns and the protocol, TIMESTAMP(3) for manifestacaoEm. Nothing else. Do NOT apply it anywhere: only prisma validate and prisma generate, both with the throwaway DATABASE_URL in the verify line (D-13). prisma generate is required so the Prisma client types know the new columns before ts-jest compiles the service.

    3. Create nfe-manifestacao-conclusiva.util.ts (new file; leave nfe-manifestacao.util.ts, nfe-manifestacao.service.ts and nfe-manifestacao.test.ts untouched per D-02). Header comment: purpose, irreversible at SEFAZ, layout source NT 2012.002 as in sped-nfe sefazManifesta, ASSUMED until proven in homologacao, no network. Exports: type TipoManifestacao; TIPOS_MANIFESTACAO; EVENTOS_CONCLUSIVOS (record from tipo to tpEvento, descEvento, exigeJustificativa, values from the behavior list; descEvento strings are ASCII without accents); JUSTIFICATIVA_MIN 15; JUSTIFICATIVA_MAX 255; MANIFESTACAO_ENVIANDO_VENCE_MS 300000; MAX_ERRO_MANIFESTACAO 200; normalizarJustificativa; validarJustificativa; idEventoManifestacao(tipo, chave); montarEventoManifestacao({ tipo, chave, cnpj, tpAmb, dhEvento, idLote, justificativa? }) producing the unsigned envEvento exactly like the ciencia builder (cOrgao 91, namespace http://www.portalfiscal.inf.br/nfe, verEvento 1.00, nSeqEvento 1) with the detEvento rules above, the same validations as the ciencia builder (chave via chaveNfeValida from ./nfe-distribuicao.util, cnpj 14 digits, tpAmb 1 or 2, idLote 1 to 15 digits, dhEvento ISO with offset) and tipo checked with Object.prototype.hasOwnProperty against EVENTOS_CONCLUSIVOS; extrairProtocoloEvento(xmlSoap, chave) by regex over retEvento blocks with optional namespace prefix; sanearTextoSefaz (same behavior as the private textoSeguro of the ciencia service); textoErroSefaz(cStat, motivo); avaliarElegibilidade(nota, ctx) with nota = { tipo, origem, chaveAcesso, cancelada, manifestacaoStatus, atualizadoEm } and ctx = { disponivel, motivoIndisponivel, origemAmbiente, cnpjProprio, agora }, returning { permitida, codigo, motivo }. PT-BR motivos (with accents): "A manifestação do destinatário só vale para NF-e.", "Nota cancelada: não é possível manifestar.", "A manifestação desta nota já foi registrada na SEFAZ.", "Já existe um envio em andamento para esta nota.", ctx.motivoIndisponivel for the unavailable case, "Esta nota é de outro ambiente da SEFAZ (produção ou homologação) e não pode receber evento no ambiente ativo.", "Chave de acesso inválida.", "Nota emitida pela própria empresa: não há manifestação.".

    4. Create nfe-manifestacao-conclusiva.service.ts: @Injectable NfeManifestacaoConclusivaService with constructor(prisma: PrismaService, config: ConfigService) and a Nest Logger. Import the transport helpers from ./nfe-manifestacao.util (assinarEvento, cabecalhosEvento, CSTAT_LOTE_PROCESSADO, eDuplicidade, formatarDhEvento, interpretarRetEnvEvento, montarEnvelopeEvento, registradoOuDuplicado, urlRecepcaoEvento, VersaoSoapEvento), ambiente helpers from ./nfe-distribuicao.util (lerAmbienteNfe, montarOpcoesTls, origemNfe, tpAmbNfe) and certificate helpers from ./nfse-nacional-cert.util, exactly like the ciencia service.
    - disponibilidade(): synchronous, never throws, never logs the certificate. Flag must equal the exact text true (D-07); then carregarCertNfseNacional(this.config) inside try/catch and the CNPJ reduced to digits must have 14 digits. Returns { disponivel, motivo, ambiente, origemAmbiente, cnpj }. PT-BR motivos: "A manifestação do destinatário está desligada nesta loja." and "Esta loja não tem o certificado digital A1 configurado." (also used for a bad CNPJ).
    - manifestar(id, tipo, justificativa?): order is (1) validate tipo and justification with validarJustificativa, throwing BadRequestException (justification required only for nao_realizada and forbidden otherwise); (2) disponibilidade, ServiceUnavailableException(motivo) when unavailable; (3) prisma.notaEntrada.findFirst by id selecting id, tipo, origem, chaveAcesso, canceladaEm, manifestacaoStatus, atualizadoEm, NotFoundException when absent; (4) avaliarElegibilidade with agora = new Date(Date.now()), mapping codigo registrada and enviando to ConflictException and every other block to UnprocessableEntityException(motivo); (5) atomic claim with prisma.notaEntrada.updateMany exactly as the behavior list describes, count 0 gives ConflictException "Já existe um envio em andamento ou a resposta já foi registrada para esta nota." (D-10); (6) build, sign and wrap with montarEventoManifestacao, assinarEvento, montarEnvelopeEvento inside try/catch; on failure release the claim and throw InternalServerErrorException with a generic message; idLote is the Date.now() digits followed by 00 cut to the last 15 characters, dhEvento via formatarDhEvento(new Date(Date.now())); (7) build the https.Agent with montarOpcoesTls plus the optional NFE_DISTRIBUICAO_CA_PEM / NFE_DISTRIBUICAO_CA_PATH via lerPemOpcional, soapVersao from NFE_DISTRIBUICAO_SOAP_VERSAO (1.1 else 1.2), and axios.post with the same options as the ciencia (httpsAgent, headers from cabecalhosEvento, timeout 30000, responseType text, maxContentLength 20 MiB, validateStatus always true); duplicate this small HTTP block instead of refactoring the ciencia service (D-02); (8) network error, HTTP other than 200 or unparsable body: release the claim to erro with "Falha de comunicação com a SEFAZ. Confira antes de tentar de novo." and throw BadGatewayException with the same text; (9) lote not 128, event missing or cStat not accepted by registradoOuDuplicado: set status erro with textoErroSefaz and throw UnprocessableEntityException("A SEFAZ rejeitou o evento: " + that text); (10) accepted: final updateMany with registrada, manifestacaoEm new Date(Date.now()), manifestacaoProtocolo from extrairProtocoloEvento (null when absent), manifestacaoUltimoErro null; a failing final write is caught, logs only the Prisma code (/^P\d{4}$/ else "desconhecido") and throws InternalServerErrorException "O evento foi aceito pela SEFAZ, mas não foi possível gravar o resultado. Aguarde alguns minutos e tente de novo: a SEFAZ acusará duplicidade e a tela será atualizada."; return { ok: true, tipo, duplicada: eDuplicidade(cStat) }.
    - Releases use updateMany with where id and manifestacaoStatus enviando so they never overwrite another state, wrapped in try/catch.
    - Logging (D-11): one log line per attempt of the form "Manifestacao NF-e (ambiente): tipo=<code> resultado=<registrada|duplicada|rejeitada|rede|erro>."; warnings only carry err.code matched against /^[A-Z0-9_]{1,40}$/ else "desconhecido". Never the chave, CNPJ, XML, PEM, justification, motivo or the error object.

    5. Run the verify line; fix until green. Commit this task: stage exactly the six paths in files (git add with explicit paths), message "feat(nfe-entrada): migration, util e servico da manifestacao conclusiva do destinatario", trailer Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> (D-15).
  </action>
  <verify>
    <automated>DATABASE_URL=postgresql://nao:usado@127.0.0.1:1/descartavel npx prisma validate --schema apps/backend/prisma/schema.prisma && DATABASE_URL=postgresql://nao:usado@127.0.0.1:1/descartavel npx prisma generate --schema apps/backend/prisma/schema.prisma && npm --prefix apps/backend run test -- nfe-manifestacao --no-coverage && (cd apps/backend && npx tsc --noEmit -p tsconfig.json) && test "$(awk '/^model NotaEntrada \{/,/^\}/' apps/backend/prisma/schema.prisma | grep -c 'manifestacao')" = "6" && test "$(grep -v '^--' apps/backend/prisma/migrations/20261212120000_add_nota_entrada_manifestacao/migration.sql | grep -c 'ADD COLUMN IF NOT EXISTS')" = "6" && ! grep -v '^--' apps/backend/prisma/migrations/20261212120000_add_nota_entrada_manifestacao/migration.sql | grep -qE 'NOT NULL|DROP|DELETE|INSERT|UPDATE|ALTER COLUMN' && git diff --quiet HEAD -- apps/backend/src/modules/integrations/nfse/nfe-manifestacao.util.ts apps/backend/src/modules/integrations/nfse/nfe-manifestacao.service.ts apps/backend/src/modules/integrations/nfse/nfe-manifestacao.test.ts</automated>
    Gates: schema count [HEAD=0 EXPECT==6]; migration ADD COLUMN count [HEAD=0 (file absent) EXPECT==6]; migration forbidden-keyword gate [HEAD=absent file EXPECT exit 0 (no match)]; ciencia files diff gate [HEAD=0 EXPECT==0, invariant guard for D-02]; the existing nfe-manifestacao.test.ts suite passes at HEAD (together with cobranca-notas-entrada it ran 72 tests, 2 suites) and its tests must all still pass untouched.
  </verify>
  <done>Six nullable columns exist in schema and migration (never applied to any database); the util and service pass the matrix above including 210200/210220/210240 constants, xJust 15 to 255, 135/136/573 handling, origem-by-ambiente, own-CNPJ/NFS-e/cancelled blocks, atomic claim and log hygiene; the three ciencia files have no diff against HEAD; tsc clean; committed with the D-15 rules.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Manifestation route, DTO, list availability and module wiring</name>
  <files>apps/backend/src/modules/integrations/nfse/nfse.module.ts, apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts, apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts, apps/backend/src/modules/cobranca/dto/manifestar-nota-entrada.dto.ts, apps/backend/src/modules/cobranca/cobranca-notas-entrada.test.ts</files>
  <read_first>
    apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts
    apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts
    apps/backend/src/modules/cobranca/cobranca-notas-entrada.test.ts
    apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.service.ts
    apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.util.ts
  </read_first>
  <behavior>
    - listar response gains a top-level manifestacao block { disponivel, motivo, ambiente } built from disponibilidade() (never the CNPJ, never the certificate); with the store unavailable the block says disponivel false with the motivo and the call does not throw.
    - Each item gains manifestacaoTipo, manifestacaoStatus, manifestacaoUltimoErro (only when status is erro, else null), podeManifestar and motivoSemManifestar (null when allowed), computed with avaliarElegibilidade; the chaveAcesso is selected for that computation but never returned (Object.keys of an item never include chaveAcesso, the response JSON never contains the key or the CNPJ).
    - The select still never includes xml; where.origem is still { not: "sefaz-hom" } and the count uses the same where (existing behavior untouched, D-04).
    - A sefaz NF-e in a producao ambiente with an available store has podeManifestar true; the same note under homologacao has false with the other-ambiente motivo; NFS-e, cancelled, registrada and own-CNPJ notes are false with their motivo.
    - CobrancaNotasEntradaService.manifestar(id, dto) delegates to NfeManifestacaoConclusivaService.manifestar(id, dto.tipo, dto.justificativa) and returns its result.
    - Controller: POST notas-entrada/:id/manifestacao with HttpCode 200, ParseIntPipe on id, no @Public, no UseGuards on the handler or the class (same guard as the GET routes, D-03).
    - DTO through the real ValidationPipe (transform, whitelist, forbidNonWhitelisted): tipo outside the three values is 400; nao_realizada without justificativa, with 14 or with 256 characters, or with a non-string is 400; confirmacao and desconhecimento without justificativa pass; an unknown extra key is 400; nao_realizada with 15 to 255 characters passes.
  </behavior>
  <action>
    Implement per D-01, D-03, D-07, D-08, D-09 and D-14 (backend half). Update the existing tests first, then the code.

    1. nfse.module.ts: import NfeManifestacaoConclusivaService and add it to providers and to exports (it needs only PrismaService and ConfigService, already available to the module like NfeManifestacaoService). Do not edit anything else there.

    2. Create dto/manifestar-nota-entrada.dto.ts: class ManifestarNotaEntradaDto with tipo decorated IsIn(TIPOS_MANIFESTACAO) and the PT-BR message "tipo deve ser confirmacao, desconhecimento ou nao_realizada.", and an optional justificativa decorated with ValidateIf (only when tipo equals nao_realizada), IsString and Length(15, 255) with the message "A justificativa deve ter de 15 a 255 caracteres.". Import TIPOS_MANIFESTACAO from the nfse util so the list of values has one source. The service already rejects a justification sent with the other two tipos, so the DTO needs no extra rule for that.

    3. cobranca-notas-entrada.service.ts: add a fourth constructor parameter, the NfeManifestacaoConclusivaService (required, not optional). Extend NotaEntradaLista and ListaNotasEntrada with the fields in the behavior list. In listar extend the select with chaveAcesso, manifestacaoTipo, manifestacaoStatus, manifestacaoUltimoErro and atualizadoEm; call disponibilidade() once per request and build the avaliarElegibilidade context once (agora = new Date(Date.now()), origemAmbiente and cnpjProprio from the availability result); map every row. Leave the where construction, ORIGEM_HOMOLOGACAO, carregar, baixarXml and gerarPdf untouched. Add manifestar(id, dto) delegating to the manifestation service. Update the class doc comment: the list stays read-only, and the one write path is the manifestation POST which talks to SEFAZ, never to the Athos.

    4. cobranca-notas-entrada.controller.ts: add the POST handler for notas-entrada/:id/manifestacao calling entradaService.manifestar(id, dto) and returning its body. Keep the class free of guards and decorators beyond what the GET handlers have. Update the class doc comment accordingly.

    5. cobranca-notas-entrada.test.ts: update montar() to pass a fake fourth argument whose disponibilidade returns a store-unavailable result by default and whose manifestar is a jest.fn; make it overridable per test. Update the existing exact-shape expectation of the first list item with the new fields. Add the cases from the behavior list, including: the response JSON never contains the test key, the test CNPJ or chaveAcesso; the controller metadata assertions (POST path, HttpCode 200, IS_PUBLIC_KEY undefined, no guards metadata on handler and class); the ValidationPipe matrix; delegation of manifestar. Keep every existing assertion that still applies.

    6. Run the verify line; fix until green. Commit this task with explicit paths (the five files), message "feat(nfe-entrada): rota de manifestacao e disponibilidade na lista", trailer Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> (D-15).
  </action>
  <verify>
    <automated>npm --prefix apps/backend run test -- cobranca-notas-entrada nfe-manifestacao --no-coverage && (cd apps/backend && npx tsc --noEmit -p tsconfig.json) && test "$(grep -c '@Post("notas-entrada/:id/manifestacao")' apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts)" = "1" && test "$(grep -c 'NfeManifestacaoConclusivaService' apps/backend/src/modules/integrations/nfse/nfse.module.ts)" = "3"</automated>
    Gates: route decorator count [HEAD=0 EXPECT==1]; module references count [HEAD=0 EXPECT==3 (import, providers, exports)]; baseline 72 tests at HEAD for the two matched suites, all must still pass (the entrada suite is edited, not weakened).
  </verify>
  <done>POST /cobranca/notas-entrada/:id/manifestacao exists behind the same guard as the other notas-entrada routes; the list reports availability and per-note eligibility without leaking the key or CNPJ; a store without certificate or flag lists normally with disabled state; the existing list/xml/pdf behavior and tests still pass; committed with the D-15 rules.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Batch ZIP of entry notes (backend)</name>
  <files>apps/backend/src/modules/cobranca/dto/baixar-notas-entrada-zip.dto.ts, apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts, apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts, apps/backend/src/modules/cobranca/cobranca-notas-entrada.zip.test.ts</files>
  <read_first>
    apps/backend/src/modules/cobranca/cobranca-notas.controller.ts
    apps/backend/src/modules/cobranca/dto/baixar-notas-zip.dto.ts
    apps/backend/src/modules/cobranca/zip-store.util.ts
    apps/backend/src/modules/cobranca/cobranca-notas.zip.test.ts
    apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts
  </read_first>
  <behavior>
    Service tests in cobranca-notas-entrada.zip.test.ts with fake prisma (notaEntrada.findMany), fake DanfsePdf and DanfePdf services and jest.spyOn(zipStore, "criarZipStore") exactly like cobranca-notas.zip.test.ts (no SEFAZ, no Athos, no real PDF):
    - Z1 one NFS-e with full XML: entries Entrada-NFSe-10.pdf and Entrada-NFSe-10.xml, no LEIA-ME.txt, ZIP name Entrada-NFSe-10.zip.
    - Z2 NF-e plus NFS-e: Entrada-NFe-20.pdf/.xml and Entrada-NFSe-10.pdf/.xml, ZIP name notas-entrada-AAAA-MM-DD.zip using the Sao Paulo day from the mocked Date.now; the DANFE is generated with { xml, cancelada } like the single PDF route and the NFS-e with danfse.gerar(xml).
    - Z3 NF-e with xmlCompleto false (somente resumo) and a note with empty or null xml are skipped: no PDF generation for them, one LEIA-ME.txt line each naming the note number or id and the reason, the other notes still zipped.
    - Z4 an id missing from the database (or origem sefaz-hom, which the query excludes) gives a LEIA-ME line; findMany is called with where id in the deduplicated ids and origem { not: "sefaz-hom" }, and its select never includes chaveAcesso.
    - Z5 DANFE failure: the XML is still included, a LEIA-ME line says the PDF could not be generated, the warn log has no XML and no chave, only the id.
    - Z6 two notes with the same number get names Entrada-NFe-5 and Entrada-NFe-5-2 (pdf and xml share the base); repeated ids in the request count once.
    - Z7 empty ids and more than 50 ids (after deduplication) give BadRequestException; every selected note unavailable gives NotFoundException "Nenhum arquivo disponível para as notas selecionadas.".
    - Z8 XML entry bytes equal Buffer.from(xml, "utf8") including accents; PDF generation runs sequentially (never two in flight); the log line has counts only.
    Controller tests: POST notas-entrada/zip metadata (method POST, HttpCode 200, not public, no guards), response headers application/zip, Content-Disposition attachment with the service filename and Content-Length, and the real ValidationPipe on the DTO: ids missing, empty, not an array, 51 items, zero, negative, non-integer, above 2147483647, an extra key are all 400; 1 to 50 valid ids pass.
  </behavior>
  <action>
    Implement D-16, D-03 and D-12, reusing the existing pattern without a new dependency.

    1. Create dto/baixar-notas-entrada-zip.dto.ts: class BaixarNotasEntradaZipDto with ids decorated IsArray, ArrayMinSize(1), ArrayMaxSize(50), IsInt each, Min(1) each and Max(2147483647) each, with PT-BR messages in the style of the existing zip DTO (for example "Selecione de 1 a 50 notas.").

    2. cobranca-notas-entrada.service.ts: add gerarZip(dto) returning { zip, nomeArquivo }. Deduplicate ids keeping request order; 0 or more than LIMITE_NOTAS_ZIP (import the existing constant from ./cobranca-notas.service, already imported there for sanearNomeArquivo) throws BadRequestException with the same messages as the issued-notes ZIP ("Selecione ao menos uma nota." and "Selecione no máximo 50 notas por arquivo ZIP."). Read all notes with one prisma.notaEntrada.findMany (where id in ids and origem not sefaz-hom; select id, tipo, numero, xml, xmlCompleto, canceladaEm, never chaveAcesso). Walk the requested ids in order, strictly sequential awaits. Per note: absent gives a pending line "Nota de entrada {id}: não encontrada."; xmlCompleto false or xml null or blank gives "{NF-e|NFS-e} {numero or id}: somente resumo (XML completo indisponível)." and the note is skipped without generating a PDF; otherwise reserve a unique base name from the existing private nomeBase(tipo, numero, id) (Entrada-NFe-12345 or Entrada-NFSe-239, so the files carry exactly the names of the single downloads) with a -2, -3 suffix on repeats shared by the pdf and the xml, generate the PDF the same way gerarPdf does (danfePdfService.gerarDanfe with xml and cancelada for nfe, danfseNacionalPdfService.gerar(xml) for nfse); a PDF failure adds "{NF-e|NFS-e} {numero}: PDF não pôde ser gerado; o XML foi incluído." and logs only the note id and the error name; always add the XML entry with the stored bytes. No entries at all gives NotFoundException("Nenhum arquivo disponível para as notas selecionadas."). With pending lines append LEIA-ME.txt using the same header text as the issued-notes ZIP ("Itens não incluídos neste arquivo" and one "- " line per item). Build with criarZipStore from ./zip-store.util imported by name so the spy in the test works. ZIP filename: base plus .zip when a single note was requested and zipped, else notas-entrada-AAAA-MM-DD.zip using a small local helper for the Sao Paulo day computed from new Date(Date.now()) minus three hours (same fixed UTC-3 rule as meiaNoiteSaoPaulo in this file; do not import the Athos service). Log one line with counts only (requested, files, pending).

    3. cobranca-notas-entrada.controller.ts: add the POST handler for notas-entrada/zip (HttpCode 200, Body DTO, Res) that sets Content-Type application/zip, Content-Disposition attachment with the filename and Content-Length, then sends the buffer, mirroring CobrancaNotasController.gerarZip. No guards, no @Public. The class comment already lists the writes from Task 2; add the ZIP read route to it.

    4. Create cobranca-notas-entrada.zip.test.ts with the cases above (fake collaborators, new CobrancaNotasEntradaService with four arguments, the fourth a bare fake because the ZIP never calls it). Do not edit cobranca-notas-entrada.test.ts here.

    5. Run the verify line; fix until green. Commit with explicit paths (the four files), message "feat(nfe-entrada): ZIP em lote das notas de entrada", trailer Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> (D-15).
  </action>
  <verify>
    <automated>npm --prefix apps/backend run test -- cobranca-notas-entrada cobranca-notas.zip --no-coverage && (cd apps/backend && npx tsc --noEmit -p tsconfig.json) && test "$(grep -c '@Post("notas-entrada/zip")' apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts)" = "1"</automated>
    Gates: route decorator count [HEAD=0 EXPECT==1]; the existing issued-notes zip suite (cobranca-notas.zip) must stay green, proving the shared zip util and constants were not disturbed.
  </verify>
  <done>POST /cobranca/notas-entrada/zip returns a STORE ZIP of XML + PDF per note with the single-download names, at most 50 notes, LEIA-ME.txt listing skipped and failed notes, behind the same guard as the other notas-entrada routes; no real SEFAZ or PDF engine in any test; committed with the D-15 rules.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 4: Frontend buttons, dialog, pills, checkboxes, ZIP button, proxies and check script</name>
  <files>apps/frontend/src/app/api/cobranca/notas-entrada/[id]/manifestacao/route.ts, apps/frontend/src/app/api/cobranca/notas-entrada/zip/route.ts, apps/frontend/src/app/notas-entrada/notas-entrada-util.ts, apps/frontend/src/app/notas-entrada/notas-entrada-lista.tsx, apps/frontend/src/app/notas-entrada/manifestacao-dialogo.tsx, apps/frontend/scripts/checar-notas-entrada.mjs</files>
  <read_first>
    apps/frontend/src/app/notas-entrada/notas-entrada-util.ts
    apps/frontend/src/app/notas-entrada/notas-entrada-lista.tsx
    apps/frontend/scripts/checar-notas-entrada.mjs
    apps/frontend/src/app/api/cobranca/notas/zip/route.ts
    apps/frontend/src/app/api/cobranca/notas-entrada/[id]/[arquivo]/route.ts
    apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx
    apps/frontend/src/app/contas-receber/_componentes/notas-fiscais.tsx
  </read_first>
  <behavior>
    Check-script cases (node apps/frontend/scripts/checar-notas-entrada.mjs, written first and seen failing):
    - normalizarRespostaEntradas keeps the new item fields (manifestacaoTipo, manifestacaoStatus, manifestacaoUltimoErro, podeManifestar, motivoSemManifestar) defensively typed, defaults them for old payloads, and returns a manifestacao block; invalid bodies yield itens [], total 0, truncado false and manifestacao { disponivel false, motivo "Manifestação indisponível.", ambiente null }; the existing assertions are updated for the new key, not removed.
    - OPCOES_MANIFESTACAO lists exactly Confirmar (confirmacao), Desconheço (desconhecimento), Não realizada (nao_realizada).
    - normalizarJustificativa and validarJustificativa mirror the backend rule (accent fold, printable ASCII only, whitespace collapse, trim, 15 to 255 after normalization) with the same sample cases as the backend test: "Mercadoria não recebida" gives "Mercadoria nao recebida" (23 characters, valid); 14 characters invalid; 256 invalid; padding and emoji do not count.
    - montarCorpoManifestacao gives { tipo } for confirmacao and desconhecimento and { tipo, justificativa } with the trimmed text for nao_realizada; unknown tipo gives null.
    - acoesManifestacao: NFS-e and cancelled hide everything; status registrada hides the buttons and returns the selo (Confirmada pa-pill-success, Desconhecida pa-pill-danger, Não realizada pa-pill-warning); status enviando shows the buttons disabled with "Envio em andamento." and a warning selo; store unavailable shows the buttons disabled with the store motivo; podeManifestar false shows them disabled with the item motivo; otherwise enabled, with the last error carried when status is erro.
    - situacaoEntrada adds the manifestation pill for registrada NF-e and its existing outputs are unchanged for items without manifestation fields.
    - mensagemErroManifestacao prefers the Nest message (string or array) over error, then error, then a PT-BR fallback with the HTTP status; status 0 gives "Falha na conexão."; 401 gives "Sessão de administrador necessária.".
    - montarPayloadZipEntrada drops repeats and non-positive or non-integer ids and returns { ids }; LIMITE_NOTAS_ZIP_ENTRADA is 50.
    - Proxy contracts (static): both new routes call requireAdminSession before backendFetch, export POST and no GET; the manifestacao route has the id regex for 1 to 10 digits, the closed tipo list confirmacao/desconhecimento/nao_realizada, forwards only tipo and justificativa and never stringifies the raw body; the zip route has the 50 limit, forwards only ids, never stringifies the raw body and answers application/zip. These two routes are not added to the existing GET-only loop (they read the JSON body).
  </behavior>
  <action>
    Implement D-01, D-03, D-05, D-06, D-08, D-14 and D-16 (frontend half). All visible text in Brazilian Portuguese with accents. Write the check-script cases first, see them fail, then implement.

    1. notas-entrada-util.ts (no imports, erasable TypeScript only): extend NotaEntradaItem and RespostaEntradas as in the behavior list; export TipoManifestacao, OPCOES_MANIFESTACAO (rotulo and tipo), JUSTIFICATIVA_MIN and JUSTIFICATIVA_MAX, normalizarJustificativa, validarJustificativa, montarCorpoManifestacao, acoesManifestacao, mensagemErroManifestacao, montarPayloadZipEntrada, LIMITE_NOTAS_ZIP_ENTRADA and a texto per tipo for the dialog title and body. normalizarJustificativa must implement the same steps as the backend function of the same name (NFD, remove combining marks U+0300 to U+036F, anything outside U+0020 to U+007E becomes a space, collapse, trim); say in a comment that the two must stay in sync. Extend situacaoEntrada with the manifestation pill. Keep every existing export working.

    2. Create the proxy apps/frontend/src/app/api/cobranca/notas-entrada/[id]/manifestacao/route.ts, POST only, following the existing proxies: requireAdminSession first (401 JSON in PT-BR), id must match the 1 to 10 digit regex, body read with req.json().catch, tipo must be in the closed list, justificativa required as a string of at most 1000 characters only for nao_realizada (the backend does the definitive 15 to 255 check), build a fresh object with only tipo and justificativa, backendFetch POST to /cobranca/notas-entrada/{id}/manifestacao with Content-Type application/json, pass the backend JSON and status through, 502 JSON on network failure. Create apps/frontend/src/app/api/cobranca/notas-entrada/zip/route.ts modeled on api/cobranca/notas/zip/route.ts: body must be an object with ids, an array of 1 to 50 positive integers up to 2147483647 (repeats removed), forward only { ids }, pass the binary through with the backend Content-Disposition (default notas-entrada.zip) and Content-Type application/zip, pass JSON errors through with their status.

    3. Create manifestacao-dialogo.tsx (client component): props item, tipo, ambiente, onFechar, onConcluida. Bootstrap markup like colar-lista-modal.tsx (modal-backdrop show plus modal d-block with role dialog, aria-modal, aria-labelledby), title from the tipo, a summary of the note (NF-e number and emitente name), a warning alert that always says the answer is registered at SEFAZ in the company name and cannot be undone (D-05), an extra line when ambiente is homologacao saying it goes to the SEFAZ homologacao environment, and for nao_realizada a labelled textarea with live counter "{n}/255 (mínimo 15)" using validarJustificativa. Buttons Cancelar and Confirmar envio; the confirm button is disabled while the justification is invalid or while sending, and a ref guard prevents a second submit. On confirm POST the proxy with montarCorpoManifestacao; success calls onConcluida; failure shows mensagemErroManifestacao in an alert with role alert inside the dialog and keeps it open so the operator can retry or cancel (D-06). Escape and Cancelar close it unless sending. Render server texts only as React text, never as HTML.

    4. notas-entrada-lista.tsx: (a) manifestation: for each row call acoesManifestacao(item, dados.manifestacao); render the three buttons (labels from OPCOES_MANIFESTACAO, small outlined buttons, in a second line of the actions cell) with disabled state and the reason as title when disabled; show the last SEFAZ error under them when present; the selo from situacaoEntrada appears in the Situação column; clicking a button opens the dialog for that item and tipo; onConcluida closes it and reloads the list. Above the table show a small info alert with the store motivo when buttons are shown but the store is unavailable, and a warning alert "Ambiente de homologação da SEFAZ: as respostas enviadas aqui não valem como manifestação real." when manifestacao.disponivel and ambiente is homologacao and at least one NF-e row shows buttons (D-04, D-08). (b) ZIP: add a leading checkbox column (header checkbox with aria-label "Selecionar todas as notas da lista" toggling every row of the loaded list, row checkbox with an aria-label naming the note), a selecionadas state of ids that is intersected with the currently loaded rows, and at the bottom an action bar like notas-fiscais.tsx (pa-actionbar) showing "{n} nota(s) selecionada(s)", the button "Baixar Selecionadas (ZIP)" that calls baixarArquivo on /api/cobranca/notas-entrada/zip with a POST JSON body from montarPayloadZipEntrada, the fallback file name notas-entrada.zip and the shared baixando state ("Baixando..."), a "Limpar Seleção" link button, and the limit warning "Selecione no máximo 50 notas por arquivo ZIP." with the button disabled above 50. Errors reuse the existing erroDownload alert. Rows without full XML stay selectable (the backend lists them in LEIA-ME.txt).

    5. checar-notas-entrada.mjs: implement the behavior cases; update the invalid-body assertion for the new manifestacao key; add the two proxy contract cases.

    6. Run the verify line, fix until green. Commit with explicit paths (the six files; the new route directories are created by this task so their route.ts files are staged by path), message "feat(nfe-entrada): botoes de manifestacao e ZIP em lote na tela", trailer Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> (D-15). Do not stage next-env.d.ts or any file outside the list.
  </action>
  <verify>
    <automated>node apps/frontend/scripts/checar-notas-entrada.mjs && node apps/frontend/scripts/checar-shell-rotas.mjs && npx tsc --noEmit -p apps/frontend/tsconfig.json && test "$(grep -c 'requireAdminSession(' 'apps/frontend/src/app/api/cobranca/notas-entrada/[id]/manifestacao/route.ts')" = "1" && test "$(grep -c 'requireAdminSession(' apps/frontend/src/app/api/cobranca/notas-entrada/zip/route.ts)" = "1" && test "$(grep -c dangerouslySetInnerHTML apps/frontend/src/app/notas-entrada/manifestacao-dialogo.tsx apps/frontend/src/app/notas-entrada/notas-entrada-lista.tsx | grep -v ':0' | wc -l)" = "0"</automated>
    Gates: requireAdminSession call count per new route [HEAD=route absent EXPECT==1]; files with dangerouslySetInnerHTML among the two UI files [HEAD=0 (dialog absent, list has none) EXPECT==0, regression guard]; checar-shell-rotas and frontend tsc are clean at HEAD (baseline) and must stay clean.
  </verify>
  <done>On /notas-entrada the NF-e rows show Confirmar / Desconheço / Não realizada with the irreversibility dialog, justification counter, SEFAZ reason on rejection, pills after acceptance, disabled-with-reason states for unavailable stores and other ambientes; rows have checkboxes and the Baixar Selecionadas (ZIP) button downloads through the new proxy; both proxies and every pure function are covered by the check script; tsc clean; committed with the D-15 rules.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| browser to Next proxy | operator input (tipo, justification, id list) crosses with the admin session cookie (SameSite strict) |
| Next proxy to backend | internal API key header; body re-built from an allowlist |
| backend to SEFAZ | irreversible fiscal event signed with the company A1 certificate over mTLS |
| SEFAZ to backend and UI | third-party text (xMotivo) is stored and rendered |
| migration to database | DDL runs on each store when the new image starts |

## STRIDE Threat Register

Threat IDs continue the phase numbering (no earlier plan of this quick task exists). T-cmy-SC is reserved and kept.

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-cmy-01 | Elevation of Privilege | POST manifestacao and zip routes | high | mitigate | Proxy requireAdminSession before backendFetch (cookie SameSite strict); backend global InternalAuthGuard, no @Public; tests assert no public metadata and no extra guards (D-03); closed tipo list; confirmation dialog (D-05) |
| T-cmy-02 | Tampering | event sent to the wrong ambiente | critical | mitigate | Single lerAmbienteNfe read drives URL, tpAmb and origem; claim where clause requires origem equal origemNfe(ambiente); avaliarElegibilidade blocks other-ambiente notes; tests cover both directions (D-04, D-07) |
| T-cmy-03 | Tampering | duplicate or concurrent conclusive events | high | mitigate | Atomic updateMany claim to enviando with 5-minute staleness takeover; count 0 gives 409 and no post; SEFAZ 573 treated as already registered; button disabled while sending (D-06, D-10) |
| T-cmy-04 | Information Disclosure | logs, errors, responses | high | mitigate | Only tipo code, ambiente and err.code logged; sanearTextoSefaz strips PEM and control chars; release and error paths never copy the axios error; tests grep logs, responses and update data for chave, CNPJ, justification and PEM (D-11) |
| T-cmy-05 | Tampering | xJust XML injection | high | mitigate | Justification normalized to printable ASCII, length 15 to 255 after normalization, XML-escaped; DTO, util and frontend all validate; forbidden for the other two tipos |
| T-cmy-06 | Spoofing | event for NFS-e, cancelled, own-company or malformed-key notes | medium | mitigate | avaliarElegibilidade evaluated both in the list and again in manifestar; chaveNfeValida plus CNPJ-in-key check (D-09) |
| T-cmy-07 | Denial of Service | SEFAZ slow or unreachable, large ZIP | medium | mitigate | 30 s timeout, 20 MiB response cap, no retry loop, stale claim release; ZIP capped at 50 notes, sequential PDF generation, STORE zip in memory like the issued-notes ZIP |
| T-cmy-08 | Tampering | third-party xMotivo shown in UI | low | mitigate | Sanitized and cut to 200 characters server-side; rendered as React text only (no HTML injection); dialog shows it inside role alert |
| T-cmy-09 | Tampering | migration touching data or production | medium | mitigate | Six nullable ADD COLUMN IF NOT EXISTS statements only, grep gate rejects other statements; executor never runs migrate or db push, only validate/generate with a throwaway URL (D-13) |
| T-cmy-10 | Information Disclosure | ZIP exposing hom notes or other data | low | mitigate | findMany excludes origem sefaz-hom, selects only id, tipo, numero, xml, xmlCompleto, canceladaEm; same guards as single downloads (D-16) |
| T-cmy-SC | Tampering | npm/pip/cargo installs | high | accept | No package is added or upgraded in this plan (STORE zip util and existing libraries only), so the legitimacy gate has nothing to check |
</threat_model>

<verification>
Run from the repository root, in this order:
1. DATABASE_URL=postgresql://nao:usado@127.0.0.1:1/descartavel npx prisma validate --schema apps/backend/prisma/schema.prisma
2. npm --prefix apps/backend run test -- nfe-manifestacao cobranca-notas-entrada cobranca-notas.zip --no-coverage
3. (cd apps/backend && npx tsc --noEmit -p tsconfig.json)
4. node apps/frontend/scripts/checar-notas-entrada.mjs && node apps/frontend/scripts/checar-shell-rotas.mjs
5. npx tsc --noEmit -p apps/frontend/tsconfig.json
6. git diff --quiet HEAD -- apps/backend/src/modules/integrations/nfse/nfe-manifestacao.util.ts apps/backend/src/modules/integrations/nfse/nfe-manifestacao.service.ts apps/backend/src/modules/integrations/nfse/nfe-manifestacao.test.ts [HEAD=0 EXPECT==0, invariant for D-02]
7. git status --short shows none of the forbidden paths of D-15 staged by this task.

Manual homologacao exercise (user, after deploy, not part of the automated gate): see the facts in the objective; with the ambiente in homologacao the UI shows the buttons disabled for sefaz notes and the exercise is a direct POST with the internal key against a sefaz-hom note id.

Source coverage audit:
GOAL | quick description | NF-e entry manifestation buttons on /notas-entrada | T1-T4 | COVERED
CONTEXT | D-01 | three buttons, 210200/210220/210240, xJust 15-255, constants + unit test | T1, T2, T4 | COVERED
CONTEXT | D-02 | ciencia unchanged | T1 (diff gate) | COVERED
CONTEXT | D-03 | same guard, not admin-only | T2, T3, T4 | COVERED
CONTEXT | D-04 | ambiente logic, homologacao first | T1, T4 | COVERED
CONTEXT | D-05 | irreversibility dialog | T4 | COVERED
CONTEXT | D-06 | one response, pills, rejection reason | T1, T4 | COVERED
CONTEXT | D-07 | same flag, cert, ambiente, origem separation | T1 | COVERED
CONTEXT | D-08 | unavailable store disabled with reason, via list | T2, T4 | COVERED
CONTEXT | D-09 | own CNPJ, NFS-e, cancelled | T1, T2 | COVERED
CONTEXT | D-10 | no double submission | T1, T4 | COVERED
CONTEXT | D-11 | log hygiene | T1 | COVERED
CONTEXT | D-12 | no real SEFAZ in tests | T1, T3 | COVERED
CONTEXT | D-13 | additive migration, never prod | T1 | COVERED
CONTEXT | D-14 | both stores, proxy + check script | T4 | COVERED
CONTEXT | D-15 | commit rules | T1-T4 | COVERED
CONTEXT | D-16 | batch ZIP scope addition | T3, T4 | COVERED
REQ | QUICK-261212-cmy | all of the above | T1-T4 | COVERED
RESEARCH | none (no research phase) | n/a | n/a | n/a
</verification>

<success_criteria>
- Every NF-e entry note can be answered Confirmar, Desconheço or Não realizada (with justification) from /notas-entrada, once, with the SEFAZ reason shown on rejection and pills after acceptance.
- Stores without certificate or flag, other ambientes, NFS-e, cancelled and own-company notes show disabled or no buttons and never reach SEFAZ.
- The automatic ciencia code and tests have no diff; all backend suites, both tsc runs and the frontend check scripts pass; no test touches SEFAZ.
- Selected entry notes download as one ZIP (max 50, XML + PDF, LEIA-ME for skipped notes) through the same guards.
- The migration is additive and was never applied to any database by the executor.
</success_criteria>

<output>
Create `.planning/quick/261212-cmy-manifestacao-conclusiva-nf-e-entrada/261212-cmy-SUMMARY.md` when done
</output>
