# Roadmap — Sistema de Orçamento BomCusto

## Milestones

- ✅ **v1.0 MVP** — Segurança, Confiabilidade e UX — Fases 1-5 (shipped 2026-05-02)
- ✅ **v1.1 Aprovação Athos** — Fase 6 (shipped 2026-05-02)
- ✅ **v1.2 Chatwoot + UX Público** — Fases 7-8 (shipped)
- ✅ **v1.3 Migration/Update** — Fases 9-10 (shipped)
- ✅ **v1.4 Conciliação Athos + NFS-e** — Fases 11-14 (shipped)
- ✅ **v1.5 Encoding NFS-e + UI desconto** — Fases 15-16 (shipped)
- ✅ **v1.6 Cálculo de desconto** — Fase 17 (shipped)
- ✅ **v1.7 RPS e Tomador** — Fase 18 (shipped 2026-05-04)
- ✅ **v1.8 Busca de Cliente Athos** — Fases 19-21 (shipped 2026-05-05)
- ✅ **v2.0 Gestão Financeira, Caixa e Dashboards** — Fases 23-27 (shipped 2026-05-22)
- ✅ **v2.1 Cobrança e Fiscal do Cliente** — Fases 28-31 (shipped 2026-06-08)
- ✅ **v2.2 Gestão de Produtos do Athos (API)** — Fases 32-33 (shipped 2026-06-17) — Phase 34 descartada (decisão: API-only)
- ✅ **v2.3 White-Label Multi-Empresa** — Fases 35-36 + 999.1 (shipped 2026-06-23)
- ✅ **v2.4 Defaults Inteligentes no Cadastro de Produto** — Fases 37-38 (shipped 2026-06-28)
- ✅ **v2.5 API de Produtos Compostos (Kits)** — Fases 39-40 (shipped 2026-09-04, Fase 40 verificada retroativamente)

Detalhes completos de cada milestone arquivados em `.planning/milestones/v{X.Y}-ROADMAP.md`.

---

## v2.5 — API de Produtos Compostos (Kits) no Athos

**Goal:** Montar e gerenciar produtos compostos (kits) no Athos via API REST — um produto master composto de N produtos detail com quantidade — no mesmo padrão backend-only das APIs de produto (v2.2/v2.4). CRUD completo de composição com validação de integridade, gerenciamento automático do flag usaprodutocomposto e escrita controlada na tabela produto_composto (nova exceção à regra read-only do Athos).

**External prerequisite (gate before Phase 40 verification):**
> ⚠️ GRANT INSERT, UPDATE, DELETE ON TABLE produto_composto TO <usuario_api> + GRANT USAGE, SELECT ON SEQUENCE produto_composto_idprodutocomposto_seq — deve ser executado por DBA no banco Athos antes que qualquer endpoint de escrita possa ser verificado. Sem este GRANT toda operação de escrita falha em runtime com pg error 42501.

### Phases

- [x] **Phase 39: Scaffold, Leitura e Spikes de Introspecão** - Spikes de introspecção no DB de referência (192.168.3.198), extração de validarFkExiste para util reutilizável, e endpoint GET de listagem enriquecida de componentes — tudo que não depende do write GRANT (completed 2026-06-30)
- [x] **Phase 40: Write CRUD (POST + PATCH + DELETE + flag usaprodutocomposto)** - Quatro endpoints de escrita com validação dual de FK, gerenciamento transacional do flag, PK serial via RETURNING e mapeamento completo de erros Postgres; cobertura de testes Jest (completed 2026-09-04, verificação retroativa)
- [x] **Phase 41: Contas a Pagar: Layout, Painéis Fiscais e Fix EFI** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 42: E-mail de boleto com destinatários em cópia (CC)** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 43: Baixa automática de contas a receber no Athos** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 44: API de criação de orçamento no Athos para IA** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 45: Aviso de boletos a vencer e atrasados (alerta interno + e-mail automatico)** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 46: Mensagem de orçamento ao cliente com desconto e acréscimo corretos** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 47: Contas a receber: páginas separadas, boletos e notas fiscais PDF/XML** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 48: Contas a receber: escolher a ordenação (data, nome, pago)** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 49: Status ao cliente só no "pronto" e troca de status silenciosa** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 50: Contas a receber: boleto atualizado com juros e multa** (completed 2026-11-17)
- [x] **Phase 51: Chatwoot: etiquetas por fase, cliente frequente e delay humano no fechamento** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 52: Chatwoot CSAT com recompensa e convite do Google** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 53: Lançamento automático da venda no caixa do Athos com desconto do cupom** *(fechada pelo usuario em 2026-11-28)*
- [x] **Phase 54: Pagamento PIX efetivo, comprovante EFI e NFS-e no orcamento** *(fechada pelo usuario em 2026-11-28)*
- [ ] **Phase 55: Proposta comercial atacado e revenda para orgaos publicos**
- [ ] **Phase 56: Proposta dinamica sem Athos: itens avulsos, colar lista, margem em todos e acesso sem senha**
- [ ] **Phase 57: Assinatura digital ICP-Brasil do PDF da proposta com o certificado A1**
- [ ] **Phase 58: Padronizacao visual de todas as paginas do frontend**
- [ ] **Phase 59: Contas a Receber: notas fiscais vinculadas (NF-e Athos + NFS-e)**
- [ ] **Phase 60: Recuperar notas emitidas na Receita (NFS-e Nacional ADN e NF-e)**
- [ ] **Phase 61: Cotacao de precos com fornecedores e concorrentes**

### Phase Details

### Phase 39: Scaffold, Leitura e Spikes de Introspecão

**Goal:** Os fundamentos do módulo estão provados e o endpoint de leitura está funcionando antes de qualquer dependência do write GRANT — spikes de introspecção resolvem todas as incógnitas do DB (domínio quantidade, UNIQUE constraint, triggers), o util validarFkExiste está extraído, e o operador pode listar componentes de um kit enriquecidos com dados do produto detail.

**Depends on:** Nothing — requer apenas o SELECT GRANT já existente no Athos

**Requirements:** COMP-07, COMP-08, COMP-01

**Research flag:** NEEDS RESEARCH-PHASE — os 3 spikes (COMP-07) requerem acesso live ao DB de referência 192.168.3.198; não podem ser respondidos pelo codebase.

**Success Criteria** (what must be TRUE):

  1. GET /athos/produtos/:idprodutomaster/composicao retorna lista de componentes enriquecida com descricaoproduto e statusproduto do produto detail via JOIN (não N+1)
  2. GET retorna array vazio (sem erro) quando o master existe mas não tem componentes cadastrados em produto_composto
  3. GET retorna 404 quando idprodutomaster não existe no catálogo de produtos
  4. Os 3 spikes de introspecção no DB de referência (192.168.3.198) estão concluídos e documentados no plano de fase: (a) tipo-base e cláusula CHECK do domínio quantidade, (b) existência de constraint UNIQUE em (idprodutomaster, idprodutodetail), (c) inventário completo de triggers/rules em produto_composto
  5. validarFkExiste extraído para athos-fk.util.ts e AthosProdutoService importa do util sem mudança de comportamento — testes existentes do serviço de produto continuam passando sem alteração

**Plans:** 3/3 plans complete

Plans:

- [x] 39-01-PLAN.md — COMP-07: 3 spikes de introspecção no DB de referência (192.168.3.198), entrega manual (usuário cola resultados) (Wave 1)
- [x] 39-02-PLAN.md — COMP-08: extrair validarFkExiste para athos-fk.util.ts + teste do util; re-wirear AthosProdutoService sem mudança de comportamento (Wave 1)
- [x] 39-03-PLAN.md — COMP-01: GET /athos/produtos/:idprodutomaster/composicao (lista enriquecida via LEFT JOIN) + service/controller/DTOs scaffold + registro no AthosModule (Wave 2)

---

### Phase 40: Write CRUD (POST + PATCH + DELETE + flag usaprodutocomposto)

**Goal:** Operador pode criar, editar quantidade e remover componentes de um kit com garantias de integridade — validação dual de FK, auto-gerenciamento transacional do flag usaprodutocomposto no primeiro add e último remove, PK gerada pelo banco via RETURNING, e todos os erros do Postgres mapeados para respostas HTTP acionáveis.

**Depends on:** Phase 39

**External gate (before verification):**
> ⚠️ GRANT INSERT, UPDATE, DELETE ON TABLE produto_composto + GRANT USAGE, SELECT ON SEQUENCE produto_composto_idprodutocomposto_seq devem estar confirmados no banco Athos antes de iniciar a verificação desta fase. Todo endpoint de escrita retorna 500 sem este GRANT.
>
> **Status (2026-09-04):** GRANT ainda não confirmado pelo DBA. O caminho de erro (42501 → HTTP 500 acionável) está implementado e testado; o caminho feliz de escrita real contra o Athos de produção segue pendente de live-verification até o GRANT ser aplicado.

**Requirements:** COMP-02, COMP-03, COMP-04, COMP-05, COMP-06

