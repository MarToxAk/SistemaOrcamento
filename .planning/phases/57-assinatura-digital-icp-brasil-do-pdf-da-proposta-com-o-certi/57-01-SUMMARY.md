---
phase: 57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi
plan: 01
subsystem: propostas-pdf
tags: [pades, icp-brasil, cades, signpdf, pdf-lib, node-forge, docmdp, chromium]

requires:
  - phase: 56
    provides: PropostasPdfService.gerarOficial como unico produtor do PDF oficial numerado
  - phase: 55
    provides: snapshot de emissao e render do PDF pelo Chromium
provides:
  - Nucleo de assinatura PAdES (CadesPemSigner, placeholder com DocMDP, assinarPdf) com perfis padrao / sem-politica / pbad
  - Leitor aditivo do par PEM da NFS-e Nacional sem exigir CNPJ (carregarParPemNfseNacional, lerPemOpcional)
  - Ramo de assinatura em gerarOficial (flag exata + par PEM), retornando { objectName, assinado? }
  - Fixture de certificado/cadeia descartaveis, PDF simples e verificador CMS em JS puro, reutilizaveis pelos planos 02, 04 e 07
affects: [57-02, 57-03, 57-04, 57-07]

actuals:
  tokens: 14000
  tasks: 3
  commits: 3
plan_head_before: 1e2244e915c37a08c0ed68b00ef88fc5c1ebe73c
plan_head_after: f06bd23adcbd3358e35320cdaa10be04306a9574
commits: 3

tech-stack:
  added: ["@signpdf/signpdf 3.3.0", "@signpdf/utils 3.3.0", "pdf-lib 1.17.1", "node-forge ^1.4.0 (direta; lock em 1.4.0)", "@types/node-forge ^1.3.14 (dev)"]
  patterns:
    - "CMS CAdES montado a mao com forge.asn1 + node:crypto (sem signingTime, com signingCertificateV2/sigPolicyId, atributos ordenados em DER)"
    - "Placeholder pdf-lib com /Reference DocMDP P=1 e /Perms no catalogo, 32768 hex, save sem object streams"
    - "Erros do util com mensagem fixa (AssinaturaPdfError); o service loga so o nome do erro"

key-files:
  created:
    - apps/backend/src/modules/propostas/propostas-assinatura.util.ts
    - apps/backend/src/modules/propostas/__fixtures__/certificado-teste.ts
    - apps/backend/src/modules/propostas/propostas-assinatura.util.test.ts
    - apps/backend/src/modules/propostas/propostas-assinatura.smoke.test.ts
  modified:
    - apps/backend/package.json
    - package-lock.json
    - apps/backend/src/modules/integrations/nfse/nfse-nacional-cert.util.ts
    - apps/backend/src/modules/propostas/propostas-pdf.service.ts
    - apps/backend/src/modules/propostas/propostas-pdf.service.test.ts

key-decisions:
  - "node-forge fixado no lock em 1.4.0 (o npm install tinha subido para 1.4.4): o plano exige 1.4.0 e o lock ja o resolvia via nfse-node"
  - "Texto visivel desenhado antes do placeholder, no mesmo save do pdf-lib (D-04); y=34, x=40, tamanho 6.5, cinza"
  - "Nenhum /Location no dicionario da assinatura; Name = empresa, Reason = Proposta comercial <numero>"
  - "Folha do signer escolhida por checkPrivateKey, independente da posicao no PEM"

patterns-established:
  - "Tracer: nucleo provado sobre certificado gerado (host + Node 20) antes de ligar ao service e ao Chromium"
  - "Fixture com verificador de assinatura em JS puro dispensa openssl/poppler no CI"

requirements-completed: [P57-S1, P57-S3, P57-S7]

coverage:
  - id: D1
    description: "PDF oficial numerado renderizado pelo Chromium sai de gerarOficial assinado em PAdES (ETSI.CAdES.detached, SHA-256, cadeia, DocMDP P=1) e o storage recebe o buffer assinado"
    requirement: "P57-S1"
    verification:
      - kind: integration
        ref: "RUN_PUPPETEER_SMOKE=1 apps/backend/src/modules/propostas/propostas-assinatura.smoke.test.ts#flag ligada"
        status: pass
    human_judgment: false
  - id: D2
    description: "Texto visivel D-04 na ultima pagina (so nela), data/hora de Brasilia, fallback WinAnsi sem lancar"
    requirement: "P57-S3"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-assinatura.util.test.ts#(g) texto visivel e (h) nome da empresa fora do WinAnsi"
        status: pass
    human_judgment: false
  - id: D3
    description: "Atributos CMS (contentType, messageDigest, signingCertificateV2, sigPolicyId, sem signingTime), perfis, DocMDP/Perms, adulteracao, capacidade do placeholder e ausencia de rede, no host e no Node 20"
    requirement: "P57-S7"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-assinatura.util.test.ts (19 testes; host Node 22 e node:20-bookworm-slim)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Aceitacao da assinatura no validar.iti.gov.br e Adobe Reader com o e-CNPJ real"
    verification: []
    human_judgment: true
    rationale: "Exige o certificado A1 real e o servico externo do ITI; coberto pelo UAT humano do plano 57-07 (D-16)"

