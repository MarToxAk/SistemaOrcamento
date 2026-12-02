# Phase 59: Contas a Receber: notas fiscais vinculadas (NF-e Athos + NFS-e) - Context

**Gathered:** 2026-12-02
**Status:** Ready for planning

<domain>
## Phase Boundary

Ampliar o que a Fase 47 entregou em /contas-receber/notas: hoje so aparecem NF-e ligadas a boletos emitidos pelo sistema (CobrancaBoleto) e NFS-e da tabela NfseEmitida. Esta fase faz o Contas a Receber exibir TODAS as NF-e emitidas no Athos (tabela `nota`, modelo 55, ~676 notas desde 09/2025 no clone) e todas as NFS-e, mostrando a nota em cada titulo/boleto, na aba do cliente e na lista geral, e sinalizando titulos sem nota. SOMENTE LEITURA no Athos.

</domain>

<decisions>
## Implementation Decisions

### Escopo das NF-e
- Mostrar todas as NF-e emitidas no Athos (nfechaveacesso nao nula), com ou sem boleto, inclusive canceladas com selo "Cancelada" (resposta 1a).
- NFS-e: todas as linhas de NfseEmitida (inclui as que a Fase 60 importar do ADN).

### Onde aparece
- Lista geral /contas-receber/notas + aba Notas do cliente + linha expandida de cada titulo/boleto (resposta 2a).

### Titulos sem nota
- Selo "Sem nota" no titulo/boleto e filtro "titulos sem nota fiscal" (resposta 3a).

### Decided autonomously
- [Dados] Q: "Como ler as NF-e?" → Selected: "Nova consulta SELECT no Athos sobre `nota` com LEFT JOIN venda_nota -> conta_receber para os titulos vinculados, compativel com PG 9.0.5 (validar no clone athos-teste)" — consulta interna, troca local
- [API] Q: "Formato da resposta" → Selected: "Estender GET /cobranca/notas de forma aditiva (campos novos: cancelada, chave, serie, origem 'athos'|'boleto'); manter tipos existentes" — aditivo, nao quebra consumidores
- [API] Q: "Volume" → Selected: "Filtro por periodo/cliente/numero e limite com truncado, como ja feito para NFS-e" — padrao existente
- [Download] Q: "PDF/XML de NF-e sem boleto" → Selected: "Reusar DanfePdfService e o XML de nota.xml do Athos, mesmo caminho do ZIP da Fase 47" — reuso
- [Sem nota] Q: "Como saber se o titulo tem nota" → Selected: "Titulo tem nota se houver NF-e via venda_nota ou NfseEmitidaTitulo" — regra interna

### Claude's Discretion
- Layout dos selos e filtros segue o padrao visual da Fase 58 (bom-custo-design).

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- apps/backend/src/modules/cobranca/cobranca-notas.service.ts (listarNotas, listarNfeDosBoletos, ZIP)
- AthosService.buscarNfeResumoPorTitulos (athos.service.ts ~2841)
- DanfePdfService, rota nfe/danfe
- apps/frontend/src/app/contas-receber/notas/page.tsx

### Established Patterns
- Athos e PG 9.0.5: sem recursos PG10+; usar to_char para datas; falha do Athos vira aviso, nao derruba a lista.
- InternalAuthGuard global (x-internal-api-key).

### Integration Points
- Lista de titulos/boletos do contas-receber (linha expansivel D-05 da Fase 47) e aba Notas do cliente.

</code_context>

<specifics>
## Specific Ideas

Usuario quer "aparecer todas as notas no sistema contas a receber, tanto nota fiscal do Athos quanto nota fiscal de servico".

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>