**Success Criteria** (what must be TRUE):

  1. Operador pode adicionar um componente via POST e a resposta retorna idprodutocomposto gerado pelo banco (serial via RETURNING — nunca MAX+1); rejeita auto-referência (master == detail), par duplicado e detail com statusproduto = false com os HTTP codes corretos (422/409)
  2. Ao adicionar o primeiro componente de um kit, usaprodutocomposto do produto master é automaticamente definido como true dentro da mesma transação BEGIN/COMMIT do INSERT em produto_composto
  3. Operador pode atualizar a quantidade de um componente via PATCH; recebe 404 quando o par (idprodutomaster, idprodutodetail) não existe; quantidade inválida (viola domínio) retorna 422
  4. Operador pode remover um componente via DELETE físico; ao remover o último componente, usaprodutocomposto do master é automaticamente definido como false dentro da mesma transação — DELETE físico é correto aqui (produto_composto é tabela de composição, distinta da regra de soft-delete de produto)
  5. Erros Postgres mapeados corretamente para HTTP: 42501 → 500 com mensagem acionável apontando o GRANT ausente; 23505 → 409 (par duplicado); 23514 → 422 (violação de domínio); 23503 → 422 (FK); master/detail inexistente → 422; testes Jest unitários cobrem todos esses cenários incluindo validarFkExiste chamado para ambos master e detail

**Plans:** 1/1 plans complete (retroativo)

Plans:

