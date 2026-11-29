---
phase: 57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi
reviewed: 2026-11-28T00:00:00Z
depth: standard
files_reviewed: 19
files_reviewed_list:
  - .env.example
  - apps/backend/package.json
  - apps/backend/prisma/migrations/20261128150000_add_proposta_pdf_assinado/migration.sql
  - apps/backend/prisma/schema.prisma
  - apps/backend/src/modules/integrations/nfse/nfse-nacional-cert.util.ts
  - apps/backend/src/modules/propostas/__fixtures__/certificado-teste.ts
  - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
  - apps/backend/src/modules/propostas/propostas-assinatura.util.ts
  - apps/backend/src/modules/propostas/propostas-pdf.service.ts
  - apps/backend/src/modules/propostas/propostas.service.ts
  - apps/frontend/scripts/checar-propostas-formatadores.mjs
  - apps/frontend/src/app/propostas/[id]/page.tsx
  - apps/frontend/src/app/propostas/_componentes/selo-assinatura.tsx
  - apps/frontend/src/app/propostas/_shared/formatadores.ts
  - apps/frontend/src/app/propostas/_shared/tipos.ts
  - apps/frontend/src/app/propostas/page.tsx
  - deploy/docker-compose.box.vps.yml
  - deploy/docker-compose.vps.yml
  - deploy/stack.env.example
findings:
  critical: 0
  warning: 2
  info: 5
  total: 7
  necessity: 0
status: issues_found
---

# Phase 57: Code Review Report

**Reviewed:** 2026-11-28
**Depth:** standard
**Files Reviewed:** 19
**Status:** issues_found

## Summary

I reviewed the ICP-Brasil PAdES signing path, the config and fail-closed logic, the `pdfAssinado` write points, the deploy and env wiring, and the frontend seal. I did not read any real `.env` or `stack.env`, and I did not connect to the Athos.

**Crypto was checked empirically, not only by reading.**
- I signed a PDF through `assinarPdf` with a throwaway openssl RSA-2048 cert and the `padrao` profile.
- `openssl cms -verify -binary -noverify` over the ByteRange content returned "CMS Verification successful". This confirms the digest over the ByteRange and the signature over the DER-sorted signed attributes.
- The `asn1parse` dump shows the expected structure:
  - signerInfo v1 with IssuerAndSerialNumber.
  - `[0]` signedAttrs: contentType, messageDigest, signingCertificateV2 and sigPolicyId (OID 2.16.76.1.7.1.11.1.1).
  - ESSCertIDv2 with the implicit SHA-256 default and `[4]` directoryName issuerSerial.
  - Policy hash 44FC58... (identical to RESEARCH.md:290).
  - SPURI as IA5String.
  - No signingTime attribute.
- forge `fromDer`/`toDer` is byte-exact on the certificate (roundtrip checked), so the issuer and serial copied from the leaf TBS are not altered.
- The existing suites `propostas-assinatura.util` (50 tests) pass.

**Secret leakage looks clean.**
- Every thrown or returned reason is a fixed string.
- The logs carry only `err.name` or fixed reasons.
- `CADEIA_PEM` parsing ignores any non-CERTIFICATE block, so a pasted private key is discarded.
- `ConfigAssinatura`, `EstadoAssinaturaServidor` and `AssinaturaDetalhe` contain no PEM or path.

**Fail-closed holds** for a configured but unusable certificate (expired, not yet valid, weak key, mismatched key, non-RSA, unreadable). All of these give a 503 before `armazenarPdf`. All three `pdfObjectName`/`pdfAssinado` write points (`obterPdf`, the Fase 56 lancamento, and the Fase 55 finalizacao) write the flag from the actual `gerarOficial` result.

No blockers. There are two warnings (a PDF-corruption path in the signature dictionary, and a way to silently ship unsigned PDFs with the flag on) and five minor items.

## Warnings

### WR-01: Unescaped `/Name` and `/Reason` literal strings can corrupt the signature dictionary, and the corrupted PDF is stored as "assinado"

**Status:** FIXED (commit 2368db1) - texto() now always uses PDFHexString.fromText; test (h2) with empresa "Foo (ME" and a backslash re-parses the signed PDF and verifies the signature.

