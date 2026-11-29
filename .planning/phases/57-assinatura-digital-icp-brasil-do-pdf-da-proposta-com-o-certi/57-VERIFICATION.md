---
phase: 57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi
verified: 2026-11-29T00:43:23Z
status: human_needed
score: 7/7 requirements verified in code and tests; 3 human-verification items open (external validator, PDF reader visual, UI visual)
behavior_unverified: 0
overrides_applied: 0
covered_files: [".env.example", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-01-PLAN.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-01-SUMMARY.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-02-PLAN.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-02-SUMMARY.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-03-PLAN.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-03-SUMMARY.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-04-PLAN.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-04-SUMMARY.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-05-PLAN.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-05-SUMMARY.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-06-PLAN.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-06-SUMMARY.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-07-PLAN.md", ".planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-07-SUMMARY.md", "apps/backend/package.json", "apps/backend/prisma/migrations/20261128150000_add_proposta_pdf_assinado/migration.sql", "apps/backend/prisma/schema.prisma", "apps/backend/src/modules/integrations/nfse/nfse-nacional-cert.util.ts", "apps/backend/src/modules/propostas/__fixtures__/certificado-teste.ts", "apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts", "apps/backend/src/modules/propostas/propostas-assinatura.smoke.test.ts", "apps/backend/src/modules/propostas/propostas-assinatura.util.test.ts", "apps/backend/src/modules/propostas/propostas-assinatura.util.ts", "apps/backend/src/modules/propostas/propostas-deploy.env.test.ts", "apps/backend/src/modules/propostas/propostas-pdf.service.test.ts", "apps/backend/src/modules/propostas/propostas-pdf.service.ts", "apps/backend/src/modules/propostas/propostas.ciclo.test.ts", "apps/backend/src/modules/propostas/propostas.gerar.test.ts", "apps/backend/src/modules/propostas/propostas.service.test.ts", "apps/backend/src/modules/propostas/propostas.service.ts", "apps/frontend/scripts/checar-propostas-formatadores.mjs", "apps/frontend/src/app/propostas/[id]/page.tsx", "apps/frontend/src/app/propostas/_componentes/selo-assinatura.tsx", "apps/frontend/src/app/propostas/_shared/formatadores.ts", "apps/frontend/src/app/propostas/_shared/tipos.ts", "apps/frontend/src/app/propostas/page.tsx", "deploy/docker-compose.box.vps.yml", "deploy/docker-compose.vps.yml", "deploy/stack.env.example"]
covered_digest: "v4:sha256:666189524f94d7bb167f9f7a87e5c31a0d1cf7283e7c6e06e6ff2bf5b24c84e7"
human_verification:
  - test: "Validate a PAdES-signed test proposta (fictitious data, flag ON in a test environment) at validar.iti.gov.br with the real A1 e-CNPJ. If not approved, rotate PROPOSTA_ASSINATURA_PERFIL padrao -> sem-politica -> pbad as described in 57-ROTEIRO-ATIVACAO.md section 6."
    expected: "Validator reports the signature as valid, identifies BOM CUSTO PAPELARIA & GRAFICA RAPIDA LTDA / CNPJ 62.391.927/0001-57, and the chain is accepted."
    why_human: "External public service and real certificate; the repo cannot reach validar.iti.gov.br and must not use the real certificate in tests."
  - test: "Open the signed official PDF in a PDF reader (for example Adobe Reader) and inspect the signature panel and the last-page footer."
    expected: "Signature panel shows a valid signature with the e-CNPJ and no modification-permission warning (DocMDP P=1). The 'Assinado digitalmente por ... em DD/MM/AAAA HH:MM (horario de Brasilia)' text at 6.5 pt is legible and does not overlap the Chromium footer."
    why_human: "Visual clearance between the signature text and the Chromium footer depends on the rendered page and cannot be checked by grep."
  - test: "In /propostas (flag ON in a test environment, with and without a signed PDF): check the 'Assinado digitalmente' seal in the list and the detail header, the discreet motive text for unsigned proposals, and the warning banner when the certificate expires in under 30 days."
    expected: "Seal appears only when pdfAssinado is true. Motive text appears for unsigned PDFs (switched off, no certificate, emitted before signing, signing pending). Warning banner shows 'Certificado A1 vence em N dia(s).' when applicable."
    why_human: "Rendering and visual layout; the pure logic is covered by checar-propostas-formatadores.mjs."
---

# Phase 57: Assinatura digital ICP-Brasil do PDF da proposta com o certificado A1 - Verification Report

**Phase Goal:** Digitally sign (PAdES, ICP-Brasil) the OFFICIAL proposal PDF with the A1 e-CNPJ certificate already used by NFS-e Nacional, so a public body can validate it at validar.iti.gov.br or in a PDF reader. Company signature only, no handwritten image.
**Verified:** 2026-11-29T00:43:23Z
**Status:** human_needed
**Re-verification:** No (initial verification)
**Branch:** feat/fase-57-assinatura-icp

## Summary

No blocking gap was found. Every requirement P57-S1..S7 is implemented in the code, wired through the real emission, download and regeneration paths, and covered by tests that passed during this verification. The flag is OFF in every versioned file. The remaining open items are the three human checks that the phase's own design requires: validation at the external ITI site with the real certificate, a visual check in a PDF reader, and a visual check of the UI with a signed PDF.

## Goal Achievement

### Observable Truths (requirement contract)

ROADMAP.md defines no separate Success Criteria for Phase 57. The seven requirement IDs are the roadmap contract, and each is verified below.

| #   | Truth (requirement) | Status | Evidence |
| --- | ------------------- | ------ | -------- |
| 1 | P57-S1: official PDF signed in PAdES (SHA-256, chain included) with the NFS-e A1, valid at validar.iti.gov.br | VERIFIED (structure) + human item 1 | `propostas-assinatura.util.ts`: CadesPemSigner uses SHA-256 (OID 2.16.840.1.101.3.4.2.1) and `contentType`, `messageDigest`, `signingCertificateV2`, `sigPolicyId` 2.16.76.1.7.1.11.1.1; no `signingTime`. `SubFilter` ETSI.CAdES.detached for profile `padrao` (line 75). The chain is joined from the leaf and `PROPOSTA_ASSINATURA_CADEIA_PEM` (`juntarCertificados`). DocMDP P=1 and `/Perms` on the catalog (lines 235-293). Tests in `propostas-assinatura.util.test.ts` verify digest, RSA, chain and ByteRange; tampering one byte breaks the digest (case f). Chromium smoke passed. External acceptance is NOT verified here. |
| 2 | P57-S2: `PROPOSTA_ASSINATURA_ATIVA` on/off (default off); no certificate or off gives unsigned PDF with `assinado false`, and `gerar` never breaks | VERIFIED | `resolverConfigAssinatura` returns DESLIGADA unless `config.get("PROPOSTA_ASSINATURA_ATIVA") === "true"` (exact match, util line 510). SEM_CERTIFICADO returns the PDF unsigned with `assinado: false` and a log warning (`propostas-pdf.service.ts` ~line 233). All four versioned files set it to `false` (both composes use `${PROPOSTA_ASSINATURA_ATIVA:-false}`, `.env.example` and `stack.env.example` have `=false`). Tests: `propostas-pdf.service.test.ts` "flag ligada sem par PEM: guarda sem assinatura" and deploy contract `propostas-deploy.env.test.ts`. |
| 3 | P57-S3: visible text in the footer of the last page (company, CNPJ, date/time in Brasilia), no image | VERIFIED (code) + human item 2 | `montarTextoAssinatura` (util line ~306) builds "Assinado digitalmente por {empresa} - CNPJ {cnpj} em {DD/MM/AAAA HH:MM} (horario de Brasilia)". `assinarPdf` draws it on the last page (`paginas[length-1]`) at x=40, y=34, size 6.5, before the placeholder is added and before signing (lines 355-362). No image is drawn. Visual clearance is human item 2. |
| 4 | P57-S4: stored file is already signed; regeneration from snapshot signs deterministically; preview is never signed; old proposals untouched | VERIFIED | `gerarOficial` calls `assinarSeAtivo` before `armazenarPdf` (service line ~193-200), so the bucket receives the signed buffer. `obterPdf` serves the stored file without re-signing and regenerates only when the file is missing (propostas.service.ts ~586-606; ciclo tests lines 166, 203, 230). `gerarPrevia` and `gerarPreviaTemplate` contain no signing call (verified by inspection and by test "gerarPrevia ... sem /ByteRange e sem armazenar", line 763). Old proposals keep `pdfAssinado false` and are served as they are (ciclo line 230). |
| 5 | P57-S5: signing failure or expired certificate keeps the proposal issued; PDF not stored unsigned; warning in detail; retry on download; warning under 30 days | VERIFIED | `assinarSeAtivo` throws `PDF_INDISPONIVEL` 503 for INVALIDA before `armazenarPdf` (lines ~245-250). `gerar` catches the error, keeps status ENVIADA with `numeroProposta`, sets `pdfDisponivel false` and a fixed message (`propostas.service.ts` ~1270-1285). Test (h3) in `propostas.gerar.test.ts` line 263. Download retry: `propostas.ciclo.test.ts` line 243 "falha de assinatura no download: propaga o 503, nao grava nada e a nova tentativa regenera e assina". Expiry: `DIAS_AVISO_VENCIMENTO = 30`, status VENCENDO produces "Certificado A1 vence em N dia(s)." in the log and in `avisoCertificado`. Expired certificate yields the "certificado A1 vencido" message (test line 628). |
| 6 | P57-S6: "Assinado digitalmente" seal in the list and the detail when the stored PDF is signed | VERIFIED (code) + human item 3 | `SeloAssinatura` in `_componentes/selo-assinatura.tsx`. List: `page.tsx` line 166 `p.pdfAssinado === true ? <SeloAssinatura/>`. Detail: `[id]/page.tsx` line 304 via `estadoVisualAssinatura(proposta).assinada`, and `BannerAssinatura` at line 329. `estadoVisualAssinatura` is covered by `checar-propostas-formatadores.mjs` (all OK lines, exit 0). Backend: `pdfAssinado` on `PropostaResumo` and `PropostaDetalhe` (propostas.service.ts lines 120, 156, 425, 1804). |
| 7 | P57-S7: signing tests use a certificate generated at test time (never the real one); builds and suites green | VERIFIED | Test certificates come from `__fixtures__/certificado-teste.ts` (`gerarCertificadoTeste`, `verificarAssinaturaPdf`). No PEM private-key literal exists on HEAD (grep empty; the earlier literals were removed in commit 8fc55a2). Targeted suites run in this verification: 155 + 116 + 53 tests passed, including 2 real-Chromium smoke tests with `RUN_PUPPETEER_SMOKE=1`. Builds and Node 20 container gate are NOT re-run here; see Notes. |

### Prohibitions and plan must-haves (spot-checked)

| Prohibition / must-have | Status | Evidence |
| --- | --- | --- |
| Flag accepts only exact `"true"` | VERIFIED | util line 510 `!== "true"`. |
| No `signingTime` in CMS | VERIFIED | util line 172 comment and attribute list (lines 169-177). The instant goes into `/M` (line 258). |
| No timestamp authority or network call | VERIFIED | No TSA or HTTP call in `propostas-assinatura.util.ts`: grep for `fetch(`, `https?://`, `axios`, `http.` and `tsa` finds only the policy SPURI string at line 62, which is embedded in the CMS and never fetched. |
| Preview never signs | VERIFIED | `gerarPrevia`/`gerarPreviaTemplate` (service lines ~271-297) do not call `assinarSeAtivo`. |
| Failure never falls back to unsigned with a configured certificate | VERIFIED | INVALIDA throws before `armazenarPdf`; `obterPdf` propagates the 503 (ciclo line 243). |
| No PEM, path or library message in errors/logs | VERIFIED (by inspection + tests) | Fixed-vocabulary `MOTIVO` and `AVISO` strings (util ~lines 460-470). Log lines use `err.name` or fixed texts. Tests assert absence of the marker (util test lines 181, 196). |
| `lancarNoAthos` does not call `gerarOficial` | VERIFIED | `gerarOficial` call sites are at `obterPdf` (line ~601), `gerar` (~1268) and `finalizarLancamento` (~1523, reached from `recuperarLancamento`). `lancarNoAthos` (line 1306) and `finalizarLancamentoNoAthos` (1431-1480) contain no call. The call sites predate Phase 57 (baseline `1e2244e`); Phase 57 only added the `pdfAssinado` write next to them. |
| `PROPOSTA_ASSINATURA_ATIVA` never true in versioned files | VERIFIED | Both composes, `.env.example`, `stack.env.example`: `false` by default. |
| Exact dependency pins | VERIFIED | `apps/backend/package.json`: `@signpdf/signpdf` 3.3.0, `@signpdf/utils` 3.3.0, `pdf-lib` 1.17.1, `node-forge` ^1.4.0, `@types/node-forge` ^1.3.14. |
| Migration additive and idempotent | VERIFIED | `ADD COLUMN IF NOT EXISTS "pdfAssinado" BOOLEAN NOT NULL DEFAULT false`. Schema `pdfAssinado Boolean @default(false)` (line 674). Nothing else in the migration. |
| Reason computed on read, not stored | VERIFIED | `calcularAssinaturaDetalhe` in `propostas.service.ts` (line ~373); no column for the reason. |

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `apps/backend/src/modules/propostas/propostas-assinatura.util.ts` | Signer, placeholder, footer, config, state | VERIFIED | 615 lines; exports `CadesPemSigner`, `assinarPdf`, `resolverConfigAssinatura`, `descreverEstadoAssinatura`, `PERFIS`. Imported by `propostas-pdf.service.ts`. |
| `apps/backend/src/modules/propostas/propostas-pdf.service.ts` | `gerarOficial` signs before store | VERIFIED | `assinarSeAtivo` at line ~193; `estadoAssinatura()` line ~211. |
| `apps/backend/src/modules/propostas/propostas.service.ts` | `pdfAssinado` at 3 write points, fail-safe detail | VERIFIED | Write points at ~604, ~1271, ~1526. |
| `apps/backend/src/modules/integrations/nfse/nfse-nacional-cert.util.ts` | Additive `carregarParPemNfseNacional`, `lerPemOpcional` | VERIFIED | Exports at lines 65 and 74; `carregarCertNfseNacional` (line 43) unchanged in shape. |
| `apps/backend/prisma/migrations/20261128150000_add_proposta_pdf_assinado/migration.sql` | Additive column | VERIFIED | Single `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`. |
| `apps/frontend/src/app/propostas/_componentes/selo-assinatura.tsx` | Seal and banner | VERIFIED | `SeloAssinatura`, `BannerAssinatura` both rendered. |
| `apps/frontend/src/app/propostas/_shared/formatadores.ts` | `estadoVisualAssinatura` pure function | VERIFIED | Line 225; covered by checker script. |
| `deploy/docker-compose.vps.yml`, `deploy/docker-compose.box.vps.yml` | Forward the 3 variables, default off | VERIFIED | Lines 94-97 and 85-88; NFSE_NACIONAL_* already forwarded (lines 162-164 and 148-152). |
| `.planning/.../57-ROTEIRO-ATIVACAO.md` | Activation and UAT runbook | VERIFIED | Sections 1-9 and "Verificacao automatica da fase" present. |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `propostas-pdf.service.ts` `gerarOficial` | `propostas-assinatura.util.ts` `assinarPdf` | `assinarSeAtivo` after render, before `armazenarPdf` | WIRED | Line ~193 and ~252. |
| `propostas-pdf.service.ts` | `nfse-nacional-cert.util.ts` | `carregarParPemNfseNacional(this.configService)` via `resolverConfigAssinatura` | WIRED | `propostas-assinatura.util.ts` line ~531 imports and uses it. |
| `propostas.service.ts` `gerar`, `obterPdf`, finalizacao | `pdfAssinado` column | `data: { pdfAssinado: assinado === true }` | WIRED | Three sites confirmed. |
| `propostas.service.ts` detail | `propostas-pdf.service.ts` `estadoAssinatura()` | `estadoAssinaturaSeguro()` (try/catch) | WIRED | Reading the detail never fails because of signing (test line 1138). |
| Frontend list/detail | `pdfAssinado` / `assinatura` fields | `SeloAssinatura`, `BannerAssinatura` | WIRED | Lines listed above. |
| Compose files | `PROPOSTA_ASSINATURA_*` | `${VAR:-default}` | WIRED | Both composes. |

Level 4 (data flow): the signed buffer is the real Chromium render from `renderPdfMultipagina` (smoke test), and `pdfAssinado` comes from the actual `gerarOficial` return value, not a constant. Verified.

### Requirements Coverage

| Requirement | Source Plan(s) | Description | Status | Evidence |
| ----------- | -------------- | ----------- | ------ | -------- |
| P57-S1 | 57-01, 57-02, 57-07 | PAdES signed official PDF with the NFS-e A1, valid at ITI | SATISFIED in code; external validation pending | Signer, DocMDP, chain, smoke test; human item 1 |
| P57-S2 | 57-02, 57-04, 57-05 | Flag on/off, default off; unsigned when off or no cert | SATISFIED | See truth 2 |
| P57-S3 | 57-01, 57-07 | Visible footer text, no image | SATISFIED in code; visual pending | See truth 3; human item 2 |
| P57-S4 | 57-02, 57-03, 57-04 | Stored signed; deterministic regeneration; preview never signed; old proposals intact | SATISFIED | See truth 4 |
| P57-S5 | 57-02, 57-04 | Failure keeps proposal issued; no unsigned store; detail warning; retry; <30-day warning | SATISFIED | See truth 5 |
| P57-S6 | 57-03, 57-04, 57-06 | Seal in list and detail | SATISFIED in code; visual pending | See truth 6; human item 3 |
| P57-S7 | 57-01, 57-02, 57-07 | Test-time certificates; suites green | SATISFIED for the targeted suites run here | See truth 7 |

Orphaned requirements: none. Every P57 ID in REQUIREMENTS.md (lines 23-29) appears in at least one PLAN `requirements:` field.

**Bookkeeping warning:** REQUIREMENTS.md traceability table (lines 108-114) still shows `Pending` for P57-S1..S7. Update it after the human UAT, not before.

### Behavioral Spot-Checks (run by the verifier)

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Signing util, deploy contract, PDF service, gerar | `cd apps/backend && node_modules/.bin/jest` (root jest) on `propostas-assinatura.util.test.ts`, `propostas-deploy.env.test.ts`, `propostas-pdf.service.test.ts`, `propostas.gerar.test.ts` | 4 suites, 155 tests passed | PASS |
| Chromium signing smoke + proposta service | `RUN_PUPPETEER_SMOKE=1 jest propostas-assinatura.smoke.test.ts propostas.service.test.ts` | 2 suites, 116 tests passed (smoke runs, not skipped) | PASS |
| Download/regeneration state transitions | `jest propostas.ciclo.test.ts` | 1 suite, 53 tests passed | PASS |
| Frontend seal and motive logic | `node apps/frontend/scripts/checar-propostas-formatadores.mjs` | exit 0; all lines `OK` (the 5 lines matching "erro" are check names, not failures) | PASS |

Not run by the verifier: Node 20 container gate, backend and frontend production builds, the full backend suite. These are the orchestrator's evidence (57-07) and were not reproduced here. See Notes.

### Probe Execution

No plan or summary for Phase 57 declares a probe script (`grep` for "probe" in PLAN and SUMMARY returned nothing). Not applicable.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| (all phase files) | - | TBD / FIXME / XXX debt markers | - | None found. Debt-marker gate passes. |
| `propostas.service.ts`, `propostas.gerar.test.ts`, `propostas.service.test.ts` | - | PEM marker literal | - | None on HEAD. Literals were removed in commit 8fc55a2. Earlier history contained them. |
| `propostas-assinatura.util.ts` | 615 | Ignored: review IN-02 (no chain/key-usage validation beyond the leaf window) | Info | Accepted by review. |
| `propostas-assinatura.util.ts` | 296-298, 350 | Review IN-03: visible text names the company from `EMPRESA_NOME`, not from the certificate subject | Info (residual risk) | Accepted by review. A mismatch between the displayed company and the signing certificate would not be flagged. Covered by human item 1 and 2 checks. |
| Working tree | - | `apps/frontend/next-env.d.ts` modified (uncommitted) | Info | Not a phase artifact. Build side effect. |

Review fixes checked in code: WR-01 (hex text for `/Name` and `/Reason`, util lines 216-220), WR-02 (partial certificate returns INVALIDA, not SEM_CERTIFICADO, util line ~548), IN-01 (`tamanhoCms() * 2 > TAMANHO_PLACEHOLDER_HEX` rejects oversize chains, util line ~560), IN-04 (`Pick<ConfigService, "get">`, nfse util lines 65 and 74). IN-05 was not re-checked by the verifier.

## Human Verification Required

### 1. External validation at validar.iti.gov.br (P57-S1)

**Test:** Use a test proposta with fictitious data, flag ON in a test environment. Download the signed official PDF and upload it to validar.iti.gov.br. If not approved, rotate `PROPOSTA_ASSINATURA_PERFIL` in this order: `padrao`, `sem-politica`, `pbad`. Follow 57-ROTEIRO-ATIVACAO.md section 6.
**Expected:** Signature reported as valid, company CNPJ 62.391.927/0001-57 shown, chain accepted.
**Why human:** Real certificate and external public service. Not used in tests, by design.

### 2. PDF reader visual check (P57-S1, P57-S3)

**Test:** Open the signed official PDF in a PDF reader and check the signature panel and the last-page footer.
**Expected:** Valid signature panel with the e-CNPJ, no modification-permission warning. Footer text at 6.5 pt is legible and does not overlap the Chromium footer.
**Why human:** Layout depends on the rendered page.

### 3. UI check of the seal, motive and expiry banner (P57-S2, P57-S5, P57-S6)

**Test:** In /propostas, with the flag ON in a test environment, check the list seal, the detail header seal, the motive text for unsigned PDFs, and the banner for certificates expiring in under 30 days.
**Expected:** Seal only when `pdfAssinado` is true. Motive text for unsigned PDFs. Banner "Certificado A1 vence em N dia(s)." when applicable.
**Why human:** Visual rendering. Logic is covered by the checker script.

## Gaps Summary

No BLOCKER and no WARNING that stops goal achievement. The phase code, wiring and tests implement the goal.

Open items before the phase is complete:
- Human items 1 to 3 above (UAT with the real certificate, required by D-16).
- REQUIREMENTS.md traceability (lines 108-114) still `Pending`.
- ROADMAP.md phase 57 checkbox still `[ ]`. Update after UAT.

## Deferred Items

None. Nothing in later milestone phases matches these gaps.

## Notes

- Independent checks in this verification: four targeted jest suites, the Chromium smoke test, the ciclo suite, and the frontend checker. All passed. No real certificate, `.env`, `stack.env`, or Athos connection was used or read.
- Not re-run here: Node 20 container gate, backend and frontend builds, full backend suite. Orchestrator reported them green (57-07). The independent openssl CMS cross-check cited in 57-REVIEW.md was not repeated.
- The in-repo verifier and the signer share fixtures. External acceptance (human item 1) is the independent proof that the signature is accepted.
- No code was modified during this verification. The only file written is this VERIFICATION.md. Nothing was committed.

---

_Verified: 2026-11-29T00:43:23Z_
_Verifier: Claude (gsd-verifier)_