- [x] 40-01-SUMMARY.md — COMP-02..06: código já implementado e commitado em `5d5270d` (#46, 2026-07-01) antes deste diretório de fase existir; verificado retroativamente em 2026-09-04 via `/gsd-autonomous` (leitura de código + suite de testes, 223/223 passando) — ver `40-VERIFICATION.md`

**Status (2026-09-04):** Complete (retroactive) ✓ — descoberto e verificado durante `/gsd-autonomous`, sem reimplementação. GRANT de escrita no Athos de produção ainda pendente de confirmação do DBA (não bloqueia a fase; bloqueia apenas o caminho feliz em produção real).

---

### Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 39. Scaffold, Leitura e Spikes | 3/3 | Complete   | 2026-06-30 |
| 40. Write CRUD | 1/1 | Complete (retroactive) | 2026-09-04 |

---

## Backlog

### Phase 999.1: Gerenciamento de layout do PDF de orçamento pela interface (COMPLETE — 2026-06-23, shipped com v2.3)

**Goal:** Permitir trocar o layout/template do PDF de orçamento a qualquer momento pelo próprio sistema (usuário final), sem alterar código/git nem reiniciar o servidor.
**Plans:** 6/6 plans complete

Plans:

- [x] 999.1-01-PLAN.md — Storage: modelo Prisma PdfTemplate + migration + seed dos 3 presets + scaffolds de teste (Wave 1)
- [x] 999.1-02-PLAN.md — AdminAuthGuard (x-admin-api-key) + @AdminOnly + env ADMIN_API_KEY (Wave 1)
- [x] 999.1-03-PLAN.md — Render seguro: renderHtml usa template ativo+fallback + hardening Handlebars/Puppeteer anti-SSRF (Wave 2)
- [x] 999.1-04-PLAN.md — 3 presets com fontes/ícones inline + dehardcode do contato (Wave 2)
- [x] 999.1-05-PLAN.md — Módulo backend: upload/validar/ativar/excluir/preview + checkpoint sanitize-html (Wave 3)
- [x] 999.1-06-PLAN.md — Frontend: tela de gerenciamento (galeria/upload/preview) + rotas proxy admin (Wave 4)

**✓ Verificação:** `999.1-VERIFICATION.md` — PASSED (8/8 must-haves; UAT manual aprovado + validação Nyquist + suítes verdes).
**✓ Segurança:** `999.1-SECURITY.md` — `threats_open: 0` (T-AUTH mitigado com rate-limit; T-SANDBOX `--no-sandbox` aceito como risco para deploy interno; dívida do code review registrada).
**⚠ Ação obrigatória pré-deploy (CR-01):** o gate de senha do painel é *fail-open* — definir `ADMIN_API_KEY`, `CONFIG_PANEL_PASSWORD` e `CONFIG_PANEL_SESSION_SECRET` (e adicioná-los ao `deploy/stack.env.example`) antes de subir, senão o painel admin sobe sem proteção. Ver `999.1-REVIEW.md`.

### Phase 41: Contas a Pagar: Layout, Painéis Fiscais e Fix EFI

**Status:** concluida - fechada pelo usuario em 2026-11-28

**Goal:** Redesenhar o dashboard de Contas a Receber (`/contas-receber`) com layout mais organizado (ordenação por nome/vencido/pago), painel consolidado de boletos a receber no topo, reconciliação automática de pagamento EFI via job agendado (hoje só webhook + botão manual), e indicadores fiscais de organização (aging de inadimplência, NFS-e emitida vs pendente, próximos vencimentos).

**Nota:** título da fase mantém "Contas a Pagar" por conveniência de numeração, mas o escopo real é **Contas a Receber** — termo esclarecido em discuss-phase (ver `41-CONTEXT.md`).

**Depends on:** Módulo `cobranca` (Fases 27-31) já existente
**Plans:** 4/4 plans complete

Plans:

- [x] 41-01-PLAN.md — Wave 1 · Tracer: painel consolidado de boletos ponta a ponta + indicador NFS-e por boleto (D-06, D-08)
- [x] 41-02-PLAN.md — Wave 1 · Reconciliação automática EFI: `@nestjs/schedule` + `CobrancaReconciliationJob` (D-03, D-04, D-05)
- [x] 41-03-PLAN.md — Wave 2 · Indicadores fiscais: recebido no mês, taxa de inadimplência, aging 30/60/90+ e a vencer 7/15/30 (D-02, D-07, D-09)
- [x] 41-04-PLAN.md — Wave 3 · Ordenação multi-critério da lista de clientes + destaque de inadimplência antiga (D-01, D-10)

### Phase 42: E-mail de boleto com destinatários em cópia (CC)

**Status:** concluida - fechada pelo usuario em 2026-11-28

**Goal:** No envio de boleto por e-mail, o operador pode adicionar um ou mais e-mails extras como destinatários em cópia (CC), além do e-mail do cliente. (Escopo detalhado a definir no discuss-phase.)
**Requirements**: CC-01, CC-02, CC-03, CC-04, CC-05 (IDs locais da fase — definidos em 42-01-PLAN.md)
**Depends on:** Phase 41
**Plans:** 2 plans

Plans:
- [x] 42-01-PLAN.md — Wave 1 · Tracer: CC ponta a ponta (chips no modal -> proxy -> DTO -> normalização -> sendMail cc) + CC no histórico CobrancaEmailEnvio (D-01..D-05, D-07)
- [x] 42-02-PLAN.md — Wave 2 · Lista fixa de CC por cliente: tabela CobrancaEmailCcPadrao + GET/PUT + pré-preenchimento + checkbox "Salvar como padrão deste cliente" (D-01, D-02, D-06, D-07)

### Phase 43: Baixa automática de contas a receber no Athos

**Goal:** Quando o pagamento de um boleto EFI é confirmado (webhook ou job de reconciliação da Fase 41), o Sistema dá baixa no título no Athos, reproduzindo o que a tela "Baixar Contas" faz: `conta_recebida`, `livro_registro_io`, `conta_receber.statusconta='REC'`, `boleto.statusBoleto='REC'`, `cliente.aviso1-3=false` e `log`, tudo em uma única transação, idempotente. SQL de referência capturado em `43-REFERENCIA-SQL-ATHOS.md`.
**Requirements**: BX-01, BX-02, BX-03, BX-04, BX-05, BX-06, BX-07, BX-08, BX-09, BX-10, BX-11 (IDs locais da fase — definidos em 43-01-PLAN.md)
**Depends on:** Phase 42
**Plans:** 4/4 plans executed

Plans:
- [x] 43-01-PLAN.md — Wave 1 · Tracer: baixa ponta a ponta (webhook paid -> gancho -> serviço transacional -> SQL de "Baixar Contas") + núcleo (idempotência, validações, multi-título, retroativa com log, simulação somente leitura, constantes por env) + gancho da reconciliação e flag ATHOS_BAIXA_AUTO; tudo com pg falso (D-01, D-03, D-04, D-05, D-07, D-08, D-09)
- [x] 43-02-PLAN.md — Wave 2 · Encargos e valor pago: checkpoint humano de introspecção somente leitura do Athos + fórmula de juros/multa/atraso validada contra casos reais (TDD) + decisão do valor efetivamente pago (D-02)
- [x] 43-03-PLAN.md — Wave 3 · Registro durável e retentativa: migration (athosBaixa* + CobrancaBaixaAthosLog), baixa manual protegida com simulação, job de retentativa, guardas de cancelamento (D-01, D-08)
- [x] 43-04-PLAN.md — Wave 4 · Estorno ("Voltar Contas Recebidas") transacional + endpoint protegido + controles no painel de boletos + roteiro de verificação guiada pelo usuário (D-06, D-07)

### Phase 44: API de criação de orçamento no Athos para IA

**Goal:** Uma IA (agente externo) consegue montar e gravar um orçamento real no Athos via API REST protegida por `x-internal-api-key`: (1) buscar produtos com preço (`precovendaproduto`) e custo, (2) [removido por D-04: pagamento é sempre PIX via env; sem listagem de formas de pagamento], (3) criar o orçamento (com desconto por item e global) gravando `orcamento` + `orcamento_item` + `orcamento_forma_pagamento` em UMA transação com `RETURNING idorcamento`, reproduzindo o SQL capturado do `Balcao.exe` (ver `44-REFERENCIA-SQL-ATHOS.md`), e (4) consultar o orçamento criado (número para o cliente/PDV). SQL compatível com PostgreSQL 9.0.5. Escrita é nova exceção à regra read-only do Athos. Testes de integração somente no clone `athos-teste` (127.0.0.1:5440) — nunca contra o Athos original (192.168.33.198 / 100.102.146.44).
**Requirements**: ORC-01, ORC-02, ORC-03, ORC-04, ORC-05, ORC-06, ORC-07, ORC-08, ORC-09, ORC-10 (IDs locais da fase — definidos em 44-01-PLAN.md; ORC-02 redefinido por D-04: pagamento sempre PIX via env, listagem de formas de pagamento adiada)
**Depends on:** Phase 43
**Plans:** 4 plans

Plans:
- [ ] 44-01-PLAN.md — Wave 1 · Tracer: POST /api/athos/orcamentos ponta a ponta no clone (transação única em orcamento + orcamento_item + orcamento_forma_pagamento PIX, flag ATHOS_ORCAMENTO_ESCRITA, trava de host, IT HTTP gated) + motor de cálculo monetário em inteiros com casos-ouro (D-01, D-02, D-03, D-04)
- [ ] 44-02-PLAN.md — Wave 2 · Simulação READ ONLY, cliente opcional, descontos (por item, preço abaixo do cadastro, global) com limites de conf_vendas, suíte unitária com pg falso e compatibilidade 9.0.5, envs ATHOS_ORCAMENTO_* no deploy (D-01, D-02, D-03, D-04)
- [ ] 44-03-PLAN.md — Wave 2 · Idempotency-Key reserva-primeiro + auditoria AthosOrcamentoIa (model + migration aditiva), teste HTTP do controller e replay sem duplicata no clone (D-03)
- [ ] 44-04-PLAN.md — Wave 3 · GET produtos e GET :id, ciclo completo provado no clone, roteiro de verificação manual em produção + checkpoint humano (D-01, D-03, D-04)

### Phase 45: Aviso de boletos a vencer e atrasados (alerta interno + e-mail automatico)

**Goal:** O sistema avisa sobre boletos (modulo cobranca / Contas a Receber) proximos do vencimento e atrasados: (a) alerta interno na tela (dashboard / Contas a Receber) e (b) e-mail automatico ao cliente e aos destinatarios em copia (CC) da Fase 42, reutilizando o email-envio.service. Lembrete antes do vencimento: 3 dias antes e 1 dia antes. Atraso: 2 dias, 7 dias e 14 dias depois do vencimento (maximo 3 avisos de atraso). Cada aviso e registrado para nao ser enviado em duplicidade; boletos pagos/cancelados nao geram aviso.
**Requirements**: AVISO-01, AVISO-02, AVISO-03, AVISO-04, AVISO-05, AVISO-06, AVISO-07, AVISO-08 (IDs locais da fase — definidos em 45-01-PLAN.md)
**Depends on:** Phase 44
**Plans:** 5 plans

Plans:
- [ ] 45-01-PLAN.md — Wave 1 · Tracer: aviso D-1 ponta a ponta (job com kill switch -> serviço -> util de janelas -> EmailEnvioService -> SMTP + CobrancaAvisoVencimento/CobrancaEmailEnvio) + tabela/migration idempotente + e-mail de aviso robusto (link + PDF best-effort, CC, sem emoji) (D-01..D-07; AVISO-01, 02, 03, 04, 07)
- [ ] 45-02-PLAN.md — Wave 2 · Janelas/fuso/catch-up provados, cache por cliente, teto de 100 envios com pausa, idempotência sob falha (retomada atômica, máx. 3 tentativas), sem e-mail terminal, Athos fora sem reserva, prévia detalhada (D-02..D-07; AVISO-01, 02, 04, 07)
- [ ] 45-03-PLAN.md — Wave 2 · Operação: testes do job (kill switch exato, dry-run, running, cron 08:00/14:00 SP), prévia protegida GET /api/cobranca/aviso-vencimento/previa (AdminOnly, sempre dry-run) e COBRANCA_AVISO_* com padrão false nos 2 compose e exemplos de env (D-07; AVISO-04, 08)
- [ ] 45-04-PLAN.md — Wave 2 · Alerta interno: dashboard com situacaoVencimento/ultimoAviso e "hoje" em São Paulo + pills "Vence em Nd"/"Vence hoje"/"Atrasado há Nd", contadores e último aviso ("Sem e-mail cadastrado") no painel de /contas-receber (D-01, D-04, D-06, D-08; AVISO-05, 06, 07)
- [ ] 45-05-PLAN.md — Wave 3 · Roteiro de ativação (prévia -> dry-run -> envio real -> desligar) + gates da fase + verificação humana com o envio desligado; nada é ativado pelo executor (D-07, D-08; AVISO-04, 06, 08)

### Phase 46: Mensagem de orçamento ao cliente com desconto e acréscimo corretos

**Goal:** A mensagem de orçamento enviada ao cliente (WhatsApp via Chatwoot, mantido) e a cobrança PIX mostram valores corretos quando houve alteração de preço unitário no Balcão, desconto por item ou desconto geral. Hoje `resolveItemPricing` (athos.service.ts) soma `valordesconto` (TOTAL da LINHA no Athos) ao preço unitário, gerando valores absurdos (ex.: orçamentos 25822 e 25877). Escopo: (1) corrigir preço original = valoritem + valordesconto/quantidade; (2) verificar/corrigir se o total do Quote e a cobrança PIX descontam `descontors` (cabeçalho Athos `valor` é BRUTO) e acréscimo; (3) mensagem com subtotal/desconto/total e preço original riscado quando houver desconto, mais Pix Copia e Cola; (4) investigar erro ao SUBIR o preço unitário (orçamento a informar pelo usuário); (5) testes com casos reais (25822, 25877, 25952, 25900) e verificação no clone athos-teste (127.0.0.1:5440), NUNCA no Athos original. Fora do escopo: envio direto pela Evolution / função sendPix.
**Requirements**: MSG-01, MSG-02, MSG-03, MSG-04, MSG-05, MSG-06, MSG-07 (IDs locais da fase — definidos em 46-01-PLAN.md)
**Depends on:** Phase 45
**Plans:** 3 plans

Plans:
- [ ] 46-01-PLAN.md — Wave 1 · Tracer 25877 (pg falso -> payload da página -> Quote) + preço original = valoritem + valordesconto/qtd e desconto = valordesconto + orcamentodesconto (casos 25822, 25877, 25952, 25900, regressão qtd=1, aumento 1,00 -> 1,50, desconto > linha) + mapped.totais + total líquido do Quote (valor - descontors + valoracrescimo) com acréscimo (D-01..D-05, D-09; MSG-01, 02, 03, 06)
- [ ] 46-02-PLAN.md — Wave 2 · Tracer enviarParaCliente do 25877 + mensagem com item riscado, Subtotal/Desconto/Acréscimo/Total (sem desconto fica igual a hoje) + PIX no total líquido + Pix Copia e Cola em mensagem separada só com o código (falha só gera aviso) (D-02, D-06..D-09; MSG-02, 04, 05, 06)
- [ ] 46-03-PLAN.md — Wave 3 · Verificação no clone athos-teste: script de refresh somente leitura do original (pg_dump 14) + IT gated por ATHOS_IT_CLONE=1 do caminho real Athos -> Quote -> mensagem/PIX com pedidos da Fase 44 e INSERTs no padrão do Balcão (qtd > 1, aumento 1,00 -> 1,50, acréscimo) e varreduras; esperado x obtido no SUMMARY (D-02, D-03, D-05, D-10, D-11; MSG-07)

### Phase 47: Contas a receber: páginas separadas, boletos e notas fiscais PDF/XML

**Goal:** Tornar a área de contas a receber mais funcional: separar em páginas/abas (lista geral e visão por cliente, com geração de boletos e consulta das contas), melhorar a visualização dos boletos (status, vencimento, linha digitável, PDF) e permitir baixar as notas fiscais em PDF e XML.
**Requirements**: REC-01, REC-02, REC-03, REC-04, REC-05, REC-06, REC-07 (IDs locais da fase — definidos em 47-01-PLAN.md)
**Depends on:** Phase 46
**Plans:** 6 plans

Plans:
- [ ] 47-01-PLAN.md — Wave 1 · Backend: tracer do XML da NFS-e (proxy -> CobrancaNotasController -> xmlNacional -> linkNfse -> 404 "XML indisponível") + zip-store.util (ZIP STORE próprio, sem dependência) + POST notas/zip PDF+XML com LEIA-ME e limite de 50 (D-11, D-12; REC-04, 06, 07)
- [ ] 47-02-PLAN.md — Wave 1 · Frontend: rota /contas-receber/boletos com o painel movido, resumo enxuto com cartão ResumoBoletos, subnavegação no admin-shell, hook useFiltrosUrl + status/busca do resumo na URL (D-01, D-03, D-04; REC-01, 07)
- [ ] 47-03-PLAN.md — Wave 2 · Backend somente leitura: GET cobranca/notas (NFS-e + NF-e dos boletos via SELECT novo no Athos) e GET boleto/:id/detalhe (linha digitável e PIX da EFI) + proxies (D-01, D-06, D-09, D-10; REC-01, 03, 05, 07)
- [ ] 47-04-PLAN.md — Wave 2 · Frontend: tela do cliente em abas na URL (?aba=) — Contas em Aberto, Gerar Boleto, Boletos, Notas Fiscais em arquivos próprios, page.tsx <= 350 linhas, PasswordGate (D-02, D-03, D-04; REC-01, 02, 07)
- [ ] 47-05-PLAN.md — Wave 3 · Frontend: boletos em tabela compacta com linha expansível (linha digitável/PIX copiáveis, títulos, último aviso, histórico de baixa), ações reunidas e filtros na URL; botão Detalhes na aba do cliente (D-05..D-08; REC-01, 03, 07)
- [ ] 47-06-PLAN.md — Wave 3 · Frontend: /contas-receber/notas e aba Notas do cliente com PDF (DANFSe/DANFE), XML, "PDF e XML" e ZIP em lote, filtros na URL (D-01, D-04, D-09..D-12; REC-01, 04, 05, 06, 07)

### Phase 48: Contas a receber: escolher a ordenação (data, nome, pago)

**Goal:** Permitir escolher a ordem das listas de contas a receber (boletos consolidados, lista de clientes e boletos/notas da tela do cliente) por data, nome e pago/situação de pagamento, com direção crescente/decrescente, guardada na URL.
**Requirements**: ORD-01, ORD-02, ORD-03, ORD-04, ORD-05, ORD-06 (IDs locais da fase — definidos em 48-01-PLAN.md)
**Depends on:** Phase 47
**Plans:** 5 plans

Plans:
- [ ] 48-01-PLAN.md — Wave 1 · Frontend tracer: _shared/ordenacao.ts (funções puras + configs), seletor "Ordenar Por" + ThOrdenavel, checar-ordenacao.mjs e /contas-receber/boletos ordenável por data/nome/pago com ?ordem=&dir= (D-02..D-08; ORD-01, 02, 03, 06)
- [ ] 48-02-PLAN.md — Wave 1 · Backend somente leitura: dataPagamento no boleto/dashboard, expireAt + dataPagamento no titulos-em-uso, total_pago por cliente no contas-receber/dashboard, com Jest (D-02, D-04, D-08; ORD-03, 05, 06)
- [ ] 48-03-PLAN.md — Wave 2 · Clientes: ordem na URL (padrão total atrasado desc como hoje), seletor, cabeçalhos e coluna/critério Pago (D-01, D-03..D-07; ORD-01, 02, 05, 06)
- [ ] 48-04-PLAN.md — Wave 2 · Notas: /contas-receber/notas por emissão/nome e aba Notas do cliente por emissão, ordenando antes da paginação (D-02..D-08; ORD-01, 02, 04, 06)
- [ ] 48-05-PLAN.md — Wave 2 · Aba Boletos do cliente por vencimento/pago na URL e troca de aba limpando a ordem (D-02..D-07; ORD-01, 02, 03, 06)

### Phase 49: Status ao cliente só no "pronto" e troca de status silenciosa

**Goal:** Reduzir as mensagens de mudança de status enviadas ao cliente no WhatsApp (via Chatwoot): só "pronto para retirada" vai ao cliente, os demais status viram nota privada com o mesmo texto, e o operador pode mudar status sem avisar o cliente, inclusive em lote, para evitar risco de ban.
**Requirements**: STA-01, STA-02, STA-03, STA-04, STA-05 (IDs locais da fase — definidos em 49-01-PLAN.md)
**Depends on:** Phase 48
**Plans:** 2 plans

Plans:
- [ ] 49-01-PLAN.md — Wave 1 · changeStatus com opção notificarCliente (DTO + controller do PATCH :id/status) e regra padrão: só PRONTO_PARA_ENTREGA público, EM_PRODUCAO/ENTREGUE/CANCELADO como nota privada; chamadas internas e outras mensagens iguais (D-01, D-02, D-04; STA-01, 02, 05)
- [ ] 49-02-PLAN.md — Wave 2 · PATCH /quotes/status/lote sempre silencioso, sequencial, com resultado por orçamento, até 50 ids validados e status inválido barrado antes de mudar qualquer um; rota sem colisão com :id/status (D-03; STA-03, 04, 05)

### Phase 50: Contas a receber: boleto atualizado com juros e multa

**Goal:** Na parte de Contas a Receber, o operador gera um boleto atualizado (com juros e multa) de um titulo vencido para enviar ao cliente. O novo vencimento so pode ser hoje ou amanha (ex.: hoje 17/11 -> maximo 18/11; data maior e bloqueada). Juros e multa sao calculados a partir do vencimento original registrado no sistema (ex.: venc. 10/11) ate o novo vencimento. Padrao: juros 0,99% ao mes e multa 2%, editaveis no momento da geracao, com uma tela de configuracao para alterar o padrao futuramente.
**Requirements**: BA-01, BA-02, BA-03, BA-04, BA-05, BA-06, BA-07, BA-08, BA-09, BA-10, BA-11 (IDs locais da fase — definidos em 50-VALIDATION.md)
**Depends on:** Phase 49
**Plans:** 7/7 plans complete

Plans:
- [x] 50-01-PLAN.md — Wave 1 · Tracer [BLOCKING schema]: POST /cobranca/boleto/:id/atualizar ponta a ponta (schema + migration aditiva, util de datas/cálculo/mensagem, config padrão, EFI one-step com linhas de juros e multa + configurations, vínculo e snapshot, cancelamento estrito do original) + regras puras completas (D-01..D-05, D-08, D-11..D-14, D-16; BA-01, 02, 05, 09)
- [x] 50-02-PLAN.md — Wave 1 · Baixa Athos do título original com juros/multa do snapshot sem ler conf_financeiro, pagamento atrasado até o teto pós-vencimento, regressão do boleto comum (D-09, D-12; BA-06, 09)
- [x] 50-03-PLAN.md — Wave 2 · Prévia sem EFI e sem gravação (taxas editáveis, datas do servidor) + geração segura de repetir: recusas, sucessor ativo/retentativa, mutex, compensação, 4600210 (D-01, D-06, D-14, D-16; BA-01, 03, 05, 08)
- [x] 50-04-PLAN.md — Wave 2 · /configuracoes/cobranca (PasswordGate/AdminShell) com GET/PUT AdminOnly das taxas padrão, tetos em todas as camadas, menu Configurações em grupo e redirecionamento (D-07, D-16, D-18; BA-04)
- [x] 50-05-PLAN.md — Wave 2 · E-mail existente com CC leva a mensagem do boleto atualizado + alerta de pagamento do original cancelado (log e consulta) + titulos-em-uso com total, vínculo, juros/multa e ordem (D-10, D-12, D-15; BA-07, 10)
- [x] 50-06-PLAN.md — Wave 3 · Aba Boletos: botão Atualizar -> modal com prévia -> geração -> modal de e-mail existente; lista com total, marca de substituição, juros/multa por título e alerta de pagamento em dobro (D-01, D-06, D-10, D-15, D-16; BA-01, 03, 07, 08, 10)
- [x] 50-07-PLAN.md — Wave 4 · Gates + migration validada em Postgres descartável + roteiro + homologação humana D-17 (boleto real de valor baixo; baixa só no clone athos-teste) + decisão de liberação em produção (D-17; BA-11)

### Phase 51: Chatwoot: etiquetas por fase, cliente frequente e delay humano no fechamento

**Goal:** A conversa do Chatwoot vinculada a um orcamento mostra a etiqueta da fase atual do orcamento (substitui a anterior a cada troca de status) e a etiqueta cliente-frequente quando o cliente tem 3+ pedidos pagos/entregues nos ultimos 6 meses. Ao resolver a conversa liberada, ficam apenas finalizado (+ cliente-frequente); bloqueio por pendencia mantem a etiqueta da fase. A mensagem de encerramento sai com atraso aleatorio com cara de humano. Vale para Box e Bom Custo (mesmo backend).
**Requirements**: CW-01, CW-02, CW-03, CW-04, CW-05, CW-06, CW-07, CW-08, CW-09, CW-10, CW-11, CW-12 (IDs locais da fase — definidos em 51-VALIDATION.md)
**Depends on:** Phase 50
**Pré-condição de deploy:** PR #75 (branch `fix/compose-chatwoot-automation-env`, commit `3709ae5`: variáveis `CHATWOOT_AUTOMATION_*` e `CHATWOOT_AI_*`) precisa estar implantado antes desta fase; em produção `CHATWOOT_AUTOMATION_STATUS_FECHAMENTO=PRONTO_PARA_ENTREGA,ENTREGUE,ENVIADO,CANCELADO` (D-08, D-23). O gate do plano 51-05 garante ausência de conflito com o PR #75; a implantação do PR #75 é checkpoint de deploy manual (roteiro, passo 0).
**Dívida registrada (fora da fase, D-21):** `approveByConversation` sem `orderBy`; re-post sem `status` volta a PENDENTE; `mergeDuplicates` não ressincroniza etiquetas.
**Plans:** 0/5 plans complete

Plans:
- [ ] 51-01-PLAN.md — Wave 1 · Tracer: changeStatus -> GET labels -> mescla -> POST labels ponta a ponta (mapa de 8 status, só a etiqueta da fase atual, manuais preservadas, falha do Chatwoot nunca bloqueia, kill-switch e log sem segredo, gancho sem chamar o Athos) (D-01..D-05, D-15, D-18; CW-01, 02, 03, 04, 12)
- [ ] 51-02-PLAN.md — Wave 2 · Tracer: cliente-frequente (3+ pedidos APROVADO/EM_PRODUCAO/PRONTO/ENTREGUE em 6 meses, por customerId) + fila por conversa com teto 3 + gancho depois do commit em enviarParaCliente e create (D-02, D-03, D-09, D-11, D-16, D-17; CW-02, 03, 05, 12)
- [ ] 51-03-PLAN.md — Wave 2 · Tracer: gancho depois da transação nos webhooks EFI PIX e cartão, só com mudança de status, à prova de falha e de mock antigo (D-03; CW-03, 12)
- [ ] 51-04-PLAN.md — Wave 3 · Tracer: webhook de fechamento com etiquetas enfileiradas sem await (finalizado + cliente-frequente, inclusive no ramo "já enviada hoje"), mensagem agendada com atraso humano triangular e dedupe, re-check que fecha em reabertura, resposta nova, formato indeterminado ou falha (D-06..D-08, D-10, D-12, D-13, D-19, D-20, D-22; CW-06, 07, 08, 09, 10)
- [ ] 51-05-PLAN.md — Wave 4 · 5 envs novas nos dois composes e no stack.env.example (só adições, sem conflito com o PR #75; PR #75 como pré-condição com gate) + teste de consistência código x deploy + runbook, roteiro de homologação (com sonda de A3) e gate final (D-08, D-11, D-12, D-14, D-17, D-23, D-24; CW-11, 12)

### Phase 52: Chatwoot CSAT com recompensa e convite do Google

**Goal:** Ao fechar o atendimento (Box e Bom Custo, dois Chatwoots distintos), o cliente recebe uma mensagem unica com link de pesquisa de satisfacao propria (token assinado por conversa, nota obrigatoria, comentario opcional) e, ao responder, recebe cupom unico por cliente (desconto em % com teto, compra minima, validade curta, qualquer nota); depois, mensagem separada convidando para avaliar no Google, sem recompensa. Tudo editavel por empresa em nova aba de /configuracoes (percentual, teto, compra minima, validade, textos, liga/desliga), com opt-out "Responda SAIR" e teto de custo mensal (R$300). Decisoes e pareceres em memory/project_fase52_csat_recompensa.md.
**Requirements**: TBD
**Depends on:** Phase 51
**Plans:** 12/12 executados + 1 plano de gap closure (52-13)

Plans:
**Wave 1**
- [x] 52-01-PLAN.md — tracer: schema e migracao (provada em Postgres descartavel), fechamento com link, rota publica, resposta e PUT no CSAT nativo

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 52-02-PLAN.md — pagina publica /pesquisa/[token] (formulario de nota, agradecimento com cupom, bloco Google)
- [x] 52-03-PLAN.md — regras puras, config singleton com padroes por empresa e emissao de cupom (intervalo e teto mensal)
- [x] 52-04-PLAN.md — cliente Chatwoot (mensagens, atributos, etiqueta de conta), re-check por GET messages e fechamento que preserva avaliou e csat-baixo

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 52-05-PLAN.md — efeitos no Chatwoot (nota privada, atributos, etiquetas), WhatsApp do cupom e convite do Google, re-tentativa
- [x] 52-07-PLAN.md — servicos de config (gravar), cupons (resgate atomico, teto rigido) e resultados do painel

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 52-12-PLAN.md — controller admin (config, resultados, cupons, resgate, etiquetas) e revogacao de pesquisa

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 52-06-PLAN.md — webhook de SAIR com HMAC, job de re-tentativa e job de retencao de 12 meses
- [x] 52-08-PLAN.md — menu, SRI do CDN, lib compartilhada, proxy e formulario de configuracao

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 52-09-PLAN.md — pagina /configuracoes/pesquisa com abas, painel de resultados e acao Revogar pesquisa
- [x] 52-10-PLAN.md — tela /cupons (busca, resgate em dois passos, lista paginada)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 52-11-PLAN.md — envs de deploy e roteiro de homologacao/ativacao (inclui backstops de UI e revogacao)

**Gap closure (pós-verificação)*
- [x] 52-13-PLAN.md — corrige CR-01 (verdade 15): placeholders aceitos em caixa alta (`{LINK}`, `{CODIGO}`, `{LINK_GOOGLE}`) renderizam o valor real na mensagem enviada, com paridade comprovada contra a prévia

### Phase 53: Lançamento automático da venda no caixa do Athos com desconto do cupom

**Goal:** Investigar e planejar o lançamento automático da venda no caixa do Athos (PDV) a partir do orçamento, aplicando o desconto do cupom da pesquisa. Base: capturas Frida do PDV (venda à vista, venda com 5% de desconto rateado nos itens, cancelamento). Restrições: Athos é produção (PostgreSQL 9.0.5) e nunca recebe escrita de teste; escrita só no clone athos-teste (127.0.0.1:5440); transação única com RETURNING idvenda; estoque relativo; NFC-e emitida por serviço externo (sfNFCe=1). Lacunas a resolver na discussão: PIX/dinheiro/troco/pagamento misto, cancelamento da NFC-e, senha_pdv/triggers, arredondamento do rateio, IDs estranhos de orçamento (#793/#78) e a alternativa mais segura de aplicar o desconto no orçamento para o atendente finalizar no PDV.
**Requirements**: TBD
**Depends on:** Phase 52
**Plans:** 3 plans

Plans:
- [x] 53-01-PLAN.md — montarVenda puro (tracer): rateio do cupom e valores das capturas
- [x] 53-02-PLAN.md — AthosVendaService: transacao unica, simulacao, travas, teste no athos-teste
- [x] 53-03-PLAN.md — endpoint admin (simulacao por padrao) e flag de deploy desligada

### Phase 54: Pagamento PIX efetivo, comprovante EFI e NFS-e no orcamento

**Goal:** Ao receber PIX (webhook EFI) o sistema considera o pagamento efetivo levando em conta o desconto de pagamento (ex.: orcamento #26809, pago R$ 164,35 de R$ 173,00 com desconto nao deve ficar como parcial/restante R$ 8,65); envia o comprovante de pagamento do EFI como nota privada na conversa do Chatwoot (verificar na documentacao EFI se ha comprovante; senao gerar layout proprio); e permite emitir NFS-e na pagina do orcamento identificando o pagamento feito, liberando somente com pagamento integral (50% nao libera); sem confirmacao de pagamento exige senha.
**Requirements**: P54-PAG, P54-CMP, P54-NFS, P54-IIB, P54-REC
**Depends on:** Phase 53
**Plans:** 12 plans

Plans:
- [x] 54-01-PLAN.md — util puro de quitacao em centavos (tolerancia R$ 0,02), situacao de pagamento do orcamento e fixtures (Wave 0)
- [x] 54-02-PLAN.md — webhook PIX: tracer #26809 quitado com desconto, entrada 50% sem desconto, PIX 50/50 sem desconto (D-13)
- [x] 54-03-PLAN.md — pecas do comprovante: sendAttachment privado com texto, texto da nota sanitizado, PNG de layout proprio
- [x] 54-04-PLAN.md — comprovante no webhook: oficial da EFI, fallback proprio, so texto; nota privada pos-commit sem derrubar o webhook
- [x] 54-05-PLAN.md — NFS-e: tabela de auditoria NfseLiberacao (migration aditiva), senha em tempo constante, limitador e DTO
- [x] 54-06-PLAN.md — NFS-e: trava de pagamento integral, teto do valor, liberacao por senha com auditoria e GET de pagamento
- [x] 54-07-PLAN.md — frontend orcamento/[id]: pagamento identificado, valor pre-preenchido e campo de senha
- [x] 54-08-PLAN.md — limpeza iiBrasil (codigo): token fora do boot, /health sem sonda, dependencia soap removida
- [x] 54-09-PLAN.md — limpeza iiBrasil (deploy e docs): NFSE_OVERRIDE_PASSWORD vazia nos composes e exemplos, memoria atualizada
- [x] 54-10-PLAN.md — script de reconciliacao dos orcamentos antigos (dry-run por padrao; nao executar em producao)
- [ ] 54-11-PLAN.md — checkpoints humanos: deploy e senha na stack, escopo gn.receipts.read, nota privada no Chatwoot de producao
- [ ] 54-12-PLAN.md — checkpoints humanos: aprovar reconciliacao e UAT da NFS-e na pagina do orcamento

### Phase 55: Proposta comercial atacado e revenda para orgaos publicos

**Goal:** Modulo separado do fluxo da grafica para montar propostas de atacado/revenda aceitas por orgaos publicos: buscar produtos do cadastro do Athos, ajustar nome/descricao e preco so na proposta, associar o cliente, gerar PDF institucional por template e, ao fechar, lancar como orcamento no Athos.

**Decisoes ja tomadas com o usuario (2026-11-27):**
- Preco base = preco padrao do Athos (`precovendaproduto(idproduto)`, o mesmo da busca da Fase 44); sem tabelas separadas de atacado/revenda.
- Ajuste de preco por % (sempre arredonda para CIMA no centavo) ou digitado. O ajuste NAO e desconto: valor unitario do item = preco ajustado, desconto 0 (no PDF e no Athos). Nao usar a regra D-04 da Fase 44 (preco abaixo do cadastro vira desconto implicito).
- Nome e descricao curta editaveis so na proposta: o Athos recebe o nome original; o PDF mostra o nome alterado + codigo do produto.
- Produto precisa existir no Athos (sem item avulso); se faltar, cadastrar pela tela de produto existente.
- Cliente associado (Athos ou cadastro local) com dados de orgao publico todos opcionais (CNPJ, razao social, endereco, setor/responsavel, numero do processo/pregao).
- Ao fechar: lanca como orcamento no Athos (reaproveitar a escrita/idempotencia da Fase 44; testar so no clone athos-teste).
- PDF institucional serio via `pdf-templates`, com prazo de entrega, dados bancarios, assinatura do responsavel e validade da proposta.
- Promocao: usar o preco promocional so quando valida - `precovendaproduto` ja faz isso (promocaostatus + data atual entre iniciopromocao e terminopromocao; senao usa o preco de `precousado`).
- Validado (2026-11-27): a captura do Balcao (referencia/athos-orcamento.md, captura 2) mostra que o proprio Athos grava preco alterado na linha como `valoritem` com `valordesconto = 0` e `orcamentoDesconto = 0`. Teste no clone athos-teste (com ROLLBACK): orcamento com produto 60 a 2,90 (cadastro 3,30), desconto 0, aceito sem erro. `orcamento` tem rules DO ALSO (atualizardatahora*): nao usar INSERT dentro de CTE, usar RETURNING em statement separado.
- Referencias do Athos copiadas para `referencia/` (orcamento e cadastro de produto). Lacunas da captura: cliente, validade e obs no orcamento do Athos, e conversao do orcamento em venda.
**Requirements**: P55-PRECO, P55-MONT, P55-CLI, P55-CICLO, P55-ATHOS, P55-PDF
**Depends on:** Phase 54
**Plans:** 16/18 plans executed

Plans:
**Wave 1**
- [x] 55-01-PLAN.md — util puro de preco da proposta em BigInt: preco base com ceil, ajuste por % ou valor digitado, linhas sem desconto, custo e margem (Wave 1)
- [x] 55-02-PLAN.md — [BLOCKING] schema: coluna familia em PdfTemplate e tabelas Proposta, PropostaItem e PropostaConfig; snapshot de emissao do PDF (pdfSnapshot) e migrations idempotentes validadas em Postgres descartavel (Wave 1)
- [x] 55-03-PLAN.md — leituras do Athos: produto com preco base e custo corrigido (COALESCE por termo) e cliente com razao social real e endereco sem fallback (Wave 1)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 55-04-PLAN.md — escrita no Athos: criarOrcamentoProposta (preco final sem desconto, cliente obrigatorio, idempotencia por ref, kill-switch PROPOSTA_ESCRITA_ATIVA), IT no clone e regressao da Fase 44 (Wave 2)
- [x] 55-05-PLAN.md — templates de PDF por familia (ORCAMENTO | PROPOSTA): ativacao isolada, resolucao por familia e seed com isActive so no create (Wave 2)
- [x] 55-06-PLAN.md — modulo backend de propostas: rascunho, itens com snapshot, ajuste e aplicar % em todos, cabecalho com cliente do Athos e dados de orgao, rotas AdminOnly (Wave 2)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 55-07-PLAN.md — PDF institucional: contexto por lista branca (sem custo), template proposta-institucional, render multipagina hardened, MinIO, snapshot de emissao e previa (servico) (Wave 3)
- [x] 55-09-PLAN.md — frontend: proxy com lista permitida (rotas do 55-06), menu, lista, nova proposta e tela da proposta (Wave 3)
- [x] 55-16-PLAN.md — deploy: PROPOSTA_ESCRITA_ATIVA desligada por padrao nos exemplos de env e nos dois compose, com teste de contrato (Wave 3)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 55-08-PLAN.md — tracer do lancamento no Athos: gerar com snapshot de PDF capturado antes da reserva, compare-and-set e PDF oficial; IT HTTP no clone (Wave 4)
- [x] 55-14-PLAN.md — frontend: montagem de itens (busca de produto, ajuste por item, aplicar %, custo e margem, desabilitado fora de rascunho) (Wave 4)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 55-10-PLAN.md — frontend: cabecalho da proposta (cliente do Athos, orgao, condicoes e assinante), desabilitado fora de rascunho (Wave 5)
- [x] 55-17-PLAN.md — backend: expansao do lancamento: erro definitivo e ambiguo do Athos, recuperacao de orfao (rota recuperar), concorrencia, ordem do snapshot e falha de PDF sem relancar (Wave 5)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 55-13-PLAN.md — backend: PDF oficial armazenado ou regenerado do snapshot, previa, preview de template, duplicar, fechar e cancelar local; regressao ampla (Wave 6)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 55-18-PLAN.md — frontend: acoes da proposta: previa, gerar com confirmacao explicita, PDF oficial, duplicar, fechar, cancelar e recuperar; libera as rotas de ciclo de vida no proxy (Wave 7)
- [x] 55-19-PLAN.md — (retroativo) dados bancarios fora do repositorio publico e pagina Configuracoes > Dados bancarios (propostas)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 55-15-PLAN.md — frontend: galeria de templates por familia (Orcamento | Proposta) e previa de template de proposta (Wave 8)

**Wave 9** *(blocked on Wave 8 completion)*
- [ ] 55-11-PLAN.md — regressao completa, roteiro de ativacao e checkpoints humanos: deploy com escrita desligada e verificacao visual (Wave 9)

**Wave 10** *(blocked on Wave 9 completion)*
- [ ] 55-12-PLAN.md — checkpoints humanos: decisao one-way de ligar PROPOSTA_ESCRITA_ATIVA e conferencia do primeiro lancamento no Balcao (Wave 10)

### Phase 56: Proposta dinamica sem Athos: itens avulsos, colar lista, margem em todos e acesso sem senha

**Goal:** A proposta comercial (Fase 55) passa a ser montada toda no sistema, sem depender do Athos (pedido do usuario em
2026-11-28, com exemplos de pedido da Secretaria de Educacao):
1. Itens avulsos (nome, unidade, quantidade, custo; preco pela margem ou digitado) e busca no Athos como atalho editavel.
2. "Colar lista" cria varios itens de uma vez (um por linha, com quantidade).
3. "Gerar proposta" emite o PDF com numeracao propria (P-0001) sem tocar o Athos; "Lancar no Athos" vira botao opcional
   posterior (so com todos os itens e o cliente do Athos). Cliente pode ser do Athos ou digitado.
4. Tirar o "Ajuste %" e trocar por "Aplicar margem em todos os itens" - pendencia 2026-11-28-proposta-tirar-ajuste-percentual.
5. Propostas sem senha como /orcamento e /status, abrindo pelo Chatwoot com sugestao do cliente; Configuracoes segue com
   senha - pendencia 2026-11-28-senha-de-propostas-para-funcionario.
Fora: importar orcamento do Athos (volta para pendencias).
**Depende de:** PR #87 (ajuste MARGEM) mergeado na main.
**Requirements**: P56-D1, P56-D2, P56-D3, P56-D4, P56-D5, P56-L1, P56-L2, P56-G1, P56-G2, P56-G3, P56-G4, P56-G5, P56-M1, P56-M2, P56-M3, P56-M4, P56-M5, P56-A1, P56-A2, P56-A3, P56-A4
**Depends on:** Phase 55
**Plans:** 14/14 plans executed

Plans:
**Wave 1**
- [x] 56-01-PLAN.md — Tracer backend + gate de schema: migration aditiva (numeroProposta, sequence, lancandoAthosEm, idproduto/nomeAthos opcionais), gerar local sem Athos com P-0001, validacao BLOCKING em Postgres descartavel (Wave 1)
- [x] 56-02-PLAN.md — Proxy por rota: aberto so com chave interna, config e templates/preview admin, allowlist com aplicar-margem, lancar-no-athos, itens/lote e lista/analisar (Wave 1)
- [x] 56-03-PLAN.md — Parser puro de "Colar lista" (ponto e virgula, TAB 3 e 4 colunas, numero no inicio ou fim, cabecalho ignorado, ambiguo marcado) (Wave 1)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 56-14-PLAN.md — Migrar os testes legados do gerar (HTTP, lancamento legado, ciclo) e cobrir o util de numero; suite completa volta a ficar verde (Wave 2)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 56-04-PLAN.md — PDF oficial com numero proprio, data e hora de Brasilia de enviadaEm, caminho propostas/P-NNNN, codigo em branco do avulso, previa sem preco (Wave 3)
- [x] 56-05-PLAN.md — Backend aberto com chave interna (AdminOnly so em config e templates/preview), senhaBalcao oculta sem admin, lista e busca por P-0001, numero do Athos e cliente digitado (Wave 3)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 56-06-PLAN.md — Itens dinamicos no backend: item avulso, custo editavel, ajuste so por margem ou preco, aplicar margem em todos (rota aplicar-margem) (Wave 4)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 56-07-PLAN.md — Colar lista no backend: lista/analisar (previa sem gravar) e itens/lote em transacao unica com limites de 200 (Wave 5)
- [x] 56-09-PLAN.md — Tela de itens: item avulso, custo e unidade editaveis, sem PERCENTUAL, aplicar margem em todos com itens pulados (Wave 5)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 56-08-PLAN.md — Lancar no Athos opcional: reserva por lancandoAthosEm, PDF inalterado, erros ambiguos e recuperacao, disponibilidade no detalhe; risco da rota aberta registrado (Wave 6)
- [x] 56-10-PLAN.md — Tela "Colar lista": previa do backend, corrigir ou remover linhas marcadas, confirmar (Wave 6)
- [x] 56-12-PLAN.md — Cliente digitado e sugestao do cliente do Chatwoot com confirmacao de um clique (Wave 6)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 56-11-PLAN.md — Acoes da proposta: gerar sem Athos, Lancar no Athos opcional com ciencia e motivos, recuperar (Wave 7)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 56-13-PLAN.md — Paginas sem senha, lista com numero proprio, gate de builds e suites, verificacoes manuais (Wave 8)

### Phase 57: Assinatura digital ICP-Brasil do PDF da proposta com o certificado A1

**Goal:** Assinar digitalmente (padrao PAdES, ICP-Brasil) o PDF OFICIAL da proposta comercial da Fase 55 com o certificado A1 ja configurado no servidor (o mesmo da NFS-e Nacional), para o orgao publico validar em validar.iti.gov.br ou no leitor de PDF. Escolha do usuario em 2026-11-28 (opcao 2: so a assinatura digital da empresa, sem imagem de assinatura).

**Pontos a decidir na discussao:** confirmar se o A1 do servidor e o e-CNPJ da Bom Custo; assinatura visivel ou so no arquivo; carimbo de tempo (TSA) ou nao; o que acontece com propostas ja emitidas (PDF guardado sem assinatura) e com a previa (nunca assinada); falha na assinatura nao pode relancar no Athos.
**Requirements**: P57-S1, P57-S2, P57-S3, P57-S4, P57-S5, P57-S6, P57-S7
**Depends on:** Phase 56
**Plans:** 7/7 plans executed

Plans:
**Wave 1**
- [x] 57-01-PLAN.md — Tracer: dependencias (@signpdf 3.3.0, pdf-lib, node-forge), assinador CAdES proprio + placeholder DocMDP + texto visivel, ramo de assinatura em gerarOficial, smoke com Chromium real e testes do util com certificado gerado no teste (Wave 1)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 57-02-PLAN.md — Configuracao completa: flag exata, validade do certificado (vencido/a vencer), perfis padrao/sem-politica/pbad, cadeia por env, falha segura D-08 (503, nao guarda sem assinatura), estadoAssinatura() e previa nunca assinada (Wave 2)
- [x] 57-03-PLAN.md — Coluna Proposta.pdfAssinado: migration aditiva idempotente, schema, fake de Prisma e validacao BLOCKING em Postgres 16 descartavel (Wave 2)
- [x] 57-05-PLAN.md — Contrato de deploy: PROPOSTA_ASSINATURA_ATIVA (desligada), _PERFIL e _CADEIA_PEM nos dois compose e nos dois exemplos, com teste de contrato (Wave 2)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 57-04-PLAN.md — Ligar ao ciclo da proposta: pdfAssinado gravado em gerar/obterPdf/recuperacao, aviso de falha no gerar, nova tentativa no download e estado de assinatura (motivo calculado na leitura) no detalhe e na listagem (Wave 3)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 57-06-PLAN.md — Frontend: selo "Assinado digitalmente" na lista e no detalhe, motivo discreto e alerta de vencimento do certificado, com funcao pura checada por script (Wave 4)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 57-07-PLAN.md — Fechamento: roteiro de ativacao e UAT com o certificado real (validar.iti.gov.br, troca de perfil), gate automatico completo e human-checks de fim de fase (Wave 5)

### Phase 58: Padronizacao visual de todas as paginas do frontend

**Goal:** Todas as paginas do frontend com a mesma aparencia das paginas novas de Propostas e de Contas a receber
(AdminShell, pa-card, tipografia e componentes da skill bom-custo-design), sem mudar comportamento. Separada da
Fase 56 por decisao do usuario em 2026-11-28. Auditar cada rota de apps/frontend/src/app e alinhar as que fogem do
padrao (ex.: /orcamento, /orcamento/novo, /orcamento/[id], /status, /cupons, Configuracoes, pesquisa publica).
Usar a skill ui-ux-pro-max no planejamento: /gsd-discuss-phase 58 -> /gsd-ui-phase 58 (UI-SPEC) -> /gsd-plan-phase 58.
**Requirements**: TBD
**Depends on:** Phase 57
**Plans:** 20/20 plans executed

Plans:
**Wave 1**
- [x] 58-01-PLAN.md — Ferramentas de verificacao: checar-recursos-bootstrap, checar-shell-rotas, checar-sem-mudanca-comportamento e 11 baselines de comportamento do commit base, mais build e 7 checagens existentes verdes (Wave 1)
- [x] 58-02-PLAN.md — Harness visual Playwright: overflow a 400 e 1280 px, window.bootstrap, contraste do botao publico e screenshots, com /api interceptado por fixtures (Wave 1)
- [x] 58-03-PLAN.md — Colunas Proposta.chatwootConversationId e enviadaChatwootEm: migration aditiva idempotente, schema, fake e validacao BLOCKING em Postgres 16 descartavel (Wave 1)
- [x] 58-04-PLAN.md — Importar CSV de itens: leitor puro com casos executaveis (;/, BOM, decimais BR, custo ignorado com aviso, linha original), modelo CSV, instrucao para IA e ligacao no modal Colar lista (Wave 1)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 58-05-PLAN.md — Tracer: AdminShell e RecursosBootstrap movidos para src/components com re-exports, /cupons nos novos caminhos e PasswordGate no carregador com SRI (Wave 2)
- [x] 58-06-PLAN.md — Gate Chatwoot compartilhado: logica pura, hook useChatwootGate e ChatwootGateEstado extraidos verbatim de /orcamento, com baseline atualizado (Wave 2)
- [x] 58-07-PLAN.md — Backend: POST /propostas/:id/enviar-chatwoot com guardas de PDF/status, verificacao da conversa, limitador, 503 sem Chatwoot, sem log do PDF e campos de auditoria no detalhe (Wave 2)
- [x] 58-10-PLAN.md — PublicShell e contraste D3 (puro e testado) para as paginas publicas (Wave 2)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 58-08-PLAN.md — Sistema pa-* compartilhado: tokens WCAG, snaps de espacamento e tipografia, novas classes (pill-info, table-scroll, modal, kanban), regras de 400 px, foco, override de accent e EmpresaResumo (Wave 3)
- [x] 58-09-PLAN.md — /propostas e /propostas/[id] atras do gate Chatwoot (origem estrita) e e2e Playwright dos cenarios do gate no build de producao (Wave 3)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 58-11-PLAN.md — Botao Enviar ao cliente pelo Chatwoot: rota liberada no proxy, estado puro do botao, dica, confirmacao e linha Enviada pelo Chatwoot em (Wave 4)
- [x] 58-12-PLAN.md — Pagina / (lista de orcamentos) no AdminShell (Wave 4)
- [x] 58-13-PLAN.md — /orcamento no AdminShell mantendo o gate e os toasts (Wave 4)
- [x] 58-14-PLAN.md — /orcamento/novo no AdminShell, so marcacao e classes (Wave 4)
- [x] 58-15-PLAN.md — /orcamento/[id] no AdminShell com modal de PDF pa-modal, so marcacao e classes (Wave 4)
- [x] 58-16-PLAN.md — /status (kanban de producao) no AdminShell com a familia pa-kanban (Wave 4)
- [x] 58-17-PLAN.md — /configuracoes/templates no AdminShell mantendo o gate inline (Wave 4)
- [x] 58-18-PLAN.md — Paginas publicas de aprovacao e status do pedido no PublicShell, com SRI e contraste D3 (Wave 4)
- [x] 58-19-PLAN.md — Pesquisa publica /pesquisa/[token] no PublicShell, so CSS de icones (Wave 4)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 58-20-PLAN.md — Limpeza do globals.css, regra do body, ultimo emoji, correcao da nota de arquitetura e gate completo da fase com checklist de UAT (Wave 5)

### Phase 59: Contas a Receber: notas fiscais vinculadas (NF-e Athos + NFS-e)

**Goal:** No Contas a Receber, cada titulo e cada cliente mostram todas as notas fiscais vinculadas: NF-e/NFC-e emitidas no Athos (numero, serie, chave, data, valor, status, DANFE/XML quando houver) e NFS-e de servico emitidas pelo sistema (NFS-e Nacional e historico iiBrasil), com filtro/coluna de nota, indicacao de titulo sem nota e acesso ao PDF/XML.
**Requirements**: TBD
**Depends on:** Phase 58
**Plans:** 5 plans

Plans:
- [ ] 59-01-PLAN.md — Tracer: NF-e do Athos (com ou sem boleto, canceladas) vindo da tabela nota ate a tela de notas, com DANFE, XML e ZIP por idnota e teste de integracao no clone (Wave 1)
- [ ] 59-02-PLAN.md — Uniao por cliente com selo "vinculada por titulo", titulos de cada nota, vinculo com boleto (origem) e filtro exato por numero (Wave 2)
- [ ] 59-03-PLAN.md — Regra "Sem nota" (paridade com o gate de boleto), notas por titulo, resumo por cliente e correcao da lista Athos do cliente (Wave 3)
- [ ] 59-04-PLAN.md — Telas de notas: tabela final de NF-e, filtro Nº da Nota, aviso de limite por tipo e aba Notas do cliente unificada (Wave 3)
- [ ] 59-05-PLAN.md — Notas em cada titulo e boleto, selos Sem Nota / NF-e Cancelada, filtro "somente sem nota" e contagem no dashboard (Wave 4)

### Phase 60: Recuperar notas emitidas na Receita (NFS-e Nacional ADN e NF-e)

**Goal:** O sistema consulta a Receita/ambiente nacional e recupera as notas emitidas pelo CNPJ 62.391.927/0001-57: NFS-e via API de distribuicao do ADN (NFS-e Nacional, por NSU, com certificado A1) e, se viavel, NF-e via NFeDistribuicaoDFe/SEFAZ; importa XML/PDF, evita duplicatas pela chave, e vincula automaticamente (ou sugere vinculo) ao titulo do Contas a Receber.
**Requirements**: REC60-01, REC60-02, REC60-03, REC60-04, REC60-05, REC60-06, REC60-07, REC60-08, REC60-09, REC60-10, REC60-11
**Depends on:** Phase 59
**Plans:** 10 plans

Plans:
- [ ] 60-01-PLAN.md — Tracer: importacao das NFS-e do ADN (prestador) com cursor proprio, migration aditiva (origem, canceladaEm, tomador), script de cadeia de migrations em Postgres descartavel e POST buscar-receita (Wave 1)
- [ ] 60-02-PLAN.md — Lista de notas com selos Receita/Cancelada, tomador sem cliente e botao "Buscar notas na Receita" (Wave 2)
- [ ] 60-03-PLAN.md — Eventos de cancelamento do ADN (canceladaEm, libera titulos) e DANFSe em horario de Brasilia (Wave 2)
- [ ] 60-04-PLAN.md — Vinculo ao titulo: automatico so no caso unico (cliente + valor R$2,00 + data), sugestoes para confirmar, auditoria e desfazer (Wave 3)
- [ ] 60-05-PLAN.md — Orquestrador unico (botao + job diario 04:10), trava entre processos, status da busca e flag NFSE_ADN_SYNC_ATIVA no deploy (Wave 4)
- [ ] 60-07-PLAN.md — Notas de entrada: tabela NotaEntrada, NFS-e tomadora do ADN, cancelamento e rotas de lista/XML/PDF (Wave 4)
- [ ] 60-06-PLAN.md — UI de sugestoes de vinculo (Vincular/Descartar/Desfazer) e linha de status da busca na pagina de notas (Wave 5)
- [ ] 60-08-PLAN.md — Pagina Notas de Entrada com filtros, situacao e download de XML/PDF (Wave 5)
- [ ] 60-09-PLAN.md — NF-e de compra via NFeDistribuicaoDFe (SEFAZ AN), cursor e espera 137/656 persistidos, atras da flag NFE_DISTRIBUICAO_ATIVA=false (Wave 5)
- [ ] 60-10-PLAN.md — Ciencia da Operacao (210210) automatica, one-way, atras da mesma flag, e gate final da fase (Wave 6)

### Phase 61: Cotacao de precos com fornecedores e concorrentes

**Goal:** O operador (papelaria e Box) monta uma cotacao com lista de itens e envia a varios fornecedores pelo Chatwoot (WhatsApp) e por e-mail. O sistema NAO chama IA: exporta um CSV modelo (mesmo padrao do CSV da proposta, Fase 58) que o operador entrega a uma IA externa junto com as respostas dos fornecedores (mensagem, planilha, PDF, foto) e importa de volta o CSV preenchido, gerando a tabela item x fornecedor para revisao. Precos de concorrentes e sites (Kalunga, Mercado Livre, Amazon) entram pelo mesmo caminho: CSV exportado, preenchido por IA externa e importado, so como referencia do preco de venda. Cada item da cotacao e associado ao produto do Athos como na proposta (busca no Athos; item avulso permitido). Ao lado de cada item aparece o ultimo custo pago no Athos e de qual fornecedor, com alerta quando a cotacao vier mais cara. O sistema compara item a item, sugere a compra mais barata (total por fornecedor e compra otimizada por item) e gera o pedido de compra (PDF/mensagem) para cada fornecedor vencedor, sem lancar no Athos. Decisoes do usuario: 2026-12-05 rodada 1 (1c fornecedores e concorrentes, 2d formatos misturados, 4a ultimo custo do Athos, 5b pedido de compra sem Athos, 6 papelaria e Box); 2026-12-05 rodada 2 (IA fora do sistema via CSV exporta/importa como na proposta; concorrentes tambem via CSV; associacao ao item do Athos como na proposta). Nao usar codigo do repositorio Cotai (sem licenca).
**Requirements**: COT-01, COT-02, COT-03, COT-04, COT-05, COT-06, COT-07, COT-08, COT-09, COT-10, COT-11, COT-12, COT-13
**Depends on:** Phase 58, Phase 60
**Plans:** 21 plans

Plans:
- [ ] 61-01-PLAN.md — Modelo de dados da fase (migration unica e idempotente), numeracao C-NNNN/PC-NNNN, erros e fixture Prisma
- [ ] 61-02-PLAN.md — Leitura somente-leitura de compras e fornecedores do Athos (lint PG 9.0 e sem escrita, IT no clone)
- [ ] 61-03-PLAN.md — Canais por loja (COTACAO_* nos dois compose), contato/conversa no Chatwoot, mensagens e e-mail comercial@
- [ ] 61-04-PLAN.md — Proxy admin com lista fechada de rotas, lista de cotacoes e entrada no menu
- [ ] 61-05-PLAN.md — Gramatica de preco, CSV modelo com instrucoes para IA externa, importacao e tabela de revisao
- [ ] 61-06-PLAN.md — Itens (busca no Athos ou avulso) e fornecedores (cadastro completado sem escrever no Athos)
- [ ] 61-07-PLAN.md — Planilha .xlsx (exceljs 4.4.0 apos confirmacao humana) e precos de concorrentes por CSV
- [ ] 61-08-PLAN.md — Link publico do fornecedor (token, erro generico, limites) e pagina publica /cotacao/[token]
- [ ] 61-09-PLAN.md — Itens das NF-e de compra (parser por regex, NotaEntradaItem, gancho opcional na distribuicao)
- [ ] 61-10-PLAN.md — Comparacao (matematica em inteiros) e pedidos de compra PC-NNNN com snapshot
- [ ] 61-11-PLAN.md — Telas: layout da cotacao (ciclo de vida e etapas) e painel de itens
- [ ] 61-12-PLAN.md — Ultimo preco pago (Athos e NF-e), alertas, casamento por GTIN/memoria e sugestao de fornecedores
- [ ] 61-13-PLAN.md — Envio por WhatsApp (caixa dedicada) e e-mail, com confirmacao, ritmo e registro; envio do pedido
- [ ] 61-14-PLAN.md — Telas: auxiliares de arquivo e preco, pagina de concorrentes
- [ ] 61-15-PLAN.md — Telas: comparacao e pedidos, envio e historico
- [ ] 61-16-PLAN.md — Endurecimento, contrato rotas x proxy, perfis papelaria e Box, teste real nos canais, roteiro de ativacao e gate da fase
- [ ] 61-17-PLAN.md — Tracer admin (criar e ler cotacao) e modulos reservados por plano de funcionalidade
- [ ] 61-18-PLAN.md — Ciclo de vida da cotacao, ligacao dos controllers no modulo e guarda permanente contra escrita no Athos
- [ ] 61-19-PLAN.md — PDF do pedido de compra (template proprio, armazenamento e download)
- [ ] 61-20-PLAN.md — Telas: painel de fornecedores, links publicos e sugestoes
- [ ] 61-21-PLAN.md — Telas: respostas (importar, revisar com alertas, confirmar NF-e)

---

> **Fechamento em 2026-11-28 (decisao do usuario):** as fases 41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 52, 53, 54 foram marcadas como concluidas
> a pedido do usuario, por ja estarem em uso em producao. Nao houve nova verificacao: os relatorios dessas fases
> estavam como "human_needed", desatualizados (arquivos alterados por fases posteriores) ou inexistentes (43, 49, 53, 54),
> e os planos de homologacao 54-11 e 54-12 nao foram executados. O `gsd phase.complete` nao foi usado porque exige
> o verificador rodando de novo em cada fase.

## Estado atual

**Milestone v2.5 (API de Produtos Compostos / Kits) completo** — Fases 39-40 verificadas, audit de milestone passou 8/8 requisitos (`.planning/v2.5-MILESTONE-AUDIT.md`). Fechamento formal (`/gsd-complete-milestone v2.5`) pausado aguardando decisão sobre dívida de UAT/verificação da v2.2 (ver abaixo) — não bloqueia início de nova fase.

**Fase 41 planejada** (Contas a Pagar: Layout, Painéis Fiscais e Fix EFI) — discuss, research, patterns, UI-spec e validation concluídos; 4 planos em 3 waves (`/gsd-execute-phase 41`).

Próximo passo: `/gsd-discuss-phase 41`

### Dívida diferida (não bloqueia)

- UAT/verificação humana das Fases 32 e 33 (ciclo v2.2, APIs de Produto) ficaram pendentes — diferidas no fechamento do v2.3 (ver STATE.md → Deferred Items). Tratar com `/gsd-audit-uat` num saneamento futuro.
- Segurança v2.3: ação pré-deploy CR-01 (env vars do painel admin) — ver `999.1-SECURITY.md`.
- Fase 54 (D-17, diferida): o webhook PIX da EFI (`/api/integrations/efi/webhook/payment/pix` e `/webhook/payment`) está `@Public()` sem `EfiWebhookGuard`; um POST forjado com txid válido marcaria o orçamento como pago (e passaria a postar comprovante). Recomendada fase própria de hardening do webhook EFI (validar origem/mTLS ou segredo). Fora do escopo da Fase 54.

## Histórico arquivado

Cada milestone tem roadmap e requisitos completos em `.planning/milestones/`:

- `v{X.Y}-ROADMAP.md` — fases, planos e critérios de sucesso
- `v{X.Y}-REQUIREMENTS.md` — requisitos com rastreabilidade
- `v2.1-MILESTONE-AUDIT.md` — auditoria de fechamento (status: passed)