**File:** `apps/backend/src/modules/propostas/propostas-assinatura.util.ts:209-211` (used at 248 and 250)
**Issue:** `texto()` returns `PDFString.of(t)` for ASCII input. In pdf-lib 1.17.1 `PDFString.of` does NOT escape (the source says "we will not bother escaping them"). `copyBytesInto` writes `(` + raw value + `)`.
- `/Name` is `o.empresa`, which comes from the `EMPRESA_NOME` env var via the snapshot.
- `/Reason` is "Proposta comercial <numero>".
- Any ASCII value containing an unbalanced `(` or `)`, or a `\`, yields an invalid literal string.
- The dictionary is serialized through `PDFInvalidObject`, so pdf-lib never re-parses it. The ByteRange and CMS are computed over the broken bytes, so signing "succeeds".
- Reproduced with `empresa: "Foo (ME"` and `motivo: "x\\"`. `assinarPdf` returned a PDF, and `pdfinfo` reports `Syntax Error: Unterminated string` and `End of file inside dictionary`.
- The service then stores it and sets `pdfAssinado = true`, so the UI shows "Assinado digitalmente" for an unreadable or invalid signature.
- Non-ASCII names go through `PDFHexString.fromText` and are safe. This affects only ASCII names with an odd parenthesis or a backslash.

**Fix:** Escape the literal string, or always use hex for these two fields.
```ts
const texto = (t: string): PDFString | PDFHexString =>
  PDFHexString.fromText(t); // always UTF-16BE hex: no escaping concerns
```
Alternatively, escape before `PDFString.of`:
```ts
PDFString.of(t.replace(/[\\()]/g, (c) => `\\${c}`))
```
Add a test with `empresa = "ACME (ME"` that re-parses the output with `PDFDocument.load`.

### WR-02: A partially configured or mistyped certificate is treated as "no certificate" and ships unsigned PDFs with only a log warning

**Status:** FIXED (commit 1083c5f) - Any non-empty NFSE_NACIONAL_CERT_*/KEY_* variable with an unusable pair is now INVALIDA (503, fixed message "certificado A1 incompleto ou arquivo nao encontrado"); SEM_CERTIFICADO only when all four are empty. NFS-e loadPem semantics unchanged. Tests for half pair and missing _PATH.

**File:** `apps/backend/src/modules/integrations/nfse/nfse-nacional-cert.util.ts:26-41, 74-77` and `apps/backend/src/modules/propostas/propostas-assinatura.util.ts:481-482`
**Issue:** `loadPem` returns `null` silently when the `_PATH` file does not exist (`fs.existsSync` false) or when only one of cert and key is set. `carregarParPemNfseNacional` then returns `null`, and `resolverConfigAssinatura` returns `SEM_CERTIFICADO`.
- With `PROPOSTA_ASSINATURA_ATIVA=true`, `assinarSeAtivo` returns the unsigned PDF, stores it, and sets `pdfAssinado=false`.
- D-02 deliberately allows "flag on and no certificate", but a typo in a path, a missing key variable, or a bad mount is a configured-but-broken certificate. It violates the intent of D-08/D-14 "never store unsigned with the flag on and a configured cert".
- The only symptom is a `logger.warn` and a discreet "Certificado A1 nao configurado" note in the detail view.
- Because `obterPdf` serves the stored file forever (D-14), such unsigned documents are never re-signed after the config is fixed.

**Fix:** Distinguish "nothing configured" (all four NFSE cert/key PEM and PATH variables empty) from "something configured but unusable".
- Return `INVALIDA` with a fixed reason such as `"certificado A1 incompleto ou arquivo nao encontrado"` for the second case. That yields the 503 fail-closed path.
- Reserve `SEM_CERTIFICADO` for the fully empty case.
```ts
const algumConfigurado = ["NFSE_NACIONAL_CERT_PEM","NFSE_NACIONAL_CERT_PATH","NFSE_NACIONAL_KEY_PEM","NFSE_NACIONAL_KEY_PATH"]
  .some((k) => (config.get<string>(k) ?? "").trim() !== "");
