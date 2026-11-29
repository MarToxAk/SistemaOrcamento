---
phase: "57"
slug: "assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-28"
---

# Phase 57 — Validation Strategy

> Derived from 57-RESEARCH.md "Validation Architecture". Per-task IDs are filled by the planner.

## Validation Architecture (from research)

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Jest 30.3 + ts-jest 29.4 (`apps/backend`) [VERIFIED: apps/backend/package.json devDependencies `"jest": "^30.3.0"`, `"ts-jest": "^29.4.9"`] |
| Config file | `apps/backend/jest.config.js` (`rootDir: 'src'`, `testRegex: '.*\\.test\\.ts$'`, ts-jest com `module: 'CommonJS'`) [VERIFIED: leitura do arquivo] |
| Quick run command | `cd apps/backend && npx jest src/modules/propostas/propostas-assinatura` |
| Pasta do modulo | `cd apps/backend && npx jest src/modules/propostas` (baseline medido: `propostas-pdf.service.test.ts` + `propostas.gerar.test.ts` = 41 testes verdes em ~5 s) |
| Full suite command | `npm --workspace @orcamento/backend run test` |
| Smoke Chromium | `cd apps/backend && RUN_PUPPETEER_SMOKE=1 npx jest src/modules/propostas/propostas-pdf.smoke.test.ts` (baseline: 3 testes verdes em ~8 s) |
| Builds | `npm --workspace @orcamento/backend run build` e `npm --workspace @orcamento/frontend run build` (o frontend NAO tem runner de testes; o build faz o type-check) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| P57-S1 | CMS valido: digest SHA-256 confere, RSA confere, cadeia incluida (>=2 certs), `signingCertificateV2` presente, `signingTime` ausente, `/SubFilter /ETSI.CAdES.detached`, `/DocMDP`+`/Perms`, ByteRange cobre o arquivo, adulteracao invalida | unit | `npx jest src/modules/propostas/propostas-assinatura.util.test.ts` | ❌ Wave 0 |
| P57-S1 | Perfis: `padrao` inclui `sigPolicyId` 2.16.76.1.7.1.11.1.1; `sem-politica` nao; `pbad` troca Filter/SubFilter | unit | idem | ❌ Wave 0 |
| P57-S1 | PDF REAL do Chromium (template da proposta, 60 itens) assina e verifica | smoke | `RUN_PUPPETEER_SMOKE=1 npx jest src/modules/propostas/propostas-assinatura.smoke.test.ts` | ❌ Wave 0 |
| P57-S1 | UAT: validar.iti.gov.br "Documento com assinaturas validas" com o e-CNPJ real | manual | — (checklist no plano) | manual-only: exige certificado real e site externo |
| P57-S2 | Flag desligada / ausente / `!== "true"` -> `gerarOficial` NAO assina, retorna `assinado: false`; sem PEM -> idem com motivo; gerar nunca lanca | unit | `npx jest src/modules/propostas/propostas-pdf.service.test.ts` | ✅ (estender) |
| P57-S2 | Contrato de deploy da flag: exatamente uma linha nos 2 compose (`${PROPOSTA_ASSINATURA_ATIVA:-false}`) e nos 2 exemplos (`=false`) | unit | `npx jest src/modules/propostas/propostas-deploy.env.test.ts` | ✅ (estender) |
| P57-S3 | `montarTextoAssinatura` exato (empresa, CNPJ, data Brasilia UTC-3); texto presente no content stream da ultima pagina (hex WinAnsi, via `decodePDFRawStream`); nome com caractere fora do WinAnsi nao quebra | unit | `npx jest src/modules/propostas/propostas-assinatura.util.test.ts` | ❌ Wave 0 |
| P57-S4 | `gerarOficial` com flag ligada guarda no bucket o buffer ASSINADO (mock de `armazenarPdf` recebe PDF com `/ByteRange`); `gerarPrevia` e `gerarPreviaTemplate` NUNCA assinam; update grava `pdfAssinado: true`; propostas antigas `false` | unit | `npx jest src/modules/propostas/propostas-pdf.service.test.ts src/modules/propostas/propostas.ciclo.test.ts src/modules/propostas/propostas.gerar.test.ts` | ✅ (estender) |
| P57-S5 | Cert vencido -> `PropostaError PDF_INDISPONIVEL` 503 com "certificado A1 vencido" e `armazenarPdf` NAO chamado; `gerar` retorna `aviso` e `pdfDisponivel:false`; `obterPdf` regenera e assina; chave que nao casa; aviso < 30 dias (logger.warn); mensagem nunca contem "PRIVATE KEY" | unit | idem + `propostas.gerar.test.ts` | ✅ (estender) |
| P57-S6 | `montarDetalhe` e listagem expõem `pdfAssinado`/`assinatura{assinado,motivo}`; frontend compila com o selo | unit + build | `npx jest src/modules/propostas/propostas.http.test.ts` e `npm --workspace @orcamento/frontend run build` | ✅ (estender) / build |
| P57-S7 | Cert de teste gerado em runtime (nunca o real); suites e builds verdes | full | `npm --workspace @orcamento/backend run test` + 2 builds | — |

### Sampling Rate
- **Per task commit:** `cd apps/backend && npx jest src/modules/propostas/propostas-assinatura` (+ o arquivo de teste tocado)
- **Per wave merge:** `cd apps/backend && npx jest src/modules/propostas` e `npm --workspace @orcamento/backend run build`
- **Phase gate:** suite completa do backend + build backend + build frontend verdes, smoke com `RUN_PUPPETEER_SMOKE=1`, e a UAT manual no VALIDAR antes de `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `apps/backend/src/modules/propostas/propostas-assinatura.util.test.ts` — gerador de cert/cadeia (`node:crypto` + `node-forge`), verificador CMS JS puro, casos S1/S3/S5
- [ ] `apps/backend/src/modules/propostas/propostas-assinatura.smoke.test.ts` — Chromium real (`describe.skip` sem `RUN_PUPPETEER_SMOKE=1`, mesmo padrao de `propostas-pdf.smoke.test.ts`)
- [ ] Fake Prisma: acrescentar `pdfAssinado: false` ao registro padrao (hoje `pdfObjectName: null` em `__fixtures__/prisma-proposta.fake.ts:118`) e conferir testes que listam campos que "nao podem mudar" (ex.: `propostas.ciclo.test.ts:397` lista `pdfGeradoEm`)
- [ ] Instalar deps: ver Installation (primeiro plano, com `checkpoint:human-verify` por causa dos SUS)


## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| PDF assinado aprovado no validar.iti.gov.br com o e-CNPJ real | P57-S1 | Precisa do certificado real e do site do ITI | Ligar PROPOSTA_ASSINATURA_ATIVA, gerar uma proposta, baixar o PDF e enviar em validar.iti.gov.br; se nao aprovar, trocar PROPOSTA_ASSINATURA_PERFIL |
| Texto visivel no rodape legivel e sem sobrepor o rodape do Chromium | P57-S3 | Visual | Abrir o PDF no leitor |

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] No watch-mode flags
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
