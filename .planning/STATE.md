---
gsd_state_version: "1.0"
milestone: v2.5
milestone_name: API de Produtos Compostos (Kits) no Athos
current_phase: 57
current_phase_name: Padronizacao visual de todas as paginas do frontend
status: executing
stopped_at: Phase 58 UI-SPEC approved
last_updated: "2026-12-31T17:02:31.180Z"
last_activity: 2026-12-31
last_activity_desc: Phase 57 execution started
state_head: 5fb59f133c0a83173e137f38e536e48fbfb3bb70
progress:
  total_phases: 20
  completed_phases: 4
  total_plans: 135
  completed_plans: 111
  percent: 20
---

# STATE.md - Sistema de Orcamento BomCusto

Last updated: 2026-09-04 — Fase 40 verificada retroativamente (código já implementado em commit 5d5270d); milestone v2.5 completo
Current phase: 57
Milestone: v2.5 — API de Produtos Compostos (Kits) no Athos

---

## Current Position

Phase: 58 (Padronizacao visual de todas as paginas do frontend) — READY TO EXECUTE
Plan: 7 of 7
Status: Ready to execute
Last activity: 2027-01-01 - Completed quick task 270101-f19: MCP das duas lojas, etapa 1

Progress: [██░░░░░░░░] 20% (2/2 phases complete)

## Planning Gate Overrides

- **2026-11-22 — Phase 52 (gap closure):** the decision-coverage gate (`check.decision-coverage-plan`) returned `could-not-parse` — `52-CONTEXT.md` lists decisions as plain bullets under `## Implementation Decisions`, with no `D-NN:` IDs (the plans cite `D-46`/`D-52`, which do not exist in the CONTEXT). The user chose **Proceed anyway** (option 1) after being shown the options, so planning could complete. verify-phase should re-surface this. Fix option: normalize the CONTEXT decision bullets to `- **D-NN:** ...` and re-run the gate.

## Project Status

| Phase | Title | Status |
|-------|-------|--------|
| 1 | Seguranca e Autenticacao | complete (v1.0) |
| 2 | Confiabilidade de Integracoes | complete (v1.0) |
| 3 | Correcoes de Fluxo e Qualidade de Dados | complete (v1.0) |
| 4 | Testes e CI | complete (v1.0) |
| 5 | UX do Painel e Area do Cliente | complete (v1.0) |
| 6 | Aprovacao de Orcamento pelo Cliente com Associacao Athos | complete (v1.1) |
| 7 | Mensagens Automaticas ao Cliente via Chatwoot | complete (v1.2) |
| 8 | UX das Paginas Publicas do Cliente | complete (v1.2) |
| 9 | Fluxo de Migration Idempotente | complete (v1.3) |
| 10 | Operacao Segura de Update | complete (v1.3) |
| 11 | Webhook EFI sem assinatura obrigatoria | complete (v1.4) |
| 12 | Conciliacao Athos no backend | complete (v1.4) |
| 13 | Gatilhos de checagem e sincronizacao de status | complete (v1.4) |
| 14 | Desconto controlado na emissao de NFS-e | complete (v1.4) |
| 15 | Corrigir encoding NFS-e e proxy API | complete (v1.5) |
| 16 | UI de desconto no modal NFS-e | complete (v1.5) |
| 17 | Correcao do calculo de desconto no modal NFS-e | complete (v1.6) |
| 18 | Correcoes NFS-e - RPS e Tomador | complete (v1.7) |
| 19 | API de busca de cliente Athos | complete (v1.8) |
| 20 | Resolucao de tomador por cliente selecionado | complete (v1.8) |
| 21 | UI NFS-e, observabilidade e testes | complete (v1.8) |
| 22 | Correcao webhook EFI /pix e fallback NfseService | complete (v1.9) |
| 23 | Notificacao de Caixa Interna — Hardening AthosListenerService | complete (v2.0) |
| 24 | API Contas a Pagar — Endpoint POST e autenticacao obrigatoria | complete (v2.0) |
| 25 | Upload de Anexos — Gravacao SMB e registro tabela anexo | complete (v2.0) |
| 26 | Status Pagina Producao — Layout Kanban 3 colunas | complete (v2.0) |
| 27 | Dashboard de Contas a Receber — Read-Only | complete (v2.0) |
| 28 | Pagina de Detalhe do Cliente + Schema Prisma | complete (v2.1) |
| 29 | Boleto Consolidado via EFI Bank | complete (v2.1) |
| 30 | Emissao de NFS-e a partir de Titulos | complete (v2.1) |
| 31 | Historico NFS-e + Consulta NF Athos | complete (v2.1) |
| 32 | API de Busca de Produto | complete (v2.2) |
| 33 | API de Escrita de Produto | complete (v2.2) |
| 34 | Frontend de Gestao de Produtos | skipped — decisão API-only (2026-06-17) |
| 35 | Backend White-Label | complete (v2.3) |
| 36 | Frontend White-Label | complete (v2.3) |
| 999.1 | Gerenciamento de layout do PDF pela interface | complete (v2.3) |
| 37 | Motor de Defaults (Descoberta por Moda) | complete (v2.4) |
| 38 | Aplicacao de Defaults na Criacao de Produto | complete (v2.4) |
| 39 | Scaffold, Leitura e Spikes de Introspecao | complete (v2.5) |
| 40 | Write CRUD (POST + PATCH + DELETE + flag usaprodutocomposto) | complete (v2.5, retroactive) |
| 41 | Contas a Pagar: Layout, Paineis Fiscais e Fix EFI | not started |

## Milestones Archived

- v1.0 — phases 1-5 (.planning/milestones/v1.0-ROADMAP.md)
- v1.1 — phase 6 (.planning/milestones/v1.1-ROADMAP.md)
- v1.2 — phases 7-8 (.planning/milestones/v1.2-ROADMAP.md)
- v1.3 — phases 9-10 (.planning/milestones/v1.3-ROADMAP.md)
- v1.4 — phases 11-14 (.planning/milestones/v1.4-ROADMAP.md)
- v1.5 — phases 15-16 (.planning/milestones/v1.5-ROADMAP.md)
- v1.6 — phase 17 (.planning/milestones/v1.6-ROADMAP.md)
- v1.7 — phase 18 (.planning/milestones/v1.7-ROADMAP.md)
- v1.8 — phases 19-21 (.planning/milestones/v1.8-ROADMAP.md)
- v1.9 — phase 22
- v2.0 — phases 23-27 (.planning/milestones/v2.0-ROADMAP.md)
- v2.1 — phases 28-31 (.planning/milestones/v2.1-ROADMAP.md)
- v2.2 — phases 32-33 (não arquivado separadamente; UAT/verificação diferidas — ver Deferred Items)
- v2.3 — phases 35-36 + 999.1 (.planning/milestones/v2.3-ROADMAP.md)
- v2.4 — phases 37-38 (.planning/milestones/v2.4-ROADMAP.md)

## Project Reference

See: .planning/PROJECT.md (updated 2026-06-29)
Core value: Orcamentos criados, aprovados e cobrados sem intervencao manual
Current focus: v2.5 — API de Produtos Compostos (Kits) no Athos (Fases 39-40)

## Active Context

- Milestone v2.5 (API de Produtos Compostos / Kits no Athos) iniciado. Roadmap definido em 2026-06-29.
- 2 fases: Phase 39 (scaffold + leitura + 3 spikes DB — NEEDS RESEARCH-PHASE) → Phase 40 (write CRUD + testes — gated no write GRANT).
- Expansao da superficie de escrita Athos para uma segunda tabela: produto_composto.
- Stack: NestJS + pg (Pool raw) + class-validator. Zero novas dependencias npm.
- Gate critico: GRANT INSERT, UPDATE, DELETE ON produto_composto + USAGE,SELECT na sequence — deve ser concedido no Athos antes da verificacao da Phase 40.
- Padrao: AthosProdutoCompostoService + controller inseridos no AthosModule existente; sem novo modulo NestJS.
- Divida diferida v2.2: UAT/verificacao humana das Fases 32/33 — ver Deferred Items.
- Seguranca v2.3: acao pre-deploy CR-01 (env vars do painel admin) — ver 999.1-SECURITY.md.