if (!par) return algumConfigurado ? { tipo: "INVALIDA", motivo: MOTIVO.incompleto } : { tipo: "SEM_CERTIFICADO" };
```

## Info

### IN-01: Chain size is not checked against the 16 KB placeholder at config time

**Status:** FIXED (commit bc4073e) - CadesPemSigner.tamanhoCms() gives the exact CMS size; resolverConfigAssinatura returns INVALIDA ("certificado A1 e cadeia grandes demais para caber na assinatura") when size*2 exceeds the placeholder. Tests for oversized and 4096-bit + 2 intermediates.

**File:** `apps/backend/src/modules/propostas/propostas-assinatura.util.ts:49, 509-514, 522`
**Issue:** `TAMANHO_PLACEHOLDER_HEX` is fixed at 32768 hex characters (16 KB of CMS). `PROPOSTA_ASSINATURA_CADEIA_PEM` can carry any number of certificates, and `resolverConfigAssinatura` and `descreverEstadoAssinatura` report `assinavel: true`. If the chain pushes the CMS past 16 KB, every signing attempt fails inside `SignPdf` with the generic 503. The detail view promises the next proposal will be signed.
**Fix:** In `resolverConfigAssinatura`, after building the signer, compare the estimated CMS size (sum of `c.raw.length` plus about 1.5 KB) with `TAMANHO_PLACEHOLDER_HEX / 2`. Return `INVALIDA` with a fixed reason if it exceeds the limit. Alternatively, cap the number of chain certificates.

### IN-02: No chain or key-usage validation beyond the leaf validity window

**Status:** SKIPPED - out of scope / accepted

**File:** `apps/backend/src/modules/propostas/propostas-assinatura.util.ts:404-417, 514`
**Issue:** The check covers only the leaf `validFrom`/`validTo`, RSA of at least 2048 bits, and key/cert match.
- Expired intermediates and a leaf without `digitalSignature` or `nonRepudiation` key usage are not detected.
- The leaf is not checked for being issued by the supplied chain (`verify(issuerPublicKey)`).
- This is consistent with D-05 (no network) and is cheap with `X509Certificate`.
- A leaf-only config that is not self-signed only produces a warning (`cadeiaIncompleta`).
**Fix:** Optionally verify `folha.checkIssued(...)` or `verify` against the chain, warn on expired intermediates, and check `keyUsage`.

### IN-03: The visible "Assinado digitalmente por {empresa} - CNPJ {cnpj}" text is not tied to the certificate subject

**Status:** SKIPPED - out of scope / accepted

**File:** `apps/backend/src/modules/propostas/propostas-assinatura.util.ts:296-298, 350`
**Issue:** The visible text uses the snapshot's `EMPRESA_NOME` and `EMPRESA_CNPJ`. The certificate that actually signs is the one in `NFSE_NACIONAL_*`. If the two diverge (for example, the cert belongs to another CNPJ), the page text and the signer identity contradict each other with no warning.
**Fix:** Compare the CNPJ in `folha.subject` (e-CNPJ puts it in the CN or in an OID 2.16.76.1.3.3 SAN) with `empresa.cnpj`, and log a fixed-text warning on mismatch. Or take the displayed name from the certificate.

### IN-04: Untyped widening cast of the config source

**Status:** FIXED (commit ecb0098) - NFS-e cert helpers take Pick<ConfigService, "get">; casts removed.

**File:** `apps/backend/src/modules/propostas/propostas-assinatura.util.ts:481, 509`
**Issue:** `config as ConfigService` forces a minimal `FonteConfig` into the Nest `ConfigService` type only to satisfy `carregarParPemNfseNacional` and `lerPemOpcional`. Those helpers only call `.get<string>`, so the cast hides the real contract and breaks if the helpers later use another `ConfigService` method.
**Fix:** Change the two helpers in `nfse-nacional-cert.util.ts` to accept `Pick<ConfigService, "get">` or a shared `{ get<T>(k: string): T | undefined }`, and drop the casts.

### IN-05: Test fixture and combining-character regex literals ship in the production build

**Status:** FIXED (commit 40d418d) - "**/__fixtures__/**" excluded from tsconfig.build.json (dist verified free of __fixtures__); regex uses escaped \u0300-\u036f.

**File:** `apps/backend/src/modules/propostas/__fixtures__/certificado-teste.ts` and `apps/backend/src/modules/propostas/propostas-assinatura.util.ts:320`
**Issue:**
- `tsconfig.build.json` excludes only `*.spec.ts` and `*.test.ts`, so `__fixtures__/certificado-teste.ts` (forge cert and key generation) is compiled into `dist`. It is harmless because nothing imports it at runtime, but it is dead code in the image.
- Line 320 embeds raw combining characters (U+0300 to U+036F) inside the regex literal `[̀-ͯ]`. This is invisible and fragile under editors and normalizers.

**Fix:** Add `"**/__fixtures__/**"` to the `tsconfig.build.json` exclude list. Write the regex as `/[̀-ͯ]/g`.

## Fix Status (iteration 1)

| Finding | Status | Commit |
|---|---|---|
| WR-01 | fixed | 2368db1 |
| WR-02 | fixed | 1083c5f |
| IN-01 | fixed | bc4073e |
| IN-02 | skipped: out of scope / accepted | - |
| IN-03 | skipped: out of scope / accepted | - |
| IN-04 | fixed | ecb0098 |
| IN-05 | fixed | 40d418d |

Verification ran in the main checkout (no worktree).

---

_Reviewed: 2026-11-28_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
