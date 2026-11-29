# Phase 57: Assinatura digital ICP-Brasil do PDF da proposta com o certificado A1 - Research

**Researched:** 2026-11-28
**Domain:** PAdES (CMS/CAdES destacado) sobre PDF gerado pelo Chromium/Puppeteer, em Node 20 + NestJS, certificado A1 e-CNPJ em PEM
**Confidence:** MEDIUM (a parte criptografica/PDF foi PROTOTIPADA e verificada ponta a ponta com PDFs reais do template; a ACEITACAO no validar.iti.gov.br nao pode ser testada sem o certificado real e fica como UAT manual com perfis de fallback)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** Certificado = o A1 e-CNPJ ja configurado para a NFS-e Nacional (CN=BOM CUSTO...:62391927000157, validade 31/07/2026 a 31/07/2027), lido das mesmas variaveis `NFSE_NACIONAL_CERT_PEM`/`NFSE_NACIONAL_KEY_PEM` (ou `_PATH`) pelo util existente `nfse-nacional-cert.util.ts`. Nada de segredo novo nem certificado no repositorio.
- **D-02:** Liga/desliga `PROPOSTA_ASSINATURA_ATIVA` (padrao desligado). Desligado ou sem certificado: o PDF oficial sai como hoje (sem assinatura) e o detalhe informa `assinado: false` com o motivo; nunca quebra o gerar.
- **D-03:** Assinatura PAdES (CMS/PKCS#7 destacado, SubFilter ETSI.CAdES.detached, SHA-256) com a cadeia do certificado incluida, compativel com validar.iti.gov.br e Adobe Reader.
- **D-04:** Assinatura visivel discreta no rodape da ultima pagina: "Assinado digitalmente por BOM CUSTO PAPELARIA & GRAFICA RAPIDA LTDA - CNPJ 62.391.927/0001-57 em DD/MM/AAAA HH:MM (horario de Brasilia)". Texto, sem imagem manuscrita. Alem do campo de assinatura no arquivo.
- **D-05:** Sem carimbo de tempo (TSA) nesta fase: a data e a do servidor (assinatura sem carimbo e valida no ITI). TSA fica como ideia adiada.
- **D-06:** So o PDF OFICIAL e assinado, no momento da emissao (gerar) e na regeneracao a partir do snapshot (obterPdf), de forma deterministica a partir do mesmo snapshot; o arquivo guardado no bucket ja e o assinado. A previa nunca e assinada.
- **D-07:** Propostas ja emitidas antes desta fase: ficam como estao (o arquivo guardado nao e reescrito). So as novas emissoes saem assinadas.
- **D-08:** Falha na assinatura (certificado invalido/expirado, erro de biblioteca): a proposta continua emitida (numero ja consumido, status ENVIADA), o PDF NAO e guardado sem assinatura quando a assinatura esta ativa; o detalhe mostra aviso e o download tenta regenerar e assinar de novo. Nunca chama o Athos (o gerar e local desde a Fase 56).
- **D-09:** Certificado vencido ou a vencer em menos de 30 dias: log de aviso; vencido = trata como falha da D-08 com mensagem clara "certificado A1 vencido".
- **D-10:** Tela da proposta e lista mostram selo "Assinado digitalmente" quando o PDF oficial guardado esta assinado.

### Claude's Discretion
- Biblioteca de assinatura (preferir manutencao ativa e sem binario nativo; ex.: @signpdf/* + node-forge ou equivalente), posicao exata do texto visivel.

### Deferred Ideas (OUT OF SCOPE)
- Carimbo de tempo (TSA) ICP-Brasil.
- Assinar tambem o PDF dos orcamentos da grafica.
- Assinatura com e-CPF do vendedor.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| P57-S1 | PDF oficial assinado em PAdES (SHA-256, cadeia incluida) com o A1 e-CNPJ, valido no validar.iti.gov.br | Secao "Standard Stack", "Code Examples" (signer CAdES + placeholder com DocMDP, verificado com pdfsig/openssl/JS puro), "Pitfalls" 1-4, perfis de fallback e UAT manual |
| P57-S2 | Liga/desliga PROPOSTA_ASSINATURA_ATIVA (padrao desligado); sem certificado/desligado o PDF sai sem assinatura e o gerar nunca quebra | "Architecture Patterns" (funcao `resolverConfigAssinatura`, ramo unico em `gerarOficial`), contrato de deploy (compose + .env.example + teste no padrao de `propostas-deploy.env.test.ts`) |
| P57-S3 | Texto visivel no rodape da ultima pagina (empresa, CNPJ, data/hora Brasilia), sem imagem | Code Examples (`drawText` em y=34pt, verificado visualmente sem colisao com o rodape do Chromium), Pitfall de WinAnsi |
| P57-S4 | Arquivo guardado ja assinado; regeneracao assina de forma deterministica; previa nunca assinada; antigas intocadas | "Determinismo (D-06)", coluna `pdfAssinado`, `gerarPrevia`/`gerarPreviaTemplate` sem caminho de assinatura |
| P57-S5 | Falha/vencido: proposta segue emitida, PDF nao guardado sem assinatura, aviso no detalhe, nova tentativa no download; aviso de vencimento < 30 dias | Pattern "falha de assinatura = PropostaError PDF_INDISPONIVEL 503", `inspecionarCertificado`, status calculado em leitura (sem coluna de motivo) |
| P57-S6 | Selo "Assinado digitalmente" na tela e na lista | `pdfAssinado` em `montarDetalhe` e na listagem; arquivos do frontend mapeados |
| P57-S7 | Testes com certificado gerado no teste; builds e suites verdes | "Validation Architecture" (gerador de cert/cadeia em `node:crypto` + `node-forge`, verificador CMS em JS puro, smoke com Chromium) |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

- Responder/relatar em portugues; subagentes em ingles; prosa do RESEARCH.md pode ser em portugues (feito). [VERIFIED: /root/SistemaOrcamento/CLAUDE.md + memory/feedback_idioma.md]
- Nao usar AskUserQuestion; perguntas em lista numerada em texto. [VERIFIED: memory/feedback_askuserquestion.md]
- Nao modificar codigo sem pedido explicito (esta pesquisa nao alterou codigo do repositorio; prototipos ficaram fora do repo). [VERIFIED: memory/feedback_nao_mexer_codigo.md]
- Nunca ler/imprimir a chave privada ou a senha do certificado real; nunca conectar ao Athos de producao 192.168.33.198 (o `usuario_leitura` tem INSERT). Esta fase nao toca o Athos. [VERIFIED: memory/athos_postgres_9_0_5.md + instrucao do orquestrador]
- Backend VPS `orcamentoapi.bomcustoilhabela.com.br` primeiro, fallback `localhost:4000`. [VERIFIED: memory/project_urls.md] (irrelevante aqui; nenhuma chamada HTTP nova)

## Summary

O PDF oficial da proposta (Chromium via `renderPdfMultipagina`) e um PDF 1.4 com tabela xref classica e sem object streams, o que permite carregar com `pdf-lib`, desenhar o texto visivel na ultima pagina, adicionar um campo de assinatura com placeholder e assinar com `@signpdf/signpdf` (que apenas corrige o `/ByteRange` e preenche o `/Contents`). Isto foi prototipado e rodou com o template REAL da proposta (3 e 60 itens): `pdfsig` (poppler) reporta "Signature is Valid / Total document signed / ETSI.CAdES.detached / SHA-256", `openssl cms -verify` confere (com a cadeia), e a adulteracao de 1 byte gera "Digest Mismatch". Roda em Node 20 e Node 22.

Quatro achados refinam a CONTEXT sem contradize-la (D-03/D-05 continuam validos): (1) o assinador pronto `@signpdf/signer-p12` NAO serve: gera CMS com `signingTime` e SEM `signingCertificateV2`/`sigPolicyId`, e a politica ICP-Brasil AD-RB PAdES (DOC-ICP-15.03 v9.0) exige `id-contentType`, `id-messageDigest`, `id-aa-signingCertificateV2`, `id-aa-ets-sigPolicyId` e PROIBE `id-signingTime` (a data fica no `/M` do dicionario) -> precisa de um assinador CMS proprio (~90 linhas com `node-forge` ASN.1 + `node:crypto`); (2) o ITI/VALIDAR da resultado "Assinatura indeterminada" quando o PDF nao implementa DocMDP (cartilha de uso do VALIDAR) e `@signpdf/placeholder-pdf-lib` nao implementa -> placeholder proprio com `/Reference` DocMDP (P=1) e `/Perms` no catalogo; (3) producao e CI rodam Node 20 e `@signpdf` 4.x declara `engines node >=22` (3.3.0 declara `>=12`) -> fixar `3.3.0`; (4) byte-identico entre regeneracoes e inatingivel (o Chromium grava CreationDate/ModDate com segundos) -> D-06 deve ser lida como "mesmo conteudo a partir do mesmo snapshot" e o fluxo ja serve o arquivo guardado.

O risco residual e a aceitacao no VALIDAR: as normas ICP-Brasil descrevem Filter=`PBAD_PAdES`/SubFilter=`PBAD.PAdES` como "valor padrao" (plugin do ITI), enquanto a D-03 trava `Adobe.PPKLite` + `ETSI.CAdES.detached`. Nao foi possivel confirmar sem o certificado real qual combinacao resulta em "Documento com assinaturas validas". Por isso o plano deve implementar um seletor de PERFIL por env (`padrao` = ETSI.CAdES.detached + politica AD-RB v1.1; `sem-politica`; `pbad`) e uma tarefa de UAT manual com o certificado real; trocar de perfil nao exige novo codigo.

**Primary recommendation:** Adicionar `pdf-lib@1.17.1`, `@signpdf/signpdf@3.3.0`, `@signpdf/utils@3.3.0`, `node-forge` (ja no lockfile em 1.4.0) e criar `propostas-assinatura.util.ts` (assinador CAdES + placeholder DocMDP + inspecao do certificado), chamado por um unico ramo em `PropostasPdfService.gerarOficial` (render -> assinar -> guardar), mais coluna `Proposta.pdfAssinado` para o selo; falha de assinatura = `PropostaError("PDF_INDISPONIVEL", ..., 503)` sem guardar o arquivo.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Assinar o PDF (CMS + ByteRange) | API / Backend | — | Chave privada so existe no backend (env). Nunca no navegador. |
| Decidir se assina (flag, cert valido) | API / Backend | — | `PROPOSTA_ASSINATURA_ATIVA` e o certificado vivem no ambiente do container. |
| Persistir o PDF assinado | Database / Storage | API / Backend | Bucket MinIO `propostas/P-NNNN/Proposta-P-NNNN.pdf` (ja existente) + coluna booleana na `Proposta`. |
| Estado "assinado" e motivo (detalhe/lista) | API / Backend | Browser / Client | Backend calcula `assinado` (coluna) e `motivo` (config em leitura); frontend so exibe o selo. |
| Selo "Assinado digitalmente" | Browser / Client | — | Presentacional, a partir de campos do JSON. |
| Texto visivel no rodape | API / Backend | — | Desenhado no PDF com pdf-lib antes de assinar (precisa estar dentro do ByteRange). |
| Validacao de assinatura (ITI/Adobe) | Externo (orgao publico) | — | Fora do sistema; so UAT manual. |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@signpdf/signpdf` | **3.3.0** (fixar exato; latest 4.1.0) | Corrige `/ByteRange` e grava o CMS no `/Contents` | MIT, ~553k downloads/sem, sem binario nativo, sem postinstall. 3.3.0 (2025-12-29) declara `engines node >=12`; 4.0.0/4.1.0 (2026-10-19 / 2026-11-28) declaram `>=22` e producao/CI rodam Node 20. [VERIFIED: npm registry — `npm view @signpdf/signpdf@3.3.0 engines` = `{"node":">=12"}`, `@4.1.0` = `{"node":">=22"}`; Dockerfile:1 `FROM node:20-bookworm-slim AS base`; ci.yml:22 `node-version: '20'`] |
| `@signpdf/utils` | **3.3.0** | Classe base `Signer`, constantes (`ANNOTATION_FLAGS`, `SIG_FLAGS`, `DEFAULT_BYTE_RANGE_PLACEHOLDER`), `SignPdfError` | Dependencia direta do signpdf; usada para estender `Signer`. [VERIFIED: compilado e executado no prototipo, tsc strict] |
| `pdf-lib` | **1.17.1** | Carregar o PDF do Chromium, desenhar o texto visivel, criar AcroForm/campo/`/Perms` | MIT, ~32M downloads/sem. Ultima release 2022 (estavel, sem manutencao ativa) — aceitavel: so le/escreve PDFs gerados por nos. [VERIFIED: npm view pdf-lib time.modified = 2022-05-12; prototipo com PDF real] |
| `node-forge` | **^1.4.0** (lockfile ja tem 1.4.0; latest 1.4.4) | SO a API `forge.asn1` para montar o CMS e (nos testes) criar certificados | (BSD-3-Clause OR GPL-2.0), ja e dependencia transitiva (via `nfse-node`). Hoje NAO e dependencia direta do backend: declarar. [VERIFIED: package-lock.json:7177-7179 `"node_modules/node-forge"` / `node-forge-1.4.0.tgz`; apps/backend/package.json sem `node-forge`] |
| `node:crypto` (builtin) | Node 20 | `X509Certificate` (validade, `checkPrivateKey`, DER), `createPrivateKey`, `sign('sha256')` RSA PKCS#1 v1.5 | Sem dependencia; nao usar o `pkcs7` do forge (nao suporta atributos customizados — ver Pitfall 3). [VERIFIED: leitura de node-forge/lib/pkcs7.js:1047-1072, `_attributeToAsn1` so trata contentType/messageDigest/signingTime] |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@types/node-forge` | ^1.3.14 (devDependency) | Tipos para o `tsc`/ts-jest | Necessario: `strict: true` + ts-jest com diagnosticos. [VERIFIED: npm view = 1.3.14; legitimacy OK] |
| `pdfsig` (poppler-utils) | do SO | Verificacao manual/local (nao dependencia) | Conferencia manual no desenvolvimento; NUNCA exigir em CI. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Assinador proprio (forge asn1 + node:crypto) | `@signpdf/signer-p12` | P12Signer inclui `signingTime` (proibido na AD-RB PAdES), nao inclui `signingCertificateV2` nem `sigPolicyId`, exige P12 (aqui temos PEM). [VERIFIED: leitura de @signpdf/signer-p12@4.1.0 dist/P12Signer.js: atributos = contentType, signingTime, messageDigest] |
| `forge.pkcs7.createSignedData` | — | Nao deixa adicionar `signingCertificateV2`/`sigPolicyId` (valor ignorado para OID desconhecido). |
| `pkijs` 4.0.1 + `asn1js` | CMS completo com CAdES | Mais flexivel, porem API nova (v4), mais codigo e Web Crypto; sem ganho para o escopo. [VERIFIED: npm view pkijs = 4.0.1, 2026-10-27] |
| `@signpdf/placeholder-pdf-lib` | placeholder proprio | A lib nao cria `/Reference` DocMDP/`/Perms`; sem DocMDP o VALIDAR pode dar "indeterminada". O proprio e ~50 linhas baseadas na lib (codigo abaixo). |
| `@cantoo/pdf-lib` 2.11.1 (fork mantido) | pdf-lib | Os pacotes @signpdf fazem `peer: pdf-lib ^1.17.1`; trocar exigiria alias. Nao compensa. |
| Assinador externo (Java/DSS, jsignpdf, openssl via child_process) | — | Binario/JVM no container; rejeitado por D-03/Discretion (sem binario nativo). |

**Installation:**
```bash
npm install -w @orcamento/backend --save-exact @signpdf/signpdf@3.3.0 @signpdf/utils@3.3.0 pdf-lib@1.17.1
npm install -w @orcamento/backend node-forge@^1.4.0
npm install -w @orcamento/backend -D @types/node-forge@^1.3.14
```
Commitar o `package-lock.json` (o Dockerfile roda `npm ci`; lock fora de sincronia quebra o build). Nao instalar `@signpdf/placeholder-pdf-lib`, `@signpdf/signer-p12` nem `@signpdf/placeholder-plain`.

**Version verification:** `npm view` executado nesta sessao: signpdf/utils/placeholder 4.1.0 publicados em 2026-11-28 (hoje), 4.0.0/3.4.0 em 2026-10-19, 3.3.0 em 2025-12-29; pdf-lib 1.17.1; node-forge 1.4.4 (2026-11-23); `@types/node-forge` 1.3.14. O prototipo rodou com signpdf 3.3.0 E 4.1.0 em Node 20.20.2 e 22 sem diferenca.

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| `@signpdf/signpdf` | npm | desde 2018 (repo vbuch/node-signpdf); 3.3.0 de 2025-12 | ~553k/sem | github.com/vbuch/node-signpdf | SUS (`too-new`: a versao LATEST saiu hoje) | Aprovado COM versao fixada em 3.3.0 (11 meses); mesmo assim o planner deve inserir `checkpoint:human-verify` antes do install, por regra do protocolo |
| `@signpdf/utils` | npm | idem | ~578k/sem | idem | SUS (`too-new`, idem) | Idem; fixar 3.3.0 |
| `pdf-lib` | npm | 2019+, 1.17.1 de 2021/22 | ~32M/sem | github.com/Hopding/pdf-lib | OK | Aprovado |
| `node-forge` | npm | 10+ anos | ~52M/sem | github.com/digitalbazaar/forge | SUS (`too-new`: 1.4.4 de 2026-11-23) | Aprovado: ja esta no lockfile em 1.4.0 (2026-03-24) e e usado por `nfse-node`; declarar `^1.4.0` (nao exigir 1.4.4). Checkpoint por regra do protocolo |
| `@types/node-forge` | npm | DefinitelyTyped | ~12.8M/sem | github.com/DefinitelyTyped/DefinitelyTyped | OK | Aprovado |

**Packages removed due to [SLOP] verdict:** nenhum.
**Packages flagged as suspicious [SUS]:** `@signpdf/signpdf`, `@signpdf/utils`, `node-forge` — o sinal e apenas "versao latest muito recente" (pacotes estabelecidos, repo oficial, sem postinstall: `postinstall: null` no retorno do seam). Mitigacao: versoes fixadas antigas (3.3.0 / 1.4.0 ja no lock). O planner insere `checkpoint:human-verify` (conferir `npm ls` e o diff do lockfile) antes de instalar. [VERIFIED: `gsd_run query package-legitimacy check --ecosystem npm ...` executado nesta sessao]

## Architecture Patterns

### System Architecture Diagram

```
POST /propostas/:id/gerar  ──►  PropostasService.gerar
GET  /propostas/:id/pdf    ──►  PropostasService.obterPdf  (arquivo guardado? serve : regenera)
(lancar-athos regenera)    ──►  PropostasService (mesmo trecho)
                                   │  gerarOficial(proposta, snapshot)
                                   ▼
        PropostasPdfService.gerarOficial
          1. montar contexto + HTML (snapshot)           (existente)
          2. Chromium renderPdfMultipagina  ──► Buffer PDF 1.4 (xref classico)
          3. config = resolverConfigAssinatura(ConfigService)
                 │ flag != "true" ─────────────► assinado=false (motivo "desligada")
                 │ sem PEM ────────────────────► assinado=false (motivo "sem certificado")
                 │ cert vencido / chave nao confere / erro lib
                 │      └──► throw PropostaError(PDF_INDISPONIVEL, 503, "certificado A1 vencido"...)  [NAO guarda]
                 ▼ ok
          4. assinarPdf(pdf, signer, {empresa, cnpj, quando})
                 pdf-lib: load → drawText (ultima pag.) → placeholder (DocMDP) → save(useObjectStreams:false)
                 CadesPemSigner.sign(bytes fora do /Contents) ──► CMS DER (SHA-256, signingCertificateV2, [sigPolicyId], cadeia)
                 SignPdf.sign: ByteRange real + hex do CMS no /Contents
          5. storage.armazenarPdf(objectName, pdfAssinado)   (existente; so chega aqui assinado quando flag ligada)
          ▼
        { objectName, assinado }  ──►  service: prisma.proposta.update({ pdfObjectName, pdfGeradoEm, pdfAssinado })
                                                       │
        montarDetalhe / listagem: pdfAssinado ──► JSON ──► frontend: selo "Assinado digitalmente"
        montarDetalhe: assinatura { assinado, motivo }  (motivo calculado na leitura a partir da config)
```

### Recommended Project Structure
```
apps/backend/src/modules/propostas/
├── propostas-assinatura.util.ts        # NOVO: CadesPemSigner, adicionarPlaceholderCertificacao, assinarPdf,
│                                       #       separarCertificadosPem, inspecionarCertificado, resolverConfigAssinatura,
│                                       #       montarTextoAssinatura, PERFIS
├── propostas-assinatura.util.test.ts   # NOVO: gerador de cert/cadeia + verificador CMS (JS puro)
├── propostas-assinatura.smoke.test.ts  # NOVO (opcional): Chromium real + assinatura (RUN_PUPPETEER_SMOKE=1)
├── propostas-pdf.service.ts            # ALTERAR: ramo de assinatura em gerarOficial; retorno { objectName, assinado? }
├── propostas.service.ts                # ALTERAR: 3 pontos que gravam pdfObjectName (gerar ~1187, obterPdf ~523, lancar-athos ~1435); montarDetalhe; listagem ~1712
└── propostas-deploy.env.test.ts        # ALTERAR: contrato da nova flag (compose x2 + .env.example + stack.env.example)
apps/backend/src/modules/integrations/nfse/nfse-nacional-cert.util.ts   # ALTERAR (aditivo): exportar leitor de PEM sem exigir CNPJ
apps/backend/prisma/schema.prisma + migrations/<ts>_add_proposta_pdf_assinado/migration.sql
apps/frontend/src/app/propostas/_shared/tipos.ts, page.tsx (lista), [id]/page.tsx (detalhe)
```

### Pattern 1: Assinador CMS (CAdES-BES) proprio sobre `Signer` do @signpdf
**What:** subclasse de `Signer` (`@signpdf/utils`) cujo `sign(pdfBuffer)` devolve o CMS DER. Atributos assinados: `contentType`, `messageDigest`, `signingCertificateV2` (ESSCertIDv2 com `issuerSerial`, hash SHA-256 omitido por ser DEFAULT) e, no perfil com politica, `sigPolicyId`. SEM `signingTime`. Atributos ordenados pelos bytes DER (SET OF). `signatureAlgorithm` = `sha256WithRSAEncryption`. Certificados no campo `certificates`: folha + cadeia.
**When to use:** sempre que a assinatura estiver ativa.
**Example:** ver "Code Examples" (codigo REAL, compila com `strict` e foi executado).

### Pattern 2: Placeholder proprio com DocMDP
**What:** copia do `pdflibAddPlaceholder` do `@signpdf/placeholder-pdf-lib` acrescida de `/Reference [<< /Type /SigRef /TransformMethod /DocMDP /TransformParams << /Type /TransformParams /P 1 /V /1.2 >> /Data <catalogo> >>]` no dicionario da assinatura e `/Perms << /DocMDP <ref da assinatura> >>` no catalogo. `P=1` = nenhuma alteracao permitida (documento oficial entregue a orgao publico).
**When to use:** sempre; sem DocMDP o VALIDAR pode responder "Documento com assinaturas indeterminadas". [CITED: h-validar.iti.gov.br/Docs/cartilha-de-uso.pdf, secao 3 "Orientacoes sobre documentos PDF": "Caso o software utilizado para assinar documentos em formato PDF, nao implemente o recurso [DocMDP], o servico Validar podera dar o resultado 'Assinatura Indeterminada'"]

### Pattern 3: Um unico ramo de assinatura em `gerarOficial`
**What:** `gerarOficial` continua o unico produtor do PDF oficial; os 3 chamadores (gerar, obterPdf, lancar-athos) ja passam por ele, entao a assinatura entra em um ponto so. Retornar `{ objectName: string; assinado?: boolean }` (campo OPCIONAL: os mocks existentes devolvem so `{ objectName }`, ex.: `propostas.ciclo.test.ts:39`, `propostas.lancamento.test.ts:44`, `propostas.lancar-athos.test.ts:55`) e gravar `pdfAssinado: assinado === true` nos 3 `prisma.proposta.update`.
**Nao** mudar o construtor de `PropostasPdfService` (testes instanciam com 4 argumentos: `new PropostasPdfService(prisma as never, config as never, storage as never, repo as never)` em `propostas-pdf.service.test.ts`); as funcoes do util recebem o `ConfigService` ja disponivel em `this.configService`.

### Pattern 4: Falha = erro legivel, nao guardar
**What:** quando a assinatura esta ligada e falha, lancar `new PropostaError("PDF_INDISPONIVEL", "<mensagem clara>", 503)` ANTES de `armazenarPdf`. `gerar` (service) ja captura qualquer excecao do PDF, loga e devolve `aviso`; `obterPdf` deixa propagar (o frontend mostra a mensagem; a proxima tentativa regenera e assina de novo). Nunca incluir PEM, caminho de arquivo ou texto de excecao da biblioteca na mensagem (mensagens fixas).

### Pattern 5: Status de assinatura calculado na leitura
**What:** `assinado` = coluna `pdfAssinado` (persistida); `motivo` = derivado na hora da leitura quando `assinado === false` (flag desligada / sem certificado / vencido / "emitida antes da assinatura digital" quando a flag esta ligada e ha PDF guardado nao assinado). Evita coluna de motivo e nao fica velho quando o usuario liga a flag ou renova o certificado. Adicionar aviso de vencimento (< 30 dias) no mesmo calculo (`avisoCertificado`).

### Anti-Patterns to Avoid
- **Guardar o PDF sem assinatura quando a flag esta ligada** (viola D-08): o arquivo guardado e o que o orgao recebe.
- **Assinar a previa** (`gerarPrevia`/`gerarPreviaTemplate`): nenhum caminho de assinatura la; teste dedicado.
- **Desenhar o texto visivel DEPOIS de assinar**: invalida a assinatura. Texto e placeholder entram antes, numa unica passada do pdf-lib.
- **`doc.save()` com object streams** (padrao do pdf-lib): o @signpdf precisa de xref classico. Sempre `{ useObjectStreams: false }`.
- **Regenerar para "atualizar" PDF assinado ja guardado**: `obterPdf` ja serve o guardado; manter.

## Determinismo (D-06) — decisao proposta

Byte-identico entre duas regeneracoes e INATINGIVEL: duas renderizacoes do MESMO HTML pelo Chromium diferem no `/CreationDate`/`/ModDate` (verificado: 4 bytes diferem entre duas execucoes com 2 s de intervalo; `strings` mostra `/CreationDate (D:20261128220737+00'00')`) e a assinatura traz o horario do `/M`. [VERIFIED: experimento local com o template real, `cmp`]. Proposta:
1. Ler D-06 como "mesmo CONTEUDO a partir do mesmo snapshot" (o snapshot ja garante isso, Fase 55).
2. Guardar o arquivo assinado e so reassinar quando o arquivo nao existe (comportamento atual do `obterPdf`).
3. O texto visivel e o `/M` usam o mesmo instante (`quando = new Date()` no momento da assinatura). Apos uma regeneracao a data visivel sera a da nova assinatura (honesta); a data de emissao da proposta (`enviadaEm`) continua impressa no corpo do PDF pelo template.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Corrigir `/ByteRange` e gravar o CMS no `/Contents` | patching manual de offsets | `@signpdf/signpdf` `SignPdf.sign()` | Offsets e preenchimento com zeros sao frageis; a lib tem anos de uso |
| Carregar/alterar o PDF e escrever xref | edicao de bytes do PDF | `pdf-lib` (`useObjectStreams:false`) | Reescrita correta de xref/trailer |
| Hash/RSA/parse X.509 (validade, correspondencia chave-cert) | RSA ou parser de certificado proprio | `node:crypto` (`X509Certificate`, `createPrivateKey`, `sign`) | Primitivas auditadas |
| Codificacao ASN.1/DER | encoder DER proprio | `forge.asn1` | Ja dependencia; DER correto (comprimentos, tags) |
| Verificar assinatura nos testes | confiar so em "nao lancou" | verificador CMS em JS puro (codigo abaixo) + `openssl cms -verify`/`pdfsig` manual | Prova que digest e RSA conferem sem binarios no CI |
| Carimbo de tempo | cliente TSA | **fora de escopo** (Deferred) | D-05 |

**O que, mesmo assim, e proprio (e por que):** o montador do CMS (atributos signingCertificateV2/sigPolicyId, sem signingTime) e o placeholder com DocMDP, porque nenhuma biblioteca Node sem binario cobre o perfil ICP-Brasil/ITI. Ambos tem codigo verificado abaixo e testes que verificam o CMS.

## Common Pitfalls

### Pitfall 1: Usar `@signpdf/signer-p12` e achar que "assinou"
**What goes wrong:** assinatura criptograficamente valida (Adobe/poppler aceitam), mas fora do perfil ICP-Brasil: tem `signingTime` (ND na AD-RB PAdES), nao tem `signingCertificateV2` (obrigatorio) nem `sigPolicyId` (obrigatorio). O VALIDAR pode reprovar/indeterminar.
**How to avoid:** assinador proprio (Pattern 1). Teste afirma presencia do OID `1.2.840.113549.1.9.16.2.47` e AUSENCIA de `1.2.840.113549.1.9.5` (signingTime).
**Evidence:** [CITED: DOC-ICP-15.03 v9.0, Tabela A.14 e secao 11 item 5.2.1.1.2 — "a) id-contentType; b) id-messageDigest; c) id-aa-signingCertificateV2; d) id-aa-ets-sigPolicyId"; Tabela A.14: "id-signingTime ND ND ND ND" (RB/RT/RC/RA)]

### Pitfall 2: Sem DocMDP -> "Assinatura indeterminada" no VALIDAR
Ver Pattern 2. Sintoma: faixa amarela "Documento com assinaturas indeterminadas". Mitigacao: placeholder proprio (testar a presenca de `/Perms` e `/TransformMethod /DocMDP` no PDF e que `pdfsig` continua "Valid").

### Pitfall 3: `forge.pkcs7` ignora atributos customizados
`_attributeToAsn1` so monta valor para contentType/messageDigest/signingTime; para qualquer outro OID o `SET` fica com elemento `undefined` e a serializacao falha/gera lixo. Nao tente `authenticatedAttributes: [{ type: OID_SIGNING_CERT_V2, value: ... }]`. Montar o CMS direto com `forge.asn1`.

### Pitfall 4: ESSCertIDv2 e SET OF fora da ordem DER
(a) `hashAlgorithm` e `DEFAULT sha256`: em DER deve ser OMITIDO quando for SHA-256 (o codigo omite). (b) `SET OF` de atributos deve ser ordenado pelos bytes codificados; assinar a serializacao ordenada e gravar a mesma ordem no `[0] IMPLICIT`. Validadores estritos (inclusive o do ITI/DSS) comparam. O prototipo ordena com `Buffer.compare`.

### Pitfall 5: Tamanho do placeholder
O default do signpdf (8192 chars hex = 4 KB) estoura com cadeia ICP-Brasil de 3 certificados (cada um ~1.5-2.5 KB). Usar `signatureLength: 32768` (16 KB de CMS; custo = +16 KB no arquivo) e testar com cadeia de 3 niveis. Estouro gera `SignPdfError: Signature exceeds placeholder length`. O parametro e em CARACTERES hex (16384 gerou 8192 bytes no experimento).

### Pitfall 6: Cadeia ausente no PEM do A1
O util atual le o PEM como esta; o PEM extraido com `openssl pkcs12` pode ter so a folha (depende do flag `-clcerts`; a memoria da NFS-e nao registra). A norma exige so o certificado do signatario no CMS (item 5.2.1.1.5 da AD-RB), mas a D-03 pede a cadeia e o VALIDAR pode precisar dela. Implementar: (1) todos os blocos `CERTIFICATE` de `NFSE_NACIONAL_CERT_PEM` (folha = o que casa com a chave via `X509Certificate.checkPrivateKey`); (2) env OPCIONAL `PROPOSTA_ASSINATURA_CADEIA_PEM` / `_PATH` com intermediarias (certificados publicos, nao segredo); (3) `logger.warn` quando so ha a folha e o emissor nao e autoassinado. NAO buscar AIA pela rede em runtime.

### Pitfall 7: Regex de zeros finais ao extrair a assinatura nos testes
`extractSignature` do `@signpdf/utils` remove `(00)+$` do hex: 1/256 das assinaturas RSA terminam em byte 0x00 e seriam truncadas (teste intermitente). Nos testes, cortar pelo comprimento DER do `ContentInfo` (codigo abaixo).

### Pitfall 8: Texto visivel com caractere fora do WinAnsi
`StandardFonts.Helvetica` so codifica WinAnsi; `drawText` lanca para outros caracteres (ex.: emoji, "→", aspas tipograficas fora do conjunto). O nome da empresa vem do snapshot (env `EMPRESA_NOME`, texto livre). Normalizar: tentar `font.encodeText(texto)`; no catch, remover diacriticos (`normalize("NFD")`) e trocar o restante por `?`. Acentos Latin-1 (Á, Ç, Ã) funcionam.

### Pitfall 9: Falha de assinatura nunca pode vazar segredo
Mensagens de erro de `createPrivateKey`/forge podem citar formato; nao repassar `err.message` ao cliente nem logar PEM. Logar so subject, validade e tipo do erro. Teste: forcar chave invalida e afirmar que a mensagem do `PropostaError` nao contem "PRIVATE KEY".

### Pitfall 10: Concorrencia de regeneracao
Duas chamadas simultaneas de `obterPdf` sem arquivo regeneram/assinam duas vezes e sobrescrevem o mesmo objeto; inofensivo (ultimo vence, ambos validos), so documentar. Nao introduzir lock nesta fase.

## Code Examples

Todo o codigo abaixo foi compilado (`tsc --strict`, `module: Node16`, `esModuleInterop`) e executado em Node 20.20.2 e 22 com signpdf 3.3.0; a saida foi conferida com `pdfsig` ("Signature is Valid", "ETSI.CAdES.detached", "SHA-256", "Total document signed"), `openssl cms -verify` (com `-CAfile` da cadeia) e o verificador JS do teste. Os nomes de arquivo/funcoes sao PROPOSTAS (novos).

### Assinador CAdES a partir de PEM — `propostas-assinatura.util.ts`
```typescript
import { createHash, createPrivateKey, sign as rsaSign, X509Certificate, KeyObject } from "node:crypto";

import { Signer } from "@signpdf/utils";
import { SignPdf } from "@signpdf/signpdf";
import forge from "node-forge";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import { adicionarPlaceholderCertificacao } from "./propostas-assinatura.placeholder"; // ou no mesmo arquivo

const { asn1 } = forge;
const { Class, Type } = asn1;

const OID = {
  data: "1.2.840.113549.1.7.1",
  signedData: "1.2.840.113549.1.7.2",
  contentType: "1.2.840.113549.1.9.3",
  messageDigest: "1.2.840.113549.1.9.4",
  signingCertificateV2: "1.2.840.113549.1.9.16.2.47",
  sigPolicyId: "1.2.840.113549.1.9.16.2.15",
  spqUri: "1.2.840.113549.1.9.16.5.1",
  sha256: "2.16.840.1.101.3.4.2.1",
  sha256WithRSA: "1.2.840.113549.1.1.11",
} as const;

export interface PoliticaAssinatura { oid: string; hashHex: string; uri: string }

/**
 * AD-RB PAdES v1.1 (DOC-ICP-15.03). hashHex = hash INTERNO da PA (SHA-256 de bytes [4, n-34) do .der, igual ao OCTET STRING final),
 * NAO o hash da PA publicado na LPA (Nota 2 do DOC-ICP-15.03). Valores verificados nesta pesquisa (ver Sources).
 */
export const POLITICA_AD_RB_PADES_V1_1: PoliticaAssinatura = {
  oid: "2.16.76.1.7.1.11.1.1",
  hashHex: "44FC5816EB2D705D8C8F022A7F93B3FB49EDFAE1A7B9149EF6FAB833E9BB63F8",
  uri: "http://politicas.icpbrasil.gov.br/PA_PAdES_AD_RB_v1_1.der",
};

const oid = (s: string) => asn1.create(Class.UNIVERSAL, Type.OID, false, asn1.oidToDer(s).getBytes());
const seq = (c: forge.asn1.Asn1[]) => asn1.create(Class.UNIVERSAL, Type.SEQUENCE, true, c);
const set = (c: forge.asn1.Asn1[]) => asn1.create(Class.UNIVERSAL, Type.SET, true, c);
const octets = (bin: string) => asn1.create(Class.UNIVERSAL, Type.OCTETSTRING, false, bin);
const int1 = () => asn1.create(Class.UNIVERSAL, Type.INTEGER, false, String.fromCharCode(1));
const nul = () => asn1.create(Class.UNIVERSAL, Type.NULL, false, "");
const algSha256 = () => seq([oid(OID.sha256), nul()]);
const toDer = (n: forge.asn1.Asn1): Buffer => Buffer.from(asn1.toDer(n).getBytes(), "binary");
const bin = (b: Buffer): string => b.toString("binary");

export function separarCertificadosPem(pem: string): X509Certificate[] {
  const blocos = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
  return blocos.map((b) => new X509Certificate(b));
}

export class CadesPemSigner extends Signer {
  readonly folha: X509Certificate;
  readonly cadeia: X509Certificate[];

  constructor(private readonly chave: KeyObject, certificados: X509Certificate[], private readonly politica?: PoliticaAssinatura) {
    super();
    if (chave.asymmetricKeyType !== "rsa") throw new Error("Somente chave RSA e suportada.");
    const folha = certificados.find((c) => c.checkPrivateKey(chave));
    if (!folha) throw new Error("Nenhum certificado do PEM corresponde a chave privada.");
    this.folha = folha;
    this.cadeia = certificados.filter((c) => c !== folha);
  }

  async sign(pdfBuffer: Buffer): Promise<Buffer> {
    const folhaDer = this.folha.raw;
    const tbs = asn1.fromDer(bin(folhaDer)).value[0] as forge.asn1.Asn1;
    const campos = tbs.value as forge.asn1.Asn1[];
    const base = campos[0].tagClass === Class.CONTEXT_SPECIFIC ? 1 : 0; // [0] version explicito (v3)
    const serial = campos[base];
    const issuer = campos[base + 2];

    // hashAlgorithm omitido: DEFAULT sha256 (DER)
    const essCertIdV2 = seq([
      octets(bin(createHash("sha256").update(folhaDer).digest())),
      seq([seq([asn1.create(Class.CONTEXT_SPECIFIC, 4, true, [issuer])]), serial]),
    ]);
    const atributos: forge.asn1.Asn1[] = [
      seq([oid(OID.contentType), set([oid(OID.data)])]),
      seq([oid(OID.messageDigest), set([octets(bin(createHash("sha256").update(pdfBuffer).digest()))])]),
      seq([oid(OID.signingCertificateV2), set([seq([seq([essCertIdV2])])])]),
      // SEM signingTime: ND no perfil ICP-Brasil PAdES; o instante vai em /M
    ];
    if (this.politica) {
      atributos.push(seq([oid(OID.sigPolicyId), set([seq([
        oid(this.politica.oid),
        seq([algSha256(), octets(bin(Buffer.from(this.politica.hashHex, "hex")))]),
        seq([seq([oid(OID.spqUri), asn1.create(Class.UNIVERSAL, Type.IA5STRING, false, this.politica.uri)])]),
      ])])]));
    }
    // DER: SET OF ordenado pelos bytes codificados
    const ordenados = atributos.map((a) => ({ a, b: toDer(a) })).sort((x, y) => Buffer.compare(x.b, y.b)).map((x) => x.a);
    const assinatura = rsaSign("sha256", toDer(set(ordenados)), this.chave); // RSASSA-PKCS1-v1_5

    const signerInfo = seq([
      int1(), seq([issuer, serial]), algSha256(),
      asn1.create(Class.CONTEXT_SPECIFIC, 0, true, ordenados),
      seq([oid(OID.sha256WithRSA), nul()]), octets(bin(assinatura)),
    ]);
    const certs = [this.folha, ...this.cadeia].map((c) => asn1.fromDer(bin(c.raw)));
    const signedData = seq([
      int1(), set([algSha256()]), seq([oid(OID.data)]),
      asn1.create(Class.CONTEXT_SPECIFIC, 0, true, certs), set([signerInfo]),
    ]);
    return toDer(seq([oid(OID.signedData), asn1.create(Class.CONTEXT_SPECIFIC, 0, true, [signedData])]));
  }
}
```

### Placeholder com DocMDP (adaptado de `@signpdf/placeholder-pdf-lib` 3.3.0, MIT)
```typescript
import { ANNOTATION_FLAGS, DEFAULT_BYTE_RANGE_PLACEHOLDER, SIG_FLAGS } from "@signpdf/utils";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFInvalidObject, PDFName, PDFNumber, PDFPage, PDFString } from "pdf-lib";

export interface PerfilAssinatura { filter: string; subFilter: string; politica: PoliticaAssinatura | null }
export const PERFIS: Record<"padrao" | "sem-politica" | "pbad", PerfilAssinatura> = {
  padrao:         { filter: "Adobe.PPKLite", subFilter: "ETSI.CAdES.detached", politica: POLITICA_AD_RB_PADES_V1_1 },
  "sem-politica": { filter: "Adobe.PPKLite", subFilter: "ETSI.CAdES.detached", politica: null },
  pbad:           { filter: "PBAD_PAdES",    subFilter: "PBAD.PAdES",          politica: POLITICA_AD_RB_PADES_V1_1 },
};

const texto = (t: string) => (/[^\x00-\x7f]/.test(t) ? PDFHexString.fromText(t) : PDFString.of(t));

export function adicionarPlaceholderCertificacao(doc: PDFDocument, o: {
  page: PDFPage; reason: string; name: string; location: string; signingTime: Date;
  signatureLength: number; widgetRect: [number, number, number, number]; filter: string; subFilter: string;
}): void {
  const ctx = doc.context;
  const byteRange = PDFArray.withContext(ctx);
  byteRange.push(PDFNumber.of(0));
  for (let i = 0; i < 3; i++) byteRange.push(PDFName.of(DEFAULT_BYTE_RANGE_PLACEHOLDER));

  const sigRef = ctx.obj({
    Type: "SigRef", TransformMethod: "DocMDP",
    TransformParams: { Type: "TransformParams", P: 1, V: "1.2" },
    Data: ctx.trailerInfo.Root,
  });
  const signatureDict = ctx.obj({
    Type: "Sig", Filter: o.filter, SubFilter: o.subFilter,
    ByteRange: byteRange, Contents: PDFHexString.of(String.fromCharCode(0).repeat(o.signatureLength)),
    Reference: [sigRef], Reason: texto(o.reason), M: PDFString.fromDate(o.signingTime),
    Name: texto(o.name), Location: texto(o.location),
  });
  // PDFInvalidObject: o pdf-lib nao re-serializa o dicionario (preserva os bytes do placeholder)
  const buf = new Uint8Array(signatureDict.sizeInBytes());
  signatureDict.copyBytesInto(buf, 0);
  const sigDictRef = ctx.register(PDFInvalidObject.of(buf));

  const apStream = ctx.formXObject([], { BBox: o.widgetRect, Resources: {} }); // evita bug do Acrobat
  const widgetRef = ctx.register(ctx.obj({
    Type: "Annot", Subtype: "Widget", FT: "Sig", Rect: o.widgetRect, V: sigDictRef, T: PDFString.of("Signature1"),
    F: ANNOTATION_FLAGS.PRINT, P: o.page.ref, AP: { N: ctx.register(apStream) },
  }));
  let annots = o.page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  if (!annots) { annots = ctx.obj([]); o.page.node.set(PDFName.of("Annots"), annots); }
  annots.push(widgetRef);

  doc.catalog.set(PDFName.of("AcroForm"), ctx.register(ctx.obj({ Fields: [widgetRef], SigFlags: SIG_FLAGS.SIGNATURES_EXIST | SIG_FLAGS.APPEND_ONLY })));
  const perms = doc.catalog.lookupMaybe(PDFName.of("Perms"), PDFDict) ?? ctx.obj({});
  perms.set(PDFName.of("DocMDP"), sigDictRef);
  doc.catalog.set(PDFName.of("Perms"), perms);
}
```

### Orquestracao: texto visivel + placeholder + assinatura
```typescript
const DOIS = (n: number) => String(n).padStart(2, "0");
/** DD/MM/AAAA HH:MM em Brasilia (UTC-3, sem horario de verao desde 2019) — mesma convencao de hojeBrasilia() em propostas-pdf.service.ts. */
export function formatarBrasilia(d: Date): string {
  const b = new Date(d.getTime() - 3 * 3600 * 1000);
  return `${DOIS(b.getUTCDate())}/${DOIS(b.getUTCMonth() + 1)}/${b.getUTCFullYear()} ${DOIS(b.getUTCHours())}:${DOIS(b.getUTCMinutes())}`;
}
export const montarTextoAssinatura = (empresa: string, cnpj: string, quando: Date) =>
  `Assinado digitalmente por ${empresa} - CNPJ ${cnpj} em ${formatarBrasilia(quando)} (horario de Brasilia)`;

export async function assinarPdf(pdf: Buffer, signer: CadesPemSigner, perfil: PerfilAssinatura,
  o: { empresa: string; cnpj: string; motivo: string; quando: Date }): Promise<Buffer> {
  const doc = await PDFDocument.load(pdf);
  const paginas = doc.getPages();
  const ultima = paginas[paginas.length - 1];
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  // y = 34pt: dentro da margem inferior de 18mm (51pt), ACIMA do rodape do Chromium (verificado visualmente: sem colisao)
  ultima.drawText(textoWinAnsi(fonte, montarTextoAssinatura(o.empresa, o.cnpj, o.quando)), { x: 40, y: 34, size: 6.5, font: fonte, color: rgb(0.33, 0.33, 0.33) });
  adicionarPlaceholderCertificacao(doc, { page: ultima, reason: o.motivo, name: o.empresa, location: "Ilhabela - SP",
    signingTime: o.quando, signatureLength: 32768, widgetRect: [36, 28, 560, 44], filter: perfil.filter, subFilter: perfil.subFilter });
  const comPlaceholder = Buffer.from(await doc.save({ useObjectStreams: false }));
  return new SignPdf().sign(comPlaceholder, signer);
}
```
(`textoWinAnsi` = tenta `fonte.encodeText(t)`; no catch remove diacriticos/substitui por `?` — Pitfall 8. O `signer` ja carrega a politica do perfil: `new CadesPemSigner(chave, certs, perfil.politica ?? undefined)`.)

### Inspecao do certificado (D-09)
```typescript
export function inspecionarCertificado(folha: X509Certificate, agora = new Date()) {
  const validoAte = new Date(folha.validTo);      // ex.: "Jul 31 2027 ..." (Node)
  const validoDe = new Date(folha.validFrom);
  const dias = Math.floor((validoAte.getTime() - agora.getTime()) / 86_400_000);
  return {
    titular: folha.subject, validoAte, diasRestantes: dias,
    estado: agora < validoDe ? "AINDA_NAO_VALIDO" : agora > validoAte ? "VENCIDO" : dias < 30 ? "VENCENDO" : "OK",
  } as const;
}
// VENCIDO / AINDA_NAO_VALIDO -> PropostaError("PDF_INDISPONIVEL", "Nao foi possivel assinar: certificado A1 vencido.", 503)
// VENCENDO -> this.logger.warn(`Certificado A1 vence em ${dias} dia(s)`) (uma vez por processo e no detalhe via avisoCertificado)
```

### Leitura de PEM sem exigir o CNPJ (alteracao ADITIVA no util existente)
`carregarCertNfseNacional` lanca se `NFSE_NACIONAL_CNPJ_PRESTADOR` faltar, o que nao tem relacao com assinar. Exportar do MESMO arquivo uma funcao nova que reaproveita o `loadPem` privado (sem mudar `carregarCertNfseNacional`, que e usado por DANFSe/distribuicao):
```typescript
export function carregarParPemNfseNacional(config: ConfigService): { certPem: string; keyPem: string } | null {
  const certPem = loadPem(config, "NFSE_NACIONAL_CERT_PEM", "NFSE_NACIONAL_CERT_PATH");
  const keyPem = loadPem(config, "NFSE_NACIONAL_KEY_PEM", "NFSE_NACIONAL_KEY_PATH");
  return certPem && keyPem ? { certPem, keyPem } : null;
}
```
[VERIFIED: apps/backend/src/modules/integrations/nfse/nfse-nacional-cert.util.ts:26-27 `function loadPem(config: ConfigService, pemEnv: string, pathEnv: string): string | null {`; :43 `export function carregarCertNfseNacional(config: ConfigService): NfseNacionalCert {`; nomes de env lidos nas linhas 44-45: `"NFSE_NACIONAL_CERT_PEM", "NFSE_NACIONAL_CERT_PATH"` e `"NFSE_NACIONAL_KEY_PEM", "NFSE_NACIONAL_KEY_PATH"`; o `loadPem` faz `pemText.replace(/\\n/g, "\n")`, entao `\n` literal em uma linha so funciona.]

### Ponto de gancho em `gerarOficial` (esqueleto)
```typescript
// propostas-pdf.service.ts, depois de renderPdfMultipagina e ANTES de armazenarPdf:
const ass = await this.assinarSeAtivo(pdf, { empresa: valido.empresa, numero });   // { buffer, assinado }
await this.storage.armazenarPdf(objectName, ass.buffer);
this.logger.log(`PDF oficial da proposta ${numero} armazenado (${ass.buffer.length} bytes, assinado=${ass.assinado})`);
return { objectName, assinado: ass.assinado };
```
Assinatura atual: [VERIFIED: apps/backend/src/modules/propostas/propostas-pdf.service.ts:159 `async gerarOficial(proposta: PropostaParaPdf, snapshot: PdfSnapshotProposta): Promise<{ objectName: string }> {` e :184 `await this.storage.armazenarPdf(objectName, pdf);`].

### Verificador CMS em JS puro (testes) — sem openssl/pdfsig no CI
```typescript
function verificar(pdf: Buffer) {
  const [a, b, c, d] = (/\/ByteRange \[(\d+) (\d+) (\d+) (\d+) *\]/.exec(pdf.toString("latin1")) as RegExpExecArray).slice(1).map(Number);
  const assinado = Buffer.concat([pdf.subarray(a, a + b), pdf.subarray(c, c + d)]);
  const raw = Buffer.from(pdf.subarray(b + 1, c - 1).toString("latin1"), "hex");
  // corta pelo comprimento DER (NAO regex de "00" finais — Pitfall 7)
  const l = raw[1]; const n = l & 0x80 ? l & 0x7f : 0;
  const total = n ? 2 + n + raw.readUIntBE(2, n) : 2 + l;
  const cms = forge.asn1.fromDer(raw.subarray(0, total).toString("binary"));
  const signedData = (cms.value[1] as forge.asn1.Asn1).value[0] as forge.asn1.Asn1;
  const [, , , certsNode, signerInfos] = signedData.value as forge.asn1.Asn1[];
  const si = (signerInfos.value as forge.asn1.Asn1[])[0].value as forge.asn1.Asn1[];
  const attrs = si[3].value as forge.asn1.Asn1[];
  const attrsSet = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, attrs); // re-tag [0] -> SET (0x31)
  const oids = attrs.map((x) => forge.asn1.derToOid((x.value as forge.asn1.Asn1[])[0].value as string));
  const md = attrs.find((x) => forge.asn1.derToOid((x.value as forge.asn1.Asn1[])[0].value as string) === "1.2.840.113549.1.9.4")!;
  const digestInformado = (((md.value as forge.asn1.Asn1[])[1].value) as forge.asn1.Asn1[])[0].value as string;
  const folha = forge.pki.certificateFromAsn1((certsNode.value as forge.asn1.Asn1[])[0]);
  return {
    oids,
    digestOk: Buffer.from(digestInformado, "binary").equals(createHash("sha256").update(assinado).digest()),
    assinaturaOk: rsaVerify("sha256", Buffer.from(forge.asn1.toDer(attrsSet).getBytes(), "binary"),
      createPublicKey(forge.pki.publicKeyToPem(folha.publicKey)), Buffer.from(si[5].value as string, "binary")),
    numCerts: (certsNode.value as unknown[]).length,
    cobreTudo: a === 0 && c + d === pdf.length,
  };
}
```
(`rsaVerify`/`createPublicKey` de `node:crypto`.) Executado: `digestOk`, `assinaturaOk`, `numCerts === 2`, `cobreTudo`, OID `...16.2.47` presente, `...9.5` ausente, adulteracao de 1 byte -> `digestOk === false`.

### Gerar certificado de teste (nunca o real) — folha + AC
```typescript
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }); // ~100 ms; NAO usar forge.rsa.generateKeyPair (lento)
const cert = forge.pki.createCertificate();
cert.publicKey = forge.pki.publicKeyFromPem(publicKey.export({ type: "spki", format: "pem" }) as string);
cert.serialNumber = "01" + randomBytes(8).toString("hex");
cert.validity.notBefore = new Date(Date.now() - 86_400_000);
cert.validity.notAfter = new Date(Date.now() + 365 * 86_400_000);            // para o teste "vencido": notAfter no passado
cert.setSubject([{ name: "commonName", value: "EMPRESA TESTE LTDA:00000000000191" }]);
cert.setIssuer([{ name: "commonName", value: "AC Teste" }]);
cert.setExtensions([{ name: "basicConstraints", cA: false }, { name: "keyUsage", digitalSignature: true }]);
cert.sign(forge.pki.privateKeyFromPem(chaveDaAcPem), forge.md.sha256.create());
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `adbe.pkcs7.detached` + PKCS#7 com `signingTime` (padrao Adobe) | PAdES baseline: `ETSI.CAdES.detached`, `signingCertificateV2`, sem `signingTime` na CMS (instante no `/M`) | ETSI EN 319 142-1 (2016); DOC-ICP-15.03 AD-RB PAdES | `P12Signer` do signpdf nao atende ao perfil ICP-Brasil |
| PA AD-RB PAdES v1.0 (2015) | v1.1 (2018; periodo ate 2029-03-02); v1.2 (IN ITI 33/2025, com correcao de Filter/SubFilter — NT 16/2025) | 2018 / 2025-06 / 2025-07 | Usar v1.1: o `.der` v1.2 hoje servido na URL ainda mostra `PBAD_PAdES ` com espaco final (hexdump `0C0B...20`) |
| @signpdf 3.x | 4.x (Node >= 22) | 2026-10-19 | Producao/CI estao em Node 20: ficar em 3.3.0 |

**Deprecated/outdated:**
- `pdflibAddPlaceholder` padrao (sem DocMDP): insuficiente para o VALIDAR.
- Politica AD-RB PAdES v1.2 como alvo: revogada/reemitida por erro de codificacao (NT 16/2025); evitar ate o ITI estabilizar.

## Runtime State Inventory

Nao e fase de rename/refactor/migracao de strings. Unico estado persistido novo: coluna `Proposta.pdfAssinado` (migracao ADITIVA, `DEFAULT false`, idempotente `ADD COLUMN IF NOT EXISTS`, no padrao de `apps/backend/prisma/migrations/20261128140000_add_proposta_numero_lote/migration.sql`). Propostas existentes ficam `false` (D-07). Nada em OS/servicos externos. Segredos: reutiliza `NFSE_NACIONAL_CERT_PEM/KEY_PEM` (sem novo segredo); novas variaveis NAO secretas: `PROPOSTA_ASSINATURA_ATIVA`, `PROPOSTA_ASSINATURA_PERFIL`, `PROPOSTA_ASSINATURA_CADEIA_PEM`/`_PATH` (opcionais).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | O VALIDAR aceita (resultado "Documento com assinaturas validas") uma assinatura com Filter `Adobe.PPKLite` + SubFilter `ETSI.CAdES.detached` (+ politica AD-RB v1.1 + DocMDP) feita com e-CNPJ A1 sem TSA. NAO verificado: exige o certificado real; as normas citam `PBAD_PAdES`/`PBAD.PAdES` como valor padrao. | Summary, Perfis | Alto: objetivo principal da fase. Mitigado pelo seletor de perfil + UAT manual obrigatoria |
| A2 | Adobe Reader mostra a assinatura como valida/confiavel para uma cadeia ICP-Brasil (a raiz AC Raiz v5/v10 pode nao estar na lista de confianca padrao do Adobe; o usuario pode precisar confiar manualmente) | Summary | Medio: orgao pode ver "identidade desconhecida" no Adobe mesmo com assinatura integra |
| A3 | O PEM do A1 em `NFSE_NACIONAL_CERT_PEM` pode conter so a folha; as intermediarias ICP-Brasil do e-CNPJ da Bom Custo nao foram inspecionadas (nao se tocou no certificado real) | Pitfall 6 | Medio: sem cadeia o VALIDAR pode precisar buscar via AIA; mitigado pela env opcional de cadeia |
| A4 | Politica AD-RB v1.1 (OID 2.16.76.1.7.1.11.1.1) continua aceita para novas assinaturas ate 2029-03-02 (periodo de assinatura do LPA lido) e nao foi revogada pela IN 33/2025 | Standard Stack/State of the Art | Medio: se revogada, usar perfil `sem-politica` |
| A5 | Para D-08, quando a assinatura continua falhando no download, a resposta e erro 503 com mensagem clara (nao servir PDF sem assinatura). A CONTEXT diz so que "o download tenta regenerar e assinar de novo". | Pattern 4 | Baixo/medio: decisao de produto; confirmar |
| A6 | O Chromium do container de producao (`/usr/bin/chromium` Debian) gera PDF compativel com pdf-lib como o Chromium do Puppeteer usado no prototipo (PDF 1.4, xref classico). Prototipo usou Chromium 146 do cache do Puppeteer | Pattern/Pitfalls | Baixo: cobrir com o smoke test no ambiente de deploy |
| A7 | `X509Certificate.validTo` e parseavel por `new Date()` em Node 20 (formato "Jul 31 2027 12:00:00 GMT") | Code Examples | Baixo: testar no unit test com cert gerado |

**Todos os demais fatos tem fonte [VERIFIED]/[CITED] nas secoes acima.**

## Open Questions (RESOLVED)

1. **Qual perfil o VALIDAR aceita com o e-CNPJ real?**
   - Sabemos: crypto/estrutura corretas; cartilha ITI exige DocMDP para nao ficar "indeterminada"; AD-RB exige signingCertificateV2 + sigPolicyId e proibe signingTime; normas citam Filter/SubFilter PBAD como padrao.
   - Incerto: se o VALIDAR reprova Filter `Adobe.PPKLite` quando a politica esta presente (a politica lista Type=Sig, Filter=PBAD_PAdES, SubFilter=PBAD.PAdES em `br_ext_mandatedPdfSigDicEntries`).
   - Recomendacao: plano inclui UAT: com `PROPOSTA_ASSINATURA_ATIVA=true` e o certificado real, assinar uma proposta de teste e subir em validar.iti.gov.br; se nao for "validas", trocar `PROPOSTA_ASSINATURA_PERFIL` (`padrao` -> `sem-politica` -> `pbad`) e repetir; registrar o perfil vencedor como novo default.
   - **RESOLVED:** por mecanismo (seletor `PROPOSTA_ASSINATURA_PERFIL`, CONTEXT D-12) + UAT humano obrigatorio com o certificado real (D-16, human-check do plano 57-07).
2. **Download com falha persistente: erro 503 ou servir sem assinatura?** (A5) Recomendacao: erro 503 com a mensagem de causa; confirmar com o usuario.
   - **RESOLVED:** 503 PDF_INDISPONIVEL com mensagem fixa; nunca serve sem assinatura com a flag ligada (CONTEXT D-08 e D-14).
3. **O PEM de producao inclui a cadeia?** Nao verificado (segredo). O logger.warn do Pitfall 6 e a env de cadeia cobrem; UAT revela.
   - **RESOLVED:** env opcional `PROPOSTA_ASSINATURA_CADEIA_PEM`/`_PATH` + aviso no log quando so a folha (CONTEXT D-13); confirmado no UAT (D-16).
4. **Quem aciona a regeneracao quando a flag e ligada para propostas emitidas sem assinatura?** D-07 diz "ficam como estao"; sem acao. Observacao: se o arquivo guardado sumir, a regeneracao passa a sair assinada (aceitavel).
   - **RESOLVED:** propostas antigas ficam como estao (CONTEXT D-07).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | build/testes | ✓ | 22.22.1 local; **20 em producao/CI** | — (testado em 20.20.2 via `npx node@20`) |
| npm | install | ✓ | 11.12.1 | — |
| Chromium (Puppeteer cache) | smoke test | ✓ | 146 (cache local) | `RUN_PUPPETEER_SMOKE` desligado |
| openssl | verificacao manual | ✓ | do SO | verificador JS do teste |
| pdfsig / pdftotext (poppler) | verificacao manual | ✓ local | do SO | NAO usar em CI; testes usam JS puro |
| Certificado A1 real | UAT manual | ✗ (nao tocado de proposito; so no Portainer) | — | cert de teste gerado nos testes |
| Acesso a validar.iti.gov.br | UAT manual | n/a para o agente | — | usuario executa |
| Athos 192.168.33.198 | — | NAO usar | — | fase e 100% local |

**Missing dependencies with no fallback:** certificado real para a UAT final (o usuario executa).
**Missing dependencies with fallback:** poppler/openssl (so conveniencia).

## Validation Architecture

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

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | Fase nao muda autenticacao (rotas de propostas ja existentes) |
| V3 Session Management | no | — |
| V4 Access Control | yes (herdado) | Rotas de PDF ja existentes; nenhuma rota nova de escrita. Nao expor a chave nem o PEM em respostas |
| V5 Input Validation | yes | Texto visivel vem do snapshot (env `EMPRESA_*`) -> normalizar para WinAnsi (Pitfall 8); `pdf-lib` escapa strings; nome do objeto continua derivado so do numero inteiro formatado |
| V6 Cryptography | yes | `node:crypto`/`forge.asn1` (nao hand-roll RSA/hash); SHA-256; RSA >= 2048 (validar `asymmetricKeyDetails.modulusLength >= 2048`); nunca logar chave; mensagens de erro fixas |
| V8 Data Protection | yes | Chave so em env/Portainer; nada no repositorio; prototipos e testes usam so certificados gerados |
| V14 Config | yes | Flag nasce desligada em todos os arquivos versionados (contrato de deploy testado) |

### Known Threat Patterns for NestJS + chave A1 em PEM

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Vazamento da chave privada por log/erro/resposta HTTP | Information Disclosure | Mensagens fixas em `PropostaError`; logar so subject/validade; teste que afirma ausencia de "PRIVATE KEY" |
| Assinar documento adulterado / assinar previa como oficial | Tampering / Spoofing | Unico ponto de assinatura em `gerarOficial` (so oficial, so snapshot); previas sem caminho de assinatura; DocMDP P=1 |
| Certificado vencido ou chave que nao casa produzindo PDF "assinado" invalido | Repudiation | `inspecionarCertificado` + `checkPrivateKey` antes de assinar; falha = nao guarda |
| DoS por regeneracao repetida (obterPdf sem arquivo) | Denial of Service | `@nestjs/throttler` esta nas dependencias do backend (apps/backend/package.json; nao verificado se ha guard global); assinatura custa ~100 ms; sem novo endpoint, o PDF assinado guardado e servido sem recalculo |
| Dependencia comprometida (supply chain, `too-new`) | Tampering | Versoes fixadas antigas, lockfile commitado, `checkpoint:human-verify`, sem postinstall |

## Sources

### Primary (HIGH confidence)
- npm registry (`npm view`, executado nesta sessao): `@signpdf/signpdf|utils|placeholder-pdf-lib|signer-p12` versoes/engines/licenca/datas, `pdf-lib` 1.17.1, `node-forge` 1.4.4, `@types/node-forge` 1.3.14, `pkijs` 4.0.1; `gsd_run query package-legitimacy check`.
- Codigo-fonte baixado e lido: `@signpdf/signer-p12@4.1.0` (`P12Signer.js`), `@signpdf/signpdf` (`signpdf.js`), `@signpdf/placeholder-pdf-lib` (`pdflibAddPlaceholder.js`), `@signpdf/utils` (`const.js`, `extractSignature.js`), `node-forge/lib/pkcs7.js`.
- DOC-ICP-15.03 v9.0 (ITI), baixado: https://www.gov.br/iti/pt-br/assuntos/legislacao/documentos-principais/IN2021_03_DOCICP15.03_compilada.pdf/@@download/file — Tabela A.14, Tabela A.18, secao 11 (AD-RB PAdES: atributos obrigatorios, certificados obrigatorios do caminho, periodo, algoritmos).
- DOC-ICP-15.02 v4.0 (ITI): https://www.gov.br/iti/pt-br/assuntos/legislacao/instrucoes-normativas/IN022021_DOC_15.02_assinada.pdf — secao 4.3 (Filter/SubFilter padrao PBAD_PAdES/PBAD.PAdES; PDF >= 1.7).
- Cartilha de uso do VALIDAR (ITI): https://h-validar.iti.gov.br/Docs/cartilha-de-uso.pdf — resultados (aprovado/reprovado/indeterminado) e DocMDP.
- Repositorio de politicas ICP-Brasil (baixado e analisado com openssl): http://politicas.icpbrasil.gov.br/LPA_PAdES.der, `PA_PAdES_AD_RB_v1_1.der`, `PA_PAdES_AD_RB_v1_2.der` — OID, hash do arquivo (LPA) e hash interno (verificado por recomputo SHA-256).
- Nota Tecnica 16/2025 (ITI): https://www.gov.br/iti/pt-br/assuntos/legislacao/analise-de-impacto-regulatorio-air-e-avaliacao-de-resultado-regulatorio-arr/nota-tecnica-no-16_2025.pdf — erro de codificacao Filter/SubFilter nas PAs PAdES v1.2.
- Prototipo executado nesta sessao (fora do repositorio): assinador + placeholder + verificacao com `pdfsig`, `openssl cms`, JS puro; template REAL da proposta; Node 20.20.2 e 22.
- Codigo do repositorio lido nesta sessao: `propostas-pdf.service.ts`, `propostas.service.ts` (obterPdf, gerar, lancar-athos, montarDetalhe, listagem), `nfse-nacional-cert.util.ts`, `quotes-pdf-storage.service.ts` (`renderPdfMultipagina`), `schema.prisma` (Proposta), compose/exemplos/`propostas-deploy.env.test.ts`, `jest.config.js`, `apps/backend/Dockerfile`, `.github/workflows/ci.yml`, frontend `_shared/tipos.ts`.

### Secondary (MEDIUM confidence)
- https://www.gov.br/pt-br/servicos/validar-servico-de-validacao-de-assinaturas-eletronicas — escopo do VALIDAR (nao descreve politicas/carimbo).

### Tertiary (LOW confidence)
- Nenhuma fonte confirma o resultado do VALIDAR para PAdES sem TSA/sem PBAD com e-CNPJ (A1) — registrado em A1/Open Questions.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versoes verificadas e prototipo executado em Node 20/22 com PDF real.
- Architecture: HIGH — pontos de gancho lidos no codigo; unico ramo em `gerarOficial`.
- Aceitacao no VALIDAR/Adobe: LOW/MEDIUM — depende do certificado real; mitigado por perfis e UAT.
- Pitfalls: HIGH — a maioria foi reproduzida no prototipo (placeholder, ordem DER, issuer index, regex de zeros).

**Research date:** 2026-11-28
**Valid until:** 2026-12-28 (30 dias; os pacotes @signpdf estao em release ativa e as PAs PAdES do ITI foram reemitidas em 2025)