duration: 55min
completed: 2026-11-28
status: complete
---

# Phase 57 Plan 01: Nucleo de assinatura PAdES (tracer) Summary

**PDF oficial da proposta renderizado pelo Chromium assinado em PAdES (ETSI.CAdES.detached, SHA-256, signingCertificateV2, sem signingTime, DocMDP P=1, cadeia incluida) com CMS proprio sobre forge.asn1 + node:crypto e guardado ja assinado, verificado por um verificador JS puro no host (Node 22) e no Node 20.**

## Performance

- **Duration:** ~55 min
- **Tasks:** 3 (1 tracer + 2 auto)
- **Files:** 9 (4 criados, 5 modificados), mais o lockfile
- **Commits:** 3 (medidos de `1e2244e` a `f06bd23`)

## Accomplishments

- Dependencias fixas e lock em sincronia (`npm ci` fecha): `@signpdf/signpdf` e `@signpdf/utils` 3.3.0 (um unico utils deduplicado), `pdf-lib` 1.17.1, `node-forge` 1.4.0, `@types/node-forge` 1.3.14.
- `nfse-nacional-cert.util.ts` ganhou, de forma aditiva (19 linhas adicionadas, 0 removidas), `lerPemOpcional` e `carregarParPemNfseNacional`; `carregarCertNfseNacional` ficou intocado.
- `propostas-assinatura.util.ts`: `CadesPemSigner`, `adicionarPlaceholderCertificacao`, `assinarPdf`, `separarCertificadosPem`, `montarTextoAssinatura`, `formatarBrasilia`, `textoWinAnsi`, `PERFIS`, `POLITICA_AD_RB_PADES_V1_1`, `AssinaturaPdfError`.
- `PropostasPdfService.gerarOficial` assina entre `renderPdfMultipagina` e `armazenarPdf` quando `PROPOSTA_ASSINATURA_ATIVA === "true"` e o par PEM existe; qualquer falha vira `PDF_INDISPONIVEL` com mensagem fixa e log so com o nome do erro. `gerarPrevia`, `gerarPreviaTemplate` e `capturarSnapshot` nao foram tocados.
- Tracer provado de ponta a ponta com Chromium real: o objeto `propostas/P-0007/Proposta-P-0007.pdf` chega ao storage assinado (digest, RSA, cadeia >= 2, ByteRange cobrindo o arquivo) e, com a flag ausente, sem `/ByteRange`.
- 19 testes unitarios cobrem os casos (a) a (j) do plano mais o tracer e a leitura do par PEM; todos passam no host e em `node:20-bookworm-slim` (D-15 verificado por gate, nao assumido).

## Verification