## Decisions Log

| Date | Decision | Reason |
|------|----------|--------|
| 2026-05-03 | Iniciar v1.3 focado em migration reliability | Erro de migration no update via compose bloqueia deploy |
| 2026-05-03 | Nao usar pesquisa externa para v1.3 | Escopo interno e tecnico conhecido |
| 2026-05-04 | Nao usar n8n para notificacao de pagamento | Fluxo deve ficar na aplicacao backend principal |
| 2026-05-04 | Checar pagamento no Athos ao abrir e ao enviar orcamento | Sincronizar status com estado real do caixa |
| 2026-05-04 | Incluir desconto opcional na emissao de NFS-e | Necessidade fiscal de deducao por percentual/valor sobre total pago |
| 2026-05-04 | v1.5 foca em dois bugs de NFS-e: mojibake no backend + UI de desconto ausente no frontend | Emissao de NFS-e com valor correto nao era possivel sem esses fixes |
| 2026-05-04 | v1.6 foca no path errado de quote?.totais?.valor no frontend | Base de calculo era sempre 0, quebrando todos os calculos de desconto no modal NFS-e |
| 2026-05-04 | Corrigir quote?.totais?.valor para quote?.body?.totais?.valor em 6 pontos do modal NFS-e | totais existe somente dentro de body no tipo QuoteDetail; acesso direto retornava undefined |
| 2026-05-04 | Usar Record<string, string | number | boolean> no body do POST NFS-e | descontoAtivo precisava ser boolean true para satisfazer igualdade estrita do backend |
| 2026-05-15 | Kanban 3-colunas com PRODUCTION_STATUSES.map substituindo tabela em /status | Estrutura visual base para Plan 02 (cards) e Plan 03 (filtro carimbo) |
| 2026-05-15 | Mobile tabs via activeMobileTab state — nao scroll horizontal nem accordion | Decisao D-03 do CONTEXT: uma coluna visivel por vez com Bootstrap nav-tabs |
| 2026-05-15 | Cards placeholder #numero em Plan 01 — Plan 02 expande para card completo | Separacao de concerns: estrutura primeiro, conteudo depois |
| 2026-05-15 | renderQuoteCard como funcao interna (closure) — captura pdfLoadingId e highlightedId sem prop drilling | Funcao interna permite reuso desktop+mobile sem passar props adicionais |
| 2026-05-15 | Badge PAGO_CAIXA=bg-success, PIX_CONFIRMADO=bg-primary, AGUARDANDO=bg-warning | Mapeamento badge->cor Bootstrap definido em D-05 e interfaces do plan |
| 2026-05-15 | borda superior do card via .status-border-{statusKey} — identidade visual por coluna | Cada card identifica sua coluna kanban pela cor da borda superior (verde/azul/laranja) |
| 2026-05-15 | Contagem nos botoes do filtro usa quotes (total), nao visibleQuotes | Cada botao mostra quantos cards entrariam se selecionado, independente do filtro ativo (D-12) |
| 2026-05-15 | badgeFilter nao persiste — reseta para TODOS a cada carregamento | D-14 exige nao persistir filtro; sem localStorage.setItem para badgeFilter |
| 2026-05-21 | summary de contas a receber calculado via Array.reduce no Node.js (nao subquery SQL) | Evita subquery adicional e mantém query principal simples |
| 2026-05-21 | LIMIT 100 hardcoded na query de dashboard de contas a receber | Decisao D-08: sem paginacao no frontend para este MVP |
| 2026-05-21 | datavencimento/dataemissao convertidos com instanceof Date check antes de toISOString() | Driver pg pode retornar Date ou string dependendo da configuracao pg.types |
| 2026-05-21 | Next.js API Routes como proxy para /api/athos/contas-receber/* (nao rewrites em next.config.mjs) | Padrao existente no codebase; x-api-token adicionado server-side via ATHOS_API_TOKEN |
| 2026-05-21 | Accordion fecha ao clicar no mesmo card (toggle); cache em titulosMap evita refetch ao reabrir | UX esperado: clique no card expandido fecha; dados ja carregados nao sao buscados novamente |
| 2026-05-22 | NFS-e emitidas registradas no banco proprio (nao Athos) — tabela nfse_emitida via Prisma | Athos e read-only; historico proprio evita dependencia de banco externo |
| 2026-05-22 | Boleto consolidado (multiplos titulos) em vez de por titulo | Reduz numero de boletos e simplifica cobranca para o operador |
| 2026-05-22 | Schema Prisma (cobranca_boleto + nfse_emitida) criado na Phase 28 | Ambas as tabelas sao pre-requisito para phases 29 e 30 respectivamente |
| 2026-05-22 | buscarDadosClienteContasReceber usa COALESCE(cf.nome, cj.nomefantasia, cj.razaosocial) para unificar nome PF/PJ | Padrao identico ao buscarClientePorId existente; retorna 'Cliente #N' como fallback |
| 2026-05-22 | Rota GET /dados separada de GET /titulos no AthosController | Responsabilidade unica: dados cadastrais vs titulos em aberto — diferentes consumidores |
| 2026-05-22 | Migration add_cobranca_boleto_nfse_emitida aplicada diretamente via DATABASE_URL do .env | Banco acessivel localmente; sem necessidade de defer para producao |
| 2026-05-22 | React.use(params) em Client Component Next.js 15 — nao await | Client Components nao aceitam async/await em hooks; use() e o mecanismo correto para resolver Promise de params |
| 2026-05-22 | Barra de acoes sticky bottom condicional (removida do DOM quando vazia) | D-13: nao disabled — elemento ausente do DOM garante que nao ocupa espaco nem confunde o operador |
| 2026-05-22 | Set<number> imutavel para selectedIds — novo Set a cada toggle | Imutabilidade necessaria para React detectar mudanca de estado e acionar re-render |
| 2026-05-22 | CobrancaModule importa EfiModule + AthosModule; DatabaseModule @Global() nao precisa ser importado | Padrao estabelecido: modulos globais nao precisam ser re-importados |
| 2026-05-22 | Auth EFI boleto: padrão identico ao createCardPaymentLink() — Basic Auth sem mTLS para obter Bearer token | D-03 exige reutilizacao exata do padrao existente |
| 2026-05-22 | Webhook POST /cobranca/boleto/notificacao retorna HTTP 200 sempre — erros logados internamente | D-18: evitar retentativas EFI por falha HTTP |
| 2026-05-22 | notification_url omitida quando WEBHOOK_BASE_URL/APP_URL contem localhost ou 127.0.0.1 | Mesmo padrao de isPublicUrl de createCardPaymentLink() |
| 2026-05-22 | backendFetch ja injeta x-internal-api-key — Route Handler /api/cobranca/boleto nao duplica header | internalHeaders() em backend-client.ts cobre a injecao server-side automaticamente |
| 2026-05-22 | void navigator.clipboard.writeText() no botao Copiar da linha digitavel | Suprimir aviso de floating Promise no TypeScript strict sem quebrar o comportamento |
| 2026-05-22 | Modal boleto sem Bootstrap Modal JS — React state overlay padrao pdf-modal-backdrop | Consistencia com padrao existente em orcamento/[id]/page.tsx; sem dependencia de Bootstrap JS |
| 2026-06-15 | Liberar escrita no Athos APENAS na tabela produto (excecao controlada) | Necessidade de cadastrar/editar produtos pelo sistema sem abrir o Athos diretamente |
| 2026-06-15 | Soft-delete de produto via statusproduto/vendeproduto=false — nunca DELETE fisico | Preservar integridade referencial (venda_item etc.) e historico completo |
| 2026-06-15 | SPROD-02 (auth) atribuido a Phase 32 (primeiro endpoint) | Auth estabelecida desde o inicio; nao diferida para a fase de escrita |
| 2026-06-15 | SPROD-04 (Swagger) atribuido a Phase 33 (write phase) | Documentacao cobre a superficie completa da API apos write endpoints existirem |
| 2026-06-17 | Phase 34 (Frontend de Gestao de Produtos) descartada — entrega API-only | Operador decidiu que a API REST de produtos e suficiente; UI nao necessaria para esta iteracao |
| 2026-06-17 | v2.3 usa env vars (.env por deploy) em vez de tabela empresa_config no banco | Abordagem mais simples; sem Prisma migration, sem MinIO, sem painel admin — deploy separado por empresa com .env proprio |
| 2026-06-17 | EMPRESA_PDF_TEMPLATE_PATH com fallback para template padrao .hbs — template customizado montado via volume Docker | Permite white-label de PDF sem rebuild da imagem; padrao funciona out-of-the-box |
| 2026-06-27 | OPERATIONAL_DEFAULTS definido inline em criarProduto (nao como helper compartilhado) — garante que editarProduto nunca pode alcancar defaults (D-11/OVRD-02) | Isolamento total da logica de defaults no caminho de criacao, conforme D-11 |
| 2026-06-27 | Loop do INSERT em criarProduto itera sobre merged (nao dto original) — campos preenchidos por default chegam ao SQL | Sem essa mudanca os defaults aplicados seriam ignorados na montagem das colunas |
| 2026-06-29 | v2.5 expandir superficie de escrita Athos para produto_composto (segunda excecao controlada) | Gestao de kits requer CRUD de composicao; padrao identico ao produto (v2.2) |
| 2026-06-29 | DELETE fisico em produto_composto e correto — distinto da regra de soft-delete de produto | produto_composto e tabela de composicao (link table), nao entidade com historico; Athos remove fisicamente |
| 2026-06-29 | PK serial via INSERT ... RETURNING — nunca MAX+1 — para idprodutocomposto | Padrao serial; MAX+1 causou bug de race condition em conta_pagar em producao |
| 2026-06-29 | validarFkExiste extraido para athos-fk.util.ts (COMP-08) antes de qualquer codigo de escrita | Elimina duplicacao entre AthosProdutoService e AthosProdutoCompostoService; testavel em isolamento |
| 2026-06-29 | Spikes de introspecao (COMP-07) executados antes de escrever DTO/INSERT | Tipo do dominio quantidade e triggers desconhecidos podem causar mismatch DTO/DB e rollbacks inesperados |
| 2026-09-06 | resolverTomadorQuote deriva o lookup no Athos SOMENTE de externalQuoteId, removendo o fallback para internalNumber (quick-260906-i7c) | internalNumber e autoincrement local; usa-lo como numero de orcamento Athos podia casar com orcamento alheio e pre-preencher tomador errado num documento fiscal (T-i7c-03) |
| 2026-09-06 | Endereco do tomador no formulario de orcamento: precedencia manual>Athos (D-i7c-01) — candidato manual so vence com logradouro+CEP+codigoMunicipio completos | Cadastro Athos ja provou nao ser confiavel para codigoMunicipio (260804-g0t); deixar o operador sobrescrever corrige o mesmo risco no fluxo de orcamento |

## Notes

- Arquivo de auditoria dedicado do milestone v1.8 nao foi encontrado no fechamento.
- Recomendada auditoria consolidada no inicio do proximo ciclo.
- Tech debt remanescente: testes de integração com API live IIBR (Fase 30, deferidos por indisponibilidade da API).

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 261204-9ut | Box: lancar sozinho no caixa do Athos a venda do orcamento quitado por PIX | 2026-12-04 | bfa10d25 | [261204-9ut-venda-pix-automatica-no-caixa-do-box](./quick/261204-9ut-venda-pix-automatica-no-caixa-do-box/) |
| 261208-dlg | NF-e da Receita: homologacao em hom1 e CAs publicas da SEFAZ embutidas | 2026-12-08 | 5e6acf7a | [261208-dlg-corrigir-nf-e-homologacao-hom1-e-cas-pub](./quick/261208-dlg-corrigir-nf-e-homologacao-hom1-e-cas-pub/) |
| 261117-g03 | Data de vencimento do boleto editavel no modal Gerar boleto | 2026-11-17 | ed03050 | [261117-g03-vencimento-boleto-editavel](./quick/261117-g03-vencimento-boleto-editavel/) |
| 260506-001 | Front-end nao tem nenhuma representacao visual do pagamento nem numero do pedido aparecendo | 2026-05-06 | n/a | [260506-001-frontend-pagamento-pedido-visual](./quick/260506-001-frontend-pagamento-pedido-visual/) |
| 260506-002 | Front-end nao mostra icone de pago no caixa nem numero do pedido (numeroordem) na pagina de detalhe do orcamento | 2026-05-06 | n/a | [260506-002-frontend-pago-no-caixa-numeroordem](./quick/260506-002-frontend-pago-no-caixa-numeroordem/) |
| 260506-003 | Exibir numero do pedido na lista de orcamentos com cor diferente para pagamento confirmado | 2026-05-06 | n/a | [260506-003-lista-orcamento-numero-pedido-pagamento](./quick/260506-003-lista-orcamento-numero-pedido-pagamento/) |
| 260511-swg | Gere a documentacao OpenAPI (Swagger) para os novos endpoints de Contas a Pagar e Anexos | 2026-05-11 | 271b9c9 | [260511-swg-swagger-contas-pagar-anexos](./quick/260511-swg-swagger-contas-pagar-anexos/) |
| 260511-athos | Implementar Schema Completo Athos para GET, POST e PATCH de conta_pagar | 2026-05-11 | 6aabae0, 54597d2 | [260511-athos-schema-completo](./quick/260511-athos-schema-completo/) |
| 260511-kvy | Implementar Fluxo Completo de Pagamento e GED (Patch Athos V2) com liquidacao transacional | 2026-05-11 | ba57544 | [260511-kvy-para-aplicar-este-patch-de-fluxo-complet](./quick/260511-kvy-para-aplicar-este-patch-de-fluxo-complet/) |
| 260514-001 | Correcao link de aprovacao no envio — approval link nunca gerado por guarda isAssociatedCustomer | 2026-05-14 | fabc37e | [260514-001-approval-link-correcao-envio](./quick/260514-001-approval-link-correcao-envio/) |
| 260514-002 | Notificar cliente via Chatwoot ao confirmar pagamento no caixa + simplificar mensagem PIX | 2026-05-14 | 61354fd | [260514-002-notificacao-caixa-pix-chatwoot](./quick/260514-002-notificacao-caixa-pix-chatwoot/) |
| 260514-003 | Status page: SSE tempo real, banner persistente, badge pago no caixa, botao novo orcamento | 2026-05-14 | 2369502 | [260514-003-status-page-realtime-dashboard](./quick/260514-003-status-page-realtime-dashboard/) |
| 260515-001 | Remover controle de edicao de status (Alterar status) da pagina publica | 2026-05-15 | n/a | [260515-001-remover-edicao-status-pagina-publica](./quick/260515-001-remover-edicao-status-pagina-publica/) |
| 260515-004 | Correcoes de seguranca: EFI webhook bypass + Athos timingSafeEqual | 2026-05-15 | 2ca9004, 470f652 | [260515-004-security-webhook-token-fixes](./quick/260515-004-security-webhook-token-fixes/) |
| 260518-001 | Upload de anexo Athos no Docker via pasta Samba montada (Tailscale) | 2026-05-20 | n/a | [260518-001-docker-smb-mount-fix](./quick/260518-001-docker-smb-mount-fix/) |
| 260521-bdu | Corrigir geracao de PDF: dist/ stale usava template inline antigo; recompilado com template v2 | 2026-05-21 | 024ebdf | [260521-bdu-corrigir-gera-o-de-pdf-com-template-novo](./quick/260521-bdu-corrigir-gera-o-de-pdf-com-template-novo/) |
| 260521-bkl | Remover redundancia de geracao de PDF no envio: usar PDF existente no MinIO, regenerar so se ausente | 2026-05-21 | c99af84 | [260521-bkl-remover-redund-ncia-de-gera-o-de-pdf-no-](./quick/260521-bkl-remover-redund-ncia-de-gera-o-de-pdf-no-/) |
| 260521-bqc | Refatorar status/page.tsx como Kanban 3 colunas (Aprovado/Em Producao/Pronto) com design system Bom Custo | 2026-05-21 | b3bd9b8 | [260521-bqc-refatorar-status-page-tsx-como-kanban-3-](./quick/260521-bqc-refatorar-status-page-tsx-como-kanban-3-/) |
| 260524-qaa | NFS-e: salvar linkNfse no banco, retornar no response, exibir botao download no modal | 2026-05-24 | 3e9022c | [260524-qaa-nfse-save-link-titulos](./quick/260524-qaa-nfse-save-link-titulos/) |
| 260524-qab | NFS-e: badge na tabela de titulos + botao cancelar emissao para re-emissao | 2026-05-24 | e4fcbab | [260524-qab-nfse-cancel-badge-titulos](./quick/260524-qab-nfse-cancel-badge-titulos/) |
| 260524-qac | NFS-e: cancelamento SOAP CancelarNfse ABRASF 2.04 + cancela todos com mesmo numero | 2026-05-24 | 5189653 | [260524-qac-nfse-soap-cancelar](./quick/260524-qac-nfse-soap-cancelar/) |
| 260526-kqd | Boleto EFI: itens gerados a partir de venda_item (1 item por produto/servico) seguindo logica NFS-e | 2026-05-26 | 5de96dc | [260526-kqd-arrumar-emissao-boleto-efi-criar-1-item-](./quick/260526-kqd-arrumar-emissao-boleto-efi-criar-1-item-/) |
| 260722-mqp | Adicionar protecao por senha (PasswordGate reutilizavel) na pagina /contas-receber | 2026-07-22 | c46bb55, 29d660f, cafdcc9 | [260722-mqp-adicionar-protecao-por-senha-na-pagina-c](./quick/260722-mqp-adicionar-protecao-por-senha-na-pagina-c/) |
| 260723-h65 | Auto-registro do webhook PIX na EFI no boot + correcao do webhook de pagamento por cartao (Quotes) + fix boleto notification_url | 2026-07-23 | 8aaefb1, 707df8b, 052d044, 41b5663 | [260723-h65-autoconfiguracao-dos-webhooks-de-confirm](./quick/260723-h65-autoconfiguracao-dos-webhooks-de-confirm/) |
| 260804-g0t | Corrigir emissao de NFS-e: CodigoMunicipio do tomador incorreto (codigocidade do Athos nao confiavel) causando erro E288/E58 na prefeitura — fallback automatico via ViaCEP | 2026-08-04 | 3d2f42f, 518ef6d, 4afc9f2 | [260804-g0t-corrigir-emissao-de-nfs-e-codigomunicipi](./quick/260804-g0t-corrigir-emissao-de-nfs-e-codigomunicipi/) |
| 260807-onc | Contas a receber: permitir gerar boleto incluindo titulo de desconto (valor negativo) sem NF, para abater outros titulos no mesmo boleto | 2026-08-07 | 0816e62 | [260807-onc-contas-a-receber-permitir-lancamento-de-](./quick/260807-onc-contas-a-receber-permitir-lancamento-de-/) |
| 260807-oxc | Pagina contas a receber: campo de busca por nome ou id, exibindo id junto ao nome nos cards | 2026-08-07 | e189c1c | [260807-oxc-pagina-contas-a-receber-adicionar-campo-](./quick/260807-oxc-pagina-contas-a-receber-adicionar-campo-/) |
| 260820-smb-ip-dinamico | IP do share SMB de anexos (192.168.3.203) movido de hardcoded para .env via SMB_HOST | 2026-08-20 | 671f3a3 | [260820-smb-ip-dinamico](./quick/260820-smb-ip-dinamico/) |
| 260822-hg9 | Liberar whitelist de campos na API de produtos do Athos (iddeposito, estoquedeposito, cfopsat, idunidadetrib, margemvenda1, estoqueminimo) nas tres camadas: DTO, INSERT e UPDATE — POST/PATCH descartavam esses campos silenciosamente. T3 (verificacao manual contra Athos real) pendente | 2026-08-22 | 363f24e, 345d202 | [260822-hg9-liberar-whitelist-de-campos-na-api-de-pr](./quick/260822-hg9-liberar-whitelist-de-campos-na-api-de-pr/) |
| 260827-ood | Contas a receber: acao "E-mail" que envia num unico e-mail ao cliente o boleto (PDF), a NFS-e (PDF DANFSe) e a NF-e de produto (XML cru), com verificacao de leitura (pixel 1x1 + link "Confirmar recebimento", token opaco). Model CobrancaEmailEnvio + migration, AthosService.buscarNotasFiscaisXmlPorTitulos, EmailEnvioService (nodemailer + Gmail SMTP), endpoints @Public de pixel/confirmacao, teste unitario, botao + modal no frontend. Verificacao ponta-a-ponta (curl/psql/envio real) pendente — precisa backend + DB + Gmail rodando | 2026-08-28 | 2b63a46, 1ca4fa8, 65c2723, bcfff9c, 2eb5728, 149c312, 6bba324 | [260827-ood-no-contas-a-receber-enviar-boleto-e-nota](./quick/260827-ood-no-contas-a-receber-enviar-boleto-e-nota/) |
| 260828-e3v | NF-e de produto no e-mail de contas a receber trocada de .xml para PDF (DANFE) via lib pronta nfe-danfe-pdf@1.0.3: novo DanfePdfService.gerarDanfe (coleta stream sem finalizar o doc, timeout 20s, logo best-effort via arquivo temp), AthosService.buscarNotasFiscaisXmlPorTitulos passa a retornar flag cancelada, EmailEnvioService renderiza cada NF-e como NF-e-<n>.pdf com fallback para XML cru em qualquer erro (e-mail nunca falha), endpoint autenticado de debug GET /cobranca/nfe/danfe, copy do modal frontend "NF-e (XML)" -> "NF-e (PDF)", testes unit (mock) + render real do fixture 573. Verificacao ponta-a-ponta (curl contra backend + envio real de e-mail) pendente — precisa backend + DB + SMTP rodando | 2026-08-28 | 40fad1b, aa8c6a7, d01335e, f41d506, 1f3d32e | [260828-e3v-gerar-danfe-em-pdf-da-nf-e-de-produto-a-](./quick/260828-e3v-gerar-danfe-em-pdf-da-nf-e-de-produto-a-/) |
| 260828-g45 | Backfill das NFS-e via Distribuicao de DF-e do ADN (lib nfse-node@0.3.2, ESM): novo NfseNacionalDistribuicaoService.sincronizar() caminha os NSUs, casa por numeroNfse e preenche NfseEmitida.chaveAcesso + xmlNacional (idempotente), endpoint autenticado POST /cobranca/nfse/sincronizar-dfe (sem cron). DanfseNacionalPdfService renderiza o DANFSe nacional NT 008/2026 (com canhoto) via nfse-node/danfse. CobrancaService.baixarDanfsePdf agora em 3 tiers (xmlNacional -> chaveAcesso+consulta -> fallback legado linkNfse intacto). Migration a mao (xmlNacional + tabela NfseDfeSync) ja aplicada no banco de dev. 33/33 suites e 421/421 testes verdes, tsc limpo. Backfill real (~248 NSUs), render nacional real e reenvio de e-mail de teste pendentes — precisam rede real SEFIN/ADN | 2026-08-28 | b95d08f, 8637598, 17666b6, 7748a14, d5f0e8a, e6c70ce, bf70fdb | [260828-g45-backfill-das-nfs-e-via-distribuicao-dfe-](./quick/260828-g45-backfill-das-nfs-e-via-distribuicao-dfe-/) |
| 260901-mrr | Anexo Athos dava ETIMEDOUT: deploy/docker-compose.vps.yml nao repassava SMB_HOST ao container (task 260820 ficava inerte em producao) + IP configurado estava errado (192.168.3.203 em vez de 192.168.33.203, confirmado com Test-NetConnection). Corrigido repasse no compose, teste novo (getSmbDebugInfo().share), SMB_HOST documentado em .env.example e IP correto aplicado em .env/deploy/stack.env (nao versionados). 8/8 testes verdes | 2026-09-01 | 1b84ccc, d3620b3 | [260901-mrr-corrigir-bug-de-anexo-athos-ip-do-share-](./quick/260901-mrr-corrigir-bug-de-anexo-athos-ip-do-share-/) |
| 260902-gi9 | Emissao de NFS-e dentro do orcamento (/orcamento/[id]) estava incompleta e sem enviar endereco do tomador ao SEFIN (mesmo bug fiscal ja corrigido no fluxo de contas a receber em 260804-g0t). Adicionado NfseService.resolverTomadorQuote() (externalQuoteId -> orcamento -> cliente Athos), endereco agora enviado na DPS, descricaoServico e IBS/CBS no formulario, endpoint GET /quotes/[id]/nfse/tomador com proxy no frontend para auto-preenchimento quando ha cliente associado. cobranca/** e contas-receber/** intocados (D-00). 5/5 testes novos verdes, build/tsc limpos. Verificacao E2E humana (Athos+SEFIN reais) pendente | 2026-09-02 | 8fbac9c, 3990402, 8e3e9cf | [260902-gi9-ajuste-na-emissao-de-nota-fiscal-de-serv](./quick/260902-gi9-ajuste-na-emissao-de-nota-fiscal-de-serv/) |
| 260902-hal | Apos emitir NFS-e automaticamente pelo orcamento (/orcamento/[id]), o DANFSe nacional (mesmo renderizador de 260828-g45) agora e gerado e entregue ao cliente automaticamente via Chatwoot (NfseService.enviarDanfseParaCliente -> DanfseNacionalPdfService.gerar + ChatwootService.sendAttachment), destino resolvido so por quote.conversationId (nunca busca por nome/documento, T-HAL-01). Envio sincrono (aguardado); resposta ganha campo envioChatwoot{enviado,motivo?}; falha de entrega e best-effort (nunca derruba a emissao ja concluida) e aparece na mensagem de sucesso da tela. cobranca/** e contas-receber/** intocados (D-06). Divergencia aceita: download manual (GET /nfse/pdf) continua no renderizador legado, layout diferente do DANFSe enviado (D-07). 4/4 testes novos verdes, suite completa 36/36 (433 testes), build backend+frontend limpos. Verificacao E2E humana (SEFIN+Chatwoot reais) pendente | 2026-09-02 | c3fbaf5, 3b07645, e1e2f8e | [260902-hal-ap-s-emitir-a-nfs-e-automaticamente-pelo](./quick/260902-hal-ap-s-emitir-a-nfs-e-automaticamente-pelo/) |
| 260905-dzi | Pagina de detalhe do cliente (/contas-receber/[idcliente]) ganhou: contas ja pagas (historico via conta_recebida), itens mais comprados (top-10 por valor e por quantidade) e mes de maior gasto + cards de resumo. DB Athos inacessivel desta maquina (sem Tailscale) — logica validada via suite mockada (12/12 + 53/53 regressao), tsc limpo. Human-check contra Athos real em /contas-receber/2829 pendente (registrado em WINDOWS.md) | 2026-09-05 | f823003, 30492e2, 23c7438 | [260905-dzi-atualizar-p-gina-de-detalhes-do-cliente-](./quick/260905-dzi-atualizar-p-gina-de-detalhes-do-cliente-/) |
| 260905-ena | Layout da pagina de detalhe do cliente (/contas-receber/[idcliente]) migrado para o mesmo AdminShell/PlainAdmin (sidebar/topbar) da pagina principal contas-receber: as ~42 regras CSS pa-* (antes so no page.tsx da lista) foram movidas para admin-shell.tsx como fonte unica, `.pa-pill-danger` adicionado, header/hook Bootstrap antigos removidos. Re-skin puro — todos os dados/logica/copy preservados (dados cadastrais, titulos, contas pagas, itens mais comprados, gasto por mes, NFS-e/notas fiscais, barra de acoes). tsc/build limpos e loops de verificacao (CSS, simbolos, copy, gate de escopo) passaram. Human-check visual (7 pontos) contra Athos real pendente — sem Tailscale nesta maquina (registrado em WINDOWS.md) | 2026-09-05 | 1c87919, 2e781da, c03470c | [260905-ena-atualizar-layout-da-pagina-de-detalhes-d](./quick/260905-ena-atualizar-layout-da-pagina-de-detalhes-d/) |
| 260905-gxv | Pagina principal contas-receber ganhou 2 novos widgets PlainAdmin: "Item Mais Vendido (Historico)" — top produto e top servico separados por valor total desde o inicio (via produto.tipoproduto), novo endpoint AthosService.buscarIndicadoresContasReceber + rota GET /athos/contas-receber/dashboard/indicadores + proxy Next protegido por requireAdminSession — e "Clientes Inativos" — clientes com pelo menos 1 venda historica sem pedido novo ha mais de 180 dias (venda.data). SQL compativel com Postgres 9.0.5 (sem FILTER/LATERAL/GROUPING SETS). 14/14 testes novos + 76/76 regressao do modulo, tsc/build limpos, escopo isolado (so os 5 arquivos declarados). Human-check contra Athos real pendente — sem Tailscale nesta maquina | 2026-09-05 | 9a56ed9, 8ac1f99 | [260905-gxv-adicionar-na-pagina-principal-de-contas-](./quick/260905-gxv-adicionar-na-pagina-principal-de-contas-/) |
| 260906-i7c | Corrigir emissao de NFS-e de servico no orcamento (/orcamento/[id]): resolverTomadorQuote() agora devolve `motivo` diagnosticavel em vez de falhar em silencio (sem-vinculo-athos/orcamento-nao-encontrado/cliente-nao-vinculado/cliente-sem-cadastro/athos-indisponivel) e remove o fallback perigoso para internalNumber (podia casar com orcamento alheio no Athos, T-i7c-03); EmitirNfseNacionalDto ganha 5 campos opcionais de endereco com precedencia manual>Athos (D-i7c-01, so vence quando logradouro+CEP+codigoMunicipio completos); novo componente TomadorAthosSearch (busca remota debounced em GET /api/athos/clientes) integrado ao formulario, que agora tem os 5 campos de endereco editaveis e alerta de motivo em portugues. cobranca/** e contas-receber/** intocados (D-00/D-06). 7 testes novos + 32/32 modulo nfse + 492/492 regressao completa do backend, tsc/build limpos. Human-check (prefill com/sem Athos, busca real, XML assinado com endereco manual) pendente — sem Tailscale nesta maquina (registrado em WINDOWS.md) | 2026-09-06 | af38f1b, e3046a9, 0d12648 | [260906-i7c-corrigir-emissao-de-nfs-e-de-servico-no-](./quick/260906-i7c-corrigir-emissao-de-nfs-e-de-servico-no-/) |
| 260906-iz0 | Corrigido 404 "Orcamento nao encontrado" real (reportado pelo usuario com dev server rodando) ao emitir NFS-e no orcamento: NfseService buscava o Quote so por UUID (`findUnique({ where: { id } })`), mas a URL/frontend usam `internalNumber` (ex: /orcamento/22764) ou `externalQuoteId`. Novo util compartilhado `quote-identifier.util.ts` (`findQuoteByIdentifierBasic`) com a ordem externalQuoteId->internalNumber->id, usado nos 5 pontos do NfseService e no `QuotesService.findQuoteByIdentifier` (elimina duplicacao de um bloco `include` 3x repetido). Corrigido tambem bug de precisao (T-iz0-02): candidato externalQuoteId agora vem de `BigInt(string)` direto, nunca via `Number()`, evitando casar orcamento errado num documento fiscal acima de MAX_SAFE_INTEGER. Merge com 260906-i7c exigiu resolver conflito manual em nfse.service.ts (precedencia de endereco manual>Athos preservada, usando quote.id ja resolvido) e atualizar mocks de teste (findUnique->findFirst). 502/502 testes backend + tsc limpos apos o merge | 2026-09-06 | a7cfdb6, cdff771, d25e892 | [260906-iz0-corrigir-404-orcamento-nao-encontrado-ao](./quick/260906-iz0-corrigir-404-orcamento-nao-encontrado-ao/) |
| 260913-hhi | Microsite standalone promo/ (Vite+React+node:http/node:sqlite) portando o mock aprovado de sorteio Dia das Criancas: cadastro de cupom (nome/telefone/NFC-e) vinculado a ?id=NNNN persistido em SQLite dedicado, cupom unico (UNIQUE + pre-check + catch), guarda de id invalido, rate limit 10/10min, export CSV protegido por token com fail-closed (503 sem PROMO_ADMIN_TOKEN), e empacotamento Docker (2 estagios, runtime sem dependencias) + compose/nginx dedicados para promocao.bomcustoilhabela.com.br, sem tocar no app de orcamento (D-01) nem no Athos (D-02). 30/30 testes verdes, check.mjs tracer/hardening/deploy passam. Human-check de producao (deploy real na VPS com DNS/TLS) pendente de ambiente | 2026-09-13 | 2dbacc7 | [260913-hhi-criar-pagina-de-sorteio-baseada-em-d-dow](./quick/260913-hhi-criar-pagina-de-sorteio-baseada-em-d-dow/) |
| 260913-ivr | Microsite de sorteio ganhou validacao do cupom fiscal (COO) contra o Athos: novo endpoint GET /api/athos/venda/verificar-cupom no backend NestJS (autenticado por x-api-token + x-internal-api-key, valor minimo R$50 sempre no servidor, avaliacao em JS dos booleanos/valor nao confiaveis do Athos), consumido por promo/server/athos.js (fetch nativo, zero dependencia) com fail-closed simetrico (422 cupom_fiscal_invalido, 503 validacao_indisponivel, nunca grava linha parcial). Cadastro aceito agora dispara WhatsApp best-effort via Evolution API (promo/server/whatsapp.js) com texto do sorteio + link do Instagram, numero normalizado para 55+DDD+numero; falha no envio nunca desfaz o cadastro. Segredos (apikey, tokens, nome da instancia) apenas em deploy/promo.env, gate de forma-de-segredo (UUID/hex longo) no check.mjs. apps/frontend e deploy do app de orcamento sem diff (D-01/D-02 preservados). 285/285 testes backend + 67/67 testes promo verdes. Human-check contra Athos real e instancia WhatsApp real pendente de ambiente (sem Tailscale/VPS nesta maquina) | 2026-09-13 | 6852837, 4e16112, 4421d24 | [260913-ivr-adicionar-ao-microsite-de-sorteio-promo-](./quick/260913-ivr-adicionar-ao-microsite-de-sorteio-promo-/) |
| 261122-rlb | Variar por IA (anti-spam) os textos da pesquisa: link, cupom e convite do Google | 2026-11-22 | 9be4ac8 | [261122-rlb-variar-por-ia-os-textos-da-pesquisa-fase](./quick/261122-rlb-variar-por-ia-os-textos-da-pesquisa-fase/) |
| 261123-ot3 | Fechamento Chatwoot: webhook sem pesquisa e pesquisa só para pedido entregue/enviado | 2026-11-23 | c07eb74 | [261123-ot3-fechamento-chatwoot-webhook-sem-pesquisa](./quick/261123-ot3-fechamento-chatwoot-webhook-sem-pesquisa/) |
| 261128-ffd | Custo da proposta = valorcustounitario do Athos e ajuste por Margem % sobre o custo (markup) | 2026-11-28 | quick/custo-e-margem-da-proposta | [261128-ffd](./quick/261128-ffd-custo-e-margem-da-proposta-custo-valorcu/) |
| 261128-g1i | Template base com instrucoes para IA para download (orcamento e proposta) | 2026-11-28 | quick/template-base-para-ia | [261128-g1i](./quick/261128-g1i-template-base-com-instrucoes-para-ia-par/) |
| 261130-dd6 | Itens da proposta legiveis em telas medias (cartao por container query) | 2026-11-30 | 262ed42c | [261130-dd6-itens-da-proposta-legiveis-em-telas-medi](./quick/261130-dd6-itens-da-proposta-legiveis-em-telas-medi/) |
| 261130-fur | Botao Excluir na lista de propostas (so RASCUNHO/CANCELADA sem PDF assinado) | 2026-11-30 | e5f65ac9 | [261130-fur-botao-excluir-na-lista-de-propostas-so-r](./quick/261130-fur-botao-excluir-na-lista-de-propostas-so-r/) |
| 261130-gzw | Associar item avulso da proposta a produto do Athos (trocar/desfazer, tambem em Enviada) | 2026-11-30 | 7cece2ce | [261130-gzw-associar-item-avulso-da-proposta-a-produ](./quick/261130-gzw-associar-item-avulso-da-proposta-a-produ/) |
| 261130-v5j | Corrigir dCompet da DPS NFS-e Nacional (UTC apos 21h rejeitada) | 2026-11-30 | 86e55228 | [261130-v5j-corrigir-dcompet-da-dps-nfs-e-nacional-e](./quick/261130-v5j-corrigir-dcompet-da-dps-nfs-e-nacional-e/) |
| 261231-e27 | Athos: custo calculado ao criar produto, descricao repetida recusada e margens recalculadas ao editar | 2026-12-31 | a94f6d18 | [261231-e27-corrigir-custo-descricao-repetida-e-marg](./quick/261231-e27-corrigir-custo-descricao-repetida-e-marg/) |
| 261231-eto | Athos: recalculo de custo dos produtos compostos em todos os niveis, com previa, confirmacao e base unidade/caixa | 2026-12-31 | 58774e24 | [261231-eto-recalculo-de-custo-dos-compostos-do-atho](./quick/261231-eto-recalculo-de-custo-dos-compostos-do-atho/) |
| 261231-i56 | Athos: trava contra alteracoes simultaneas no recalculo de custo dos compostos | 2026-12-31 | a452da70 | [261231-i56-travar-contra-concorrencia-o-recalculo-d](./quick/261231-i56-travar-contra-concorrencia-o-recalculo-d/) |
| 261231-iuu | Athos: API de produtos com todos os campos fiscais e preenchimento padrao | 2026-12-31 | 5fb59f13 | [261231-iuu-athos-api-de-produtos-com-todos-os-campo](./quick/261231-iuu-athos-api-de-produtos-com-todos-os-campo/) |
| 270101-epu | Athos: conferencia opcional de IBS/CBS pela calculadora do Simples Nacional | 2027-01-01 | ff9b354e | [270101-epu-calculadora-rtc-simples-nacional-na-api-](./quick/270101-epu-calculadora-rtc-simples-nacional-na-api-/) |
| 270101-f19 | MCP das duas lojas, etapa 1: login, 18 ferramentas, catalogo de todas as APIs e consultas | 2027-01-01 | e6ce0e7e | [270101-f19-mcp-com-instrucoes-para-todas-as-apis-do](./quick/270101-f19-mcp-com-instrucoes-para-todas-as-apis-do/) |

---

## Deferred Items

Itens reconhecidos (acknowledged) e deferidos no fechamento do milestone v2.1 em 2026-06-08:

**16 quick_tasks sinalizados como `missing` pelo `audit-open`** — todos efetivamente **concluídos** (cada um possui `SUMMARY.md` com `status: complete` e/ou commit registrado na tabela de quick tasks acima). A sinalização é **falso-positivo de ferramenta**: o SDK procura `SUMMARY.md` exato, mas estas tarefas usam nome prefixado (`{slug}-SUMMARY.md`) ou têm `PLAN.md` com status stale. Nenhum representa trabalho real pendente.

| Categoria | Item | Status real |
|-----------|------|-------------|
| quick_task | download-nfse-contas-receber | complete (falso-positivo SDK) |
| quick_task | 260506-001-frontend-pagamento-pedido-visual | complete (falso-positivo SDK) |
| quick_task | 260506-002-frontend-pago-no-caixa-numeroordem | complete (falso-positivo SDK) |
| quick_task | 260506-003-lista-orcamento-numero-pedido-pagamento | complete (falso-positivo SDK) |
| quick_task | 260511-swg-swagger-contas-pagar-anexos | complete (falso-positivo SDK) |
| quick_task | 260514-001-approval-link-correcao-envio | complete (falso-positivo SDK) |
| quick_task | 260514-002-notificacao-caixa-pix-chatwoot | complete (falso-positivo SDK) |
| quick_task | 260514-003-status-page-realtime-dashboard | complete (falso-positivo SDK) |
| quick_task | 260515-001-remover-edicao-status-pagina-publica | complete (falso-positivo SDK) |
| quick_task | 260515-002-menu-carimbos-status-page | complete (falso-positivo SDK) |
| quick_task | 260515-003-filtro-carimbo-somente | complete (SUMMARY complete; PLAN stale) |
| quick_task | 260515-004-security-webhook-token-fixes | complete (SUMMARY complete; PLAN stale) |
| quick_task | 260518-001-docker-smb-mount-fix | complete (SUMMARY complete; PLAN stale) |
| quick_task | 260521-bdu-corrigir-geracao-pdf-template-novo | complete (falso-positivo SDK) |
| quick_task | 260521-bkl-remover-redundancia-geracao-pdf | complete (falso-positivo SDK) |
| quick_task | 260521-bqc-refatorar-status-page-kanban-3-colunas | complete (falso-positivo SDK) |
| quick_task | 260524-qaa-nfse-save-link-titulos | complete (SUMMARY complete; PLAN stale) |
| quick_task | 260526-kqd-arrumar-emissao-boleto-efi | complete (falso-positivo SDK) |

Tech debt aceitável remanescente (não bloqueia): testes de integração com API live IIBR (Fase 30, deferidos por indisponibilidade da API).

---

Itens reconhecidos (acknowledged) e deferidos no fechamento do milestone **v2.3** em 2026-06-23:

**Dívida de UAT/verificação de milestone anterior (v2.2 — APIs de Produto), nunca fechada:**

| Categoria | Item | Status |
|-----------|------|--------|
| uat | 32-HUMAN-UAT.md (API de Busca de Produto) | partial — 6 cenários pendentes (ciclo v2.2) |
| uat | 33-HUMAN-UAT.md (API de Escrita de Produto) | partial — 4 cenários pendentes (ciclo v2.2) |
| verification | 32-VERIFICATION.md | human_needed (ciclo v2.2) |
| verification | 33-VERIFICATION.md | human_needed (ciclo v2.2) |

Motivo do deferimento: pertencem ao ciclo v2.2 (não ao v2.3 White-Label). São APIs de produto já em uso em produção; o UAT humano e a verificação ficaram pendentes mas não bloqueiam o White-Label. Tratar com `/gsd-audit-uat` num ciclo futuro de saneamento.

**Dívida de segurança do v2.3 (documentada, deploy interno):** ver `999.1-SECURITY.md` — CR-01 (gate de senha fail-open, exige definir env vars antes do deploy), T-SANDBOX (Chromium --no-sandbox aceito p/ deploy interno).

## Operator Next Steps

- Obter GRANT de escrita em produto_composto do DBA (INSERT/UPDATE/DELETE + USAGE/SELECT na sequence) — Fase 40 esta implementada e testada, mas o caminho feliz real de escrita contra o Athos de producao so pode ser live-verified apos o GRANT
- Fechamento formal do milestone v2.5 (`/gsd-complete-milestone v2.5`) pausado aguardando decisao sobre a divida de UAT/verificacao da v2.2 (Fases 32/33) apontada pelo pre-close artifact audit — nao bloqueia trabalho novo
- Fase 41 (Contas a Pagar: Layout, Paineis Fiscais e Fix EFI) aberta no Backlog do ROADMAP.md — rodar `/gsd-discuss-phase 41`

### Roadmap Evolution

- Phase 55 added (2026-11-27): Proposta comercial atacado e revenda para orgaos publicos (produtos do Athos com nome/preco ajustaveis so na proposta, ajuste nao e desconto, PDF institucional por template, fechamento lanca orcamento no Athos).
- Phase 54 execucao (2026-11-25): planos 54-01..54-10 concluidos e mesclados (ondas 1-3); gate backend 1951 testes verdes, tsc backend/frontend limpos. Pendentes: 54-11 e 54-12 (checkpoints humanos: NFSE_OVERRIDE_PASSWORD no deploy, escopo gn.receipts.read na EFI, nota privada no Chatwoot de producao, reconciliacao #26809, UAT NFS-e).
- Phase 54 added (2026-11-25): Pagamento PIX efetivo considerando desconto (caso #26809), comprovante EFI na conversa privada do Chatwoot e emissao de NFS-e no orcamento (so pagamento integral; sem confirmacao exige senha).
- Phase 53 added (2026-11-23): Lançamento automático da venda no caixa do Athos com desconto do cupom (investigação e planejamento a partir das capturas Frida do PDV; escrita só no clone athos-teste).
- Phase 52 added (2026-11-22): Chatwoot CSAT com recompensa (cupom unico por cliente, % com teto), pagina propria de pesquisa, convite do Google sem recompensa, config por empresa em /configuracoes, suporte a dois Chatwoots (Box e Bom Custo).
- Phase 51 added (2026-11-21): Chatwoot — etiqueta da fase atual do orcamento na conversa, etiqueta cliente-frequente, ao resolver deixa so finalizado (+cliente-frequente) e atraso aleatorio humano antes da mensagem de encerramento. Box e Bom Custo.
- Phase 50 added (2026-11-17): Contas a receber — boleto atualizado com juros (0,99% a.m.) e multa (2%) calculados desde o vencimento original; novo vencimento so hoje ou amanha; taxas padrao configuraveis em tela.
- Phase 49 added (2026-11-15): Status ao cliente só no "pronto" (demais mudanças viram nota privada no Chatwoot) e API para mudar status sem enviar mensagem (mudança em massa sem risco de ban no WhatsApp).
- Phase 48 added (2026-11-14): Contas a receber — escolher a ordenação das listas (data, nome, pago). Executar via `/gsd-autonomous --only 48`.
- Phase 47 added (2026-11-13): Contas a receber — páginas separadas e mais funcionais (lista geral, visão por cliente com geração de boletos), melhor visualização dos boletos e download de notas fiscais em PDF e XML. Executar via `/gsd-autonomous --only 47`.
- Phase 46 added (2026-11-12): Mensagem de orçamento ao cliente com desconto e acréscimo corretos — corrige valor absurdo ao alterar preço unitário no Balcão (valordesconto do Athos é total da linha), desconto geral/acréscimo no total e na cobrança PIX, mensagem com desconto + Copia e Cola; testes no clone athos-teste. Executar via `/gsd-autonomous --only 46`.
- Phase 45 added (2026-11-10): Aviso de boletos a vencer (3d e 1d antes) e atrasados (2d, 7d, 14d depois) — alerta interno na tela + e-mail automatico ao cliente e CC (Fase 42), sem envio duplicado. Executar via `/gsd-autonomous`.
- Phase 44 added (2026-11-09): API de criação de orçamento no Athos para IA — endpoint para agente de IA criar orçamento real no Athos (orcamento/orcamento_item/orcamento_forma_pagamento) a partir da captura pktmon do Balcao.exe; testes só no clone athos-teste.
- Phase 41 added (2026-09-04): Contas a Pagar: Layout, Paineis Fiscais e Fix EFI — bug do EFI que nao atualiza pagamento sozinho + painel de monitoramento de pagamento + painel de boletos a receber + funcionalidades fiscais para clientes a prazo. Escopo ainda a discutir (`/gsd-discuss-phase 41`).
- Phase 42 added (2026-10-05): Impressao automatica de orcamento ao confirmar pagamento no caixa — imprimir o orcamento na impressora toda vez que um cliente pagar/confirmar um orcamento no caixa. Escopo ainda a discutir (`/gsd-discuss-phase 42`).

## Performance Metrics

| Phase | Plan | Duration | Notes |
|-------|------|----------|-------|
| Phase 35 P01 | 8min | 1 tasks | 2 files |
| Phase 35 P02 | 8min | 2 tasks | 2 files |
| Phase 36 P01 | 8min | 2 tasks | 4 files |
| Phase 36 P02 | 6min | 2 tasks | 5 files |
| Phase 36 P03 | 6min | 1 tasks | 2 files |
| Phase 999.1 P01 | 10min | 3 tasks | 7 files |
| Phase 999.1 P03 | 25min | 2 tasks | 6 files |
| Phase 999.1 P04 | 20min | 3 tasks | 4 files |
| Phase 999.1 P05 | ~20min | 2 tasks | 6 files |
| Phase 999.1 P06 | ~45min | 2 tasks | 12 files |
| Phase 37 P01 | 378 | 3 tasks | 5 files |
| Phase 38 P01 | 7min | 3 tasks | 3 files |
**Per-Plan Metrics:**

| Plan | Duration | Tasks | Files |
|------|----------|-------|-------|
| Phase quick-260913-hhi P01 | 11min | 4 tasks | 35 files |
| Phase 43 P01 | 35min | 3 tasks | 13 files |
| Phase 43 P02 | 40min | 3 tasks | 11 files |
| Phase 43 P03 | ~40min | 3 tasks | 13 files |
| Phase 43 P04 | ~40min | 3 tasks | 11 files |
| Phase 50 P01 | 15 min | 2 tasks | 12 files |
| Phase 50 P02 | 10min | 2 tasks | 7 files |
| Phase 50 P03 | 12 min | 2 tasks | 5 files |
| Phase 50 P04 | 14min | 2 tasks | 9 files |
| Phase 50 P05 | 12min | 2 tasks | 5 files |
| Phase 50 P06 | 14min | 2 tasks | 6 files |
| Phase 50 P07 | n/a | 3 tasks | 1 files |

## Session

**Last session:** 2026-11-29T16:44:31.675Z
**Stopped at:** Phase 58 UI-SPEC approved
**Resume file:** .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-UI-SPEC.md

## Decisions

- [Phase 40]: Fase verificada retroativamente em vez de replanejada — codigo (POST/PATCH/DELETE de produto_composto) ja existia commitado em 5d5270d (#46, 2026-07-01), descoberto pelo scout de codebase do /gsd-autonomous antes do discuss. Evitou reimplementacao duplicada/conflitante; 223/223 testes do modulo athos passando confirmam paridade com COMP-02..06.
- [Phase 36]: Módulo empresa.ts usa nullish coalescing com fallbacks concretos — zero risco de undefined chegando ao JSX
- [Phase 36]: CSS custom property --cor-primaria injetada no <head> via <style> inline — Server Component lê env var antes do HTML ser enviado ao cliente
- [Phase ?]: storage banco vs MinIO
- [Phase ?]: migration manual
- [Phase ?]: seed incremental
- [Phase ?]: renderHtml tornado publico para preview (D-08)
- [Phase ?]: shouldAllowRequest como funcao pura exportada (D-02 anti-SSRF, testavel sem Puppeteer)
- [Phase ?]: Handlebars.create() por render isolado (Pitfall 3)
- [Phase 999.1]: Os 3 presets PDF (D-06) compartilham exatamente o mesmo conjunto de variaveis Handlebars de empresa/orcamento — trocar de layout nao perde dados — Requisito explicito do plano 999.1-04 para permitir troca de preset em runtime sem reescrever orcamentos
- [Phase 999.1]: Teste do seed de presets PDF mocka PrismaClient em vez de usar Postgres real — Docker indisponivel neste ambiente de execucao; logica de isActive=true unico e determinada pelos dados estaticos do array PRESETS, nao por comportamento do banco — mock valida a mesma asercao
- [Phase ?]: Checkpoint sanitize-html aprovado pelo orquestrador apos verificacao independente (apostrophecms oficial, ~9.8M downloads/semana) — falso positivo de recencia confirmado
- [Phase ?]: renderPreviewPdf adicionado como novo metodo publico em QuotesPdfStorageService (Rule 2) — D-08 exigia preview via render hardened mas nenhum metodo combinava renderHtml+renderPdfBuffer sem persistir
- [Phase ?]: validateUpload REJEITA (nao limpa) HTML perigoso — regex de padroes perigosos + sanitize-html como sinal adicional de divergencia >30%
- [Phase ?]: [Phase 999.1]: adminBackendFetch injeta x-admin-api-key apenas server-side — segredo nunca chega ao browser (T-999.1-18)
- [Phase ?]: [Phase 999.1]: gate de senha opcional em /configuracoes/* (Rule 4) — cookie httpOnly HMAC; falha fechada sem CONFIG_PANEL_PASSWORD (preserva D-03)
- [Phase ?]: [Phase 999.1]: preview por templateId no backend (Rule 2) — galeria nao tinha como pre-visualizar template salvo sem o source
- [Phase 41]: 260913-hhi: promo/ fica fora dos workspaces npm da raiz (apps/*, packages/*) para nao alterar package-lock.json nem quebrar npm ci dos Dockerfiles existentes (D-01)
- [Phase 41]: 260913-hhi: git.allow_default_branch_commits:true adicionado em .planning/config.json — projeto usa branching_strategy:none com historico de commits diretos em main; guard #2924/#3819 bloquearia todo commit sem o override
- [Phase 43]: 43-01: titulo em atraso e rejeitado com ATRASO_REQUER_ENCARGOS ate 43-02 calcular encargos; falha da baixa nunca desfaz o pago
- [Phase 43]: 43-02: formula de juros (taxa diaria 3 casas, meio para cima) reproduz so 2 casos; multa por ATHOS_BAIXA_MULTA_PERCENTUAL; validacao real pendente
- [Phase 43]: 43-03: data/valor da EFI persistidos antes do Athos e reutilizados nas retentativas; flag ATHOS_BAIXA_AUTO=false deixa o boleto pendente; mensagem de erro persistida so de BaixaAthosError (300 chars)
- [Phase 43]: 43-04: estorno apaga somente pares (idcontareceber, idcontarecebida) da trilha de baixa; cartao preferencial por regex com fronteira numerica
- [Phase 50]: 50-01: configurations fine/interest e texto de novo atraso usam as taxas padrao configuradas (D-12), mesmo com taxas do calculo editadas
- [Phase 50]: 50-01: CobrancaBoletoTitulo.valor continua sendo o principal; total fica em CobrancaBoleto.valor
- [Phase 50]: 50-02: baixa do boleto atualizado usa encargos fixos do snapshot (sem conf_financeiro); so o principal e VALOR_INCOMPATIVEL; pagamento apos novo vencimento aceito ate teto pos-vencimento com rateio exato
- [Phase 50]: 50-03: com boleto atualizado ativo e original pendente, gerar() vira retentativa (so repete o cancelamento estrito, sem nova emissao); original pago -> 409 pagamento em dobro
- [Phase 50]: 50-03: falha ao gravar o boleto novo cancela o charge NOVO na EFI (compensacao); mutex por boleto por processo, 4600210 como barreira final
- [Phase 50]: 50-04: tela de taxas usa input texto com virgula decimal e useRef contra envio duplo; tetos aplicados em tela, proxy, DTO e servico
- [Phase 50]: 50-05: alerta D-15 apenas por log WARN (sem escrita, sem cancelar boleto atualizado); alertaPagamentoDuplicado = original pago OU (este pago E sucessor ativo)
- [Phase 50]: 50-06: campos de taxa como texto com inputMode decimal para aceitar virgula; o modal nao constroi datas, so formata strings do servidor
- [Phase 50]: 50-06: proxies de previa e atualizar usam backendFetch com requireAdminSession e repassam so data e taxas
- [Phase 50]: 50-07: homologacao D-17 aprovada; liberacao em producao decidida (liberar), deploy feito pelo usuario; A3/A5/A5b nao confirmadas formalmente (risco aceito)

## Deferred Verification

| Phase | State | Resume |
|-------|-------|--------|
| 45 | verification_deferred_human | /gsd-verify-work 45 |
| 44 | verification_deferred_human | /gsd-verify-work 44 |

## Planning Overrides

- Phase 52 (2026-11-22): decision-coverage gate returned could-not-parse (smart-discuss CONTEXT has no D-NN ids by design). Proceeded with override; decision coverage was verified manually by gsd-plan-checker (iterations 1-2, all CONTEXT decisions mapped to plan tasks). verify-phase should re-surface.
- Phase 56 (2026-11-28): decision-coverage gate returned could-not-parse (CONTEXT bullets have no D-NN ids). Proceeded with override under the user's standing 'approve recommended' instruction; gsd-plan-checker verified all CONTEXT decisions (incl. [Pos-pesquisa]) against plan tasks in iterations 1-2. verify-phase should re-surface.

- 2026-11-29 Phase 58 decision-coverage gate: 29/30 by text match; D-13 flagged uncovered but is listed in `requirements` of 58-08 and 58-10 (design source = bom-custo-design / approved UI-SPEC). Override recorded by orchestrator; plan-checker iteration 2 passed with 0 blockers (1 advisory warning: 58-07 has 10 files).
