# Phase 57: Assinatura digital ICP-Brasil do PDF da proposta com o certificado A1 - Context

**Gathered:** 2026-11-28 (modo autonomo: usuario autorizou aprovar o recomendado)
**Status:** Ready for planning

<domain>
## Phase Boundary

Assinar digitalmente (PAdES, ICP-Brasil) o PDF OFICIAL da proposta comercial (Fases 55/56, numero proprio P-NNNN)
com o certificado A1 e-CNPJ da Bom Custo ja usado pela NFS-e Nacional, para o orgao publico validar em
validar.iti.gov.br ou no leitor de PDF. Decisao do usuario (2026-11-28, opcao 2): so a assinatura digital da empresa,
sem imagem de assinatura manuscrita. Depende da Fase 56 (gerar local, sem Athos).

Fora: assinatura de orcamentos da grafica, NFS-e, previa (nunca assinada), assinatura com certificado de pessoa fisica.

</domain>

<decisions>
## Implementation Decisions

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

- **D-11 [Pos-pesquisa]:** Signer proprio (subclasse de Signer do @signpdf com forge.asn1 + node:crypto) com atributos contentType, messageDigest, signingCertificateV2 e sigPolicyId (AD-RB PAdES v1.1, OID 2.16.76.1.7.1.11.1.1); SEM signingTime no CMS (hora em /M). Placeholder proprio com DocMDP P=1 e /Perms (sem DocMDP o VALIDAR pode dar "indeterminada"); 32768 hex; useObjectStreams:false.
- **D-12 [Pos-pesquisa]:** Seletor `PROPOSTA_ASSINATURA_PERFIL` = `padrao` (ETSI.CAdES.detached + politica AD-RB v1.1, default) | `sem-politica` | `pbad` (Filter PBAD_PAdES/SubFilter PBAD.PAdES), para trocar por env sem codigo se o VALIDAR recusar.
- **D-13 [Pos-pesquisa]:** Cadeia: env opcional `PROPOSTA_ASSINATURA_CADEIA_PEM`/`_PATH` com intermediarios ICP (publicos); aviso no log quando so a folha estiver presente. Export aditivo `carregarParPemNfseNacional` no util de certificado (nao exige o CNPJ da NFS-e).
- **D-14 [Pos-pesquisa]:** D-06 = mesmo conteudo do mesmo snapshot (byte-identico e impossivel com Chromium). O arquivo assinado guardado e servido; so re-assina quando o arquivo falta. Coluna `Proposta.pdfAssinado Boolean @default(false)` (migration idempotente); motivo calculado na leitura. Falha ao assinar no download = 503 PDF_INDISPONIVEL com mensagem fixa (nunca serve sem assinatura com a flag ligada, nunca vaza PEM).
- **D-15 [Pos-pesquisa]:** Pacotes com versao exata: @signpdf/signpdf@3.3.0, @signpdf/utils@3.3.0 (4.x exige Node 22; producao/CI usam Node 20), pdf-lib@1.17.1, node-forge@^1.4.0 e devDependency @types/node-forge. Legitimidade conferida pelo orquestrador em 2026-11-28 com `npm view` (repositorios oficiais vbuch/node-signpdf, Hopding/pdf-lib, digitalbazaar/forge; versoes publicadas em 2025-12, 2021-11 e 2026-03) — sem checkpoint humano de instalacao.
- **D-16 [Pos-pesquisa]:** UAT obrigatorio com o certificado real: subir o PDF assinado em validar.iti.gov.br; se nao aprovar, trocar o perfil (D-12).

### Decided autonomously
- [Visivel] Q: "Assinatura visivel ou so no arquivo" → Selected: "visivel discreta em texto no rodape + campo no arquivo" — o orgao ve sem abrir o painel de assinaturas.
- [TSA] Q: "Carimbo de tempo" → Selected: "sem TSA nesta fase" — evita custo e dependencia externa; adiado.
- [Antigas] Q: "Propostas ja emitidas" → Selected: "ficam como estao" — nao altera documento ja entregue.
- [Falha] Q: "Falha ao assinar" → Selected: "proposta emitida, PDF so guardado assinado, aviso e nova tentativa no download".
- [Producao] Q: "O certificado esta no servidor de producao?" → Selected: "liga/desliga PROPOSTA_ASSINATURA_ATIVA desligado por padrao; o usuario liga depois de conferir as variaveis NFSE_NACIONAL_* no Portainer" — nao bloqueia a fase.

### Claude's Discretion
- Biblioteca de assinatura (preferir manutencao ativa e sem binario nativo; ex.: @signpdf/* + node-forge ou equivalente), posicao exata do texto visivel.

</decisions>

<code_context>
## Existing Code Insights

- apps/backend/src/modules/integrations/nfse/nfse-nacional-cert.util.ts: leitura do certificado/chave PEM (loadPem com `\n` literal).
- apps/backend/src/modules/propostas/propostas-pdf.service.ts: gerarOficial (render Chromium + bucket propostas/P-NNNN/Proposta-P-NNNN.pdf), gerarPrevia.
- apps/backend/src/modules/propostas/propostas.service.ts: gerar (local, Fase 56) e obterPdf (regenera do snapshot).
- Testes: propostas-pdf.service.test.ts, propostas-pdf.smoke.test.ts (RUN_PUPPETEER_SMOKE=1).

</code_context>

<specifics>
## Specific Ideas

- Validacao manual esperada: subir o PDF assinado em validar.iti.gov.br e ver "assinatura aprovada/valida" com o e-CNPJ da Bom Custo.

</specifics>

<deferred>
## Deferred Ideas

- Carimbo de tempo (TSA) ICP-Brasil.
- Assinar tambem o PDF dos orcamentos da grafica.
- Assinatura com e-CPF do vendedor.

</deferred>