| Comando | Resultado |
|---|---|
| `npm --prefix apps/backend run test -- src/modules/propostas/propostas-assinatura.util.test.ts` | 19 passed |
| `docker run ... node:20-bookworm-slim ... jest propostas-assinatura.util.test.ts --no-coverage` | 19 passed (Node 20) |
| `RUN_PUPPETEER_SMOKE=1 ... propostas-assinatura.smoke.test.ts --no-coverage` | 2 passed, 0 skipped (Chromium real) |
| `npm --prefix apps/backend run test -- src/modules/propostas` | 555 passed, 13 skipped (smokes sem flag), 0 failed |
| `npm exec -w @orcamento/backend -- tsc -p tsconfig.json --noEmit` | sem erros |
| `npm ls -w @orcamento/backend @signpdf/signpdf @signpdf/utils pdf-lib node-forge` | signpdf 3.3.0, utils 3.3.0 (deduped), pdf-lib 1.17.1, node-forge 1.4.0 |
| `git grep --untracked -q -e '-----BEGIN [A-Z ]*PRIVATE KEY-----' -- apps` | exit 1 (nenhum literal) |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Teste existente exigia zero leituras de `config.get` em `gerarOficial`**
- **Found during:** Task 2
- **Issue:** `propostas-pdf.service.test.ts` afirmava `expect(config.get).toHaveBeenCalledTimes(0)` ("renderiza SOMENTE pelo snapshot"). A leitura da flag `PROPOSTA_ASSINATURA_ATIVA` e do par PEM pelo `ConfigService` (D-01, exigida pelo proprio plano) conflita com a letra dessa assercao, embora o objetivo dela seja outro: provar que EMPRESA_*, dados bancarios e template nao sao relidos depois do snapshot. O criterio do plano ("testes existentes verdes sem edicao") era inatingivel junto com D-01.
- **Fix:** troquei so essa assercao por uma que preserva a intencao: nenhuma chave `EMPRESA_*` e lida e as unicas chaves permitidas sao `PROPOSTA_ASSINATURA_ATIVA` e `NFSE_NACIONAL_*`. As demais 24 asseveracoes do arquivo ficaram intactas.
- **Files modified:** `apps/backend/src/modules/propostas/propostas-pdf.service.test.ts`
- **Commit:** b2ccc80

**2. [Rule 3 - Blocking] Client Prisma do worktree nao gerado**
- **Found during:** Task 1 (verificacao `tsc`)
- **Issue:** o worktree nao tinha `node_modules`; apos `npm ci` o `tsc` acusava erros de `Prisma.Decimal` em arquivos fora do escopo porque o client nao estava gerado.
- **Fix:** `npm --prefix apps/backend run prisma:generate` dentro do worktree (apenas o `node_modules` do proprio worktree, nunca o checkout principal). Nenhum arquivo versionado alterado.

**3. [Rule 1 - Bug] `npm install` subiu node-forge para 1.4.4**
- **Found during:** Task 1
- **Issue:** o install gravou `^1.4.4` e o lock em 1.4.4, contrariando o plano (`node-forge` deve permanecer em 1.4.0, o que ja estava no lock via nfse-node).
- **Fix:** `package.json` com `^1.4.0` e lock revertido para 1.4.0 (versao, URL e integrity do HEAD); `npm ci` e `npm ls` confirmam.
- **Commit:** e7ecd3c

**4. [Ajuste de escopo do teste] Caso (i) usa folha de 4096 bits e AC de 2048**
- **Issue:** gerar a cadeia inteira com 4096 bits (assinatura de certificado em JS puro pelo forge) levava ~40 s.
- **Fix:** a folha tem 4096 bits (o caso do plano) e as ACs 2048; o teste continua provando que 3 certificados cabem nos 32768 caracteres. A fixture aceita `modulusLengthCadeia` para quem quiser o pior caso. Os demais testes reutilizam um certificado gerado uma vez (`beforeAll`): a suite caiu de ~90 s para ~30 s no host.

**Total deviations:** 4 (2 Rule 3, 1 Rule 1, 1 ajuste de teste). **Impact:** nenhum no comportamento entregue; apenas uma assercao de teste preexistente foi reescrita preservando a intencao.

### Observacoes de ambiente

- O ledger `gsd-plan-head-before-57-01` do protocolo 0c nao pode ser gravado dentro de `.git/worktrees/...` (sandbox do worktree); a base foi medida contra o SHA conhecido do dispatch (`1e2244e`).

## Authentication Gates

None.

## Known Stubs

None. Fora do escopo deste plano, e portanto ainda nao implementados: seletor de perfil por env, cadeia por env, validade do certificado e falha segura D-08 (plano 57-02), coluna `pdfAssinado` (57-03), ligacao no `PropostasService` e API (57-04).

## Threat Flags

None. Nao ha endpoint, rota ou acesso a arquivo novo; o unico novo caminho de leitura de segredo reutiliza `NFSE_NACIONAL_*` e todo erro tem mensagem fixa (T-57-01), a fixture gera chaves em runtime (T-57-03) e o gate `git grep` de chave privada segue sem ocorrencias.

## Self-Check: PASSED

- Arquivos criados presentes: `propostas-assinatura.util.ts`, `__fixtures__/certificado-teste.ts`, `propostas-assinatura.util.test.ts`, `propostas-assinatura.smoke.test.ts`.
- Commits presentes no HEAD: `e7ecd3c`, `b2ccc80`, `f06bd23`.
- `STATE.md` e `ROADMAP.md` nao foram modificados (propriedade do orquestrador).
