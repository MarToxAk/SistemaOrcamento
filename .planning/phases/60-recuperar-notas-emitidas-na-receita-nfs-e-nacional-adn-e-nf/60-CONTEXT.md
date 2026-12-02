# Phase 60: Recuperar notas emitidas na Receita (NFS-e Nacional ADN e NF-e) - Context

**Gathered:** 2026-12-02
**Status:** Ready for planning

<domain>
## Phase Boundary

Buscar nos sistemas da Receita as notas do CNPJ 62.391.927/0001-57 e traze-las para o sistema:
1. NFS-e em que somos PRESTADOR via Distribuicao DF-e do ADN (inclui notas emitidas fora do sistema, no portal Emissor Nacional) -> gravar em NfseEmitida e vincular ao Contas a Receber.
2. NFS-e em que somos TOMADOR (servicos contratados) via ADN e NF-e de entrada (compras) via NFeDistribuicaoDFe da SEFAZ (Ambiente Nacional) -> gravar como notas de entrada (resposta 7b).
NF-e de saida emitidas pela empresa ja estao no Athos (Fase 59), nao precisam de SEFAZ.

Fato importante do codigo: NfseNacionalDistribuicaoService.sincronizar() hoje so completa NfseEmitida ja existentes e AVANCA o cursor NfseDfeSync.ultimoNsu mesmo ignorando documentos. A recuperacao precisa de uma releitura completa desde NSU 0 (ou cursor proprio) para nao perder as notas ja puladas.

</domain>

<decisions>
## Implementation Decisions

### Armazenamento NFS-e prestador
- Mesma tabela NfseEmitida com campo novo `origem` ('sistema' | 'adn'), migration Prisma aditiva com default 'sistema' (resposta 4a) — **Reversibility:** costly — migration de schema em producao.
- Se o tomador nao casar com cliente do Athos, idclienteAthos precisa aceitar ausencia: tornar idclienteAthos opcional OU guardar CPF/CNPJ/nome do tomador em campos novos (planner decide, migration aditiva).

### Quando buscar
- Botao "Buscar notas na Receita" na pagina de notas + job automatico diario (resposta 5a).

### Vinculo ao titulo
- Automatico quando houver UMA unica combinacao cliente (CPF/CNPJ do tomador -> cliente Athos) + valor (tolerancia R$2,00) + data proxima; nos demais casos gerar sugestao para o usuario confirmar na interface (resposta 6a).

### Notas de entrada (tomador + NF-e de compra)
- Incluir nesta fase (resposta 7b): NFS-e tomador do ADN e NF-e de compra via NFeDistribuicaoDFe (SEFAZ AN, certificado A1, distNSU, respeitar limite de consultas/erro 656 consumo indevido).
- Guardar em estrutura propria de notas de entrada (nao misturar com Contas a Receber); exibir em pagina/aba propria com download do XML. Sem lancamento automatico no Contas a Pagar do Athos.

### Decided autonomously
- [Sync] Q: "Cursor" → Selected: "Cursores separados por fonte (ADN e SEFAZ) e releitura inicial desde NSU 0 para o ADN" — estado interno
- [Dedupe] Q: "Duplicidade" → Selected: "Chave de acesso unica; match com NfseEmitida existente por chave ou numeroNfse antes de inserir" — regra interna
- [Job] Q: "Agendamento" → Selected: "Reusar o mecanismo de agendamento ja usado no backend (ex.: @nestjs/schedule se existir), 1x ao dia fora do horario comercial" — troca local

### Claude's Discretion
- Estrutura exata da tabela de notas de entrada e da tela de sugestoes de vinculo.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- apps/backend/src/modules/integrations/nfse/nfse-nacional-distribuicao.service.ts (cliente nfse-node, import dinamico ESM)
- nfse-nacional-cert.util.ts (certificado A1), nfse-xml-parser.util.ts
- POST /cobranca/nfse/sincronizar-dfe (endpoint manual existente)
- Fase 59: lista unificada de notas no Contas a Receber

### Established Patterns
- nfse-node e ESM: sempre `await import("nfse-node/cliente")`.
- Testes de escrita no Athos so no clone athos-teste; Athos de producao e somente leitura nesta fase.

### Integration Points
- Pagina /contas-receber/notas (botao de busca, selo de origem ADN, sugestoes de vinculo)

</code_context>

<specifics>
## Specific Ideas

Fatos medidos em producao em 2026-12-02 (leitura do ADN via nfse-node/cliente baixarDfe a partir do NSU 0, cnpjConsulta=62391927000157, sem escrita no banco):
- 7 lotes, 314 documentos (302 NFSE + 12 EVENTO); termina com 404 E2220. 225 NFS-e onde somos PRESTADOR; as demais somos tomador.
- Novembro/2026: 9 NFS-e prestador (n. 42,44,45,46,47,48,49,50,51; total R$ 4.107,26). O sistema (NfseEmitida) so tinha 46,49,50,51 — as 42,44,45,47,48 e a 52 (01/12) foram emitidas fora do sistema (portal Emissor Nacional). O n. 43 nao existe no ADN.
- EVENTO = cancelamentos etc.; ler a chave do evento e marcar a NfseEmitida correspondente (status cancelada) quando aplicavel.
- gerarDanfse (nfse-node/danfse) renderiza o PDF das notas importadas a partir do XML, mas mostra a hora da emissao em UTC (19:49 em vez de 16:49): corrigir/ajustar se viavel (bug compartilhado com o DANFSe atual).
- O servico atual NfseNacionalDistribuicaoService grava o cursor NfseDfeSync.ultimoNsu mesmo ignorando documentos: a importacao precisa reprocessar desde NSU 0 (ou cursor separado).

Usuario: "se tiver como buscar no sistema da receita as notas lancadas la e recupera tambem seria bom".

</specifics>

<deferred>
## Deferred Ideas

- Lancar notas de entrada automaticamente no Contas a Pagar do Athos.

</deferred>
