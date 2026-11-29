# Requirements: Sistema de Orcamento BomCusto — Milestone v2.5 (API de Produtos Compostos / Kits)

**Defined:** 2026-06-29
**Core Value:** Orcamentos criados, aprovados e cobrados sem intervencao manual, com integracoes confiaveis e observaveis.

## v1 Requirements

Requisitos do milestone v2.5. API REST de composicao de produtos (`produto_composto`) no Athos, backend-only, no padrao das APIs de produto (v2.2/v2.4).

### Composicao de Produtos (COMP)

- [x] **COMP-01**: Operador pode listar os componentes de um kit por `idprodutomaster` (GET), com a resposta enriquecida com `descricaoproduto`/`statusproduto` do produto detail via JOIN
- [x] **COMP-02**: Operador pode adicionar um componente a um kit (POST), com validacao manual de que `idprodutomaster` E `idprodutodetail` existem em `produto`; rejeita auto-referencia (`master == detail`), par duplicado, e componente cujo produto detail esteja inativo (`statusproduto = false`)
- [x] **COMP-03**: Operador pode editar a `quantidade` de um componente existente (PATCH), com checagem de existencia (404 se o par master/detail nao existir)
- [x] **COMP-04**: Operador pode remover um componente de um kit (DELETE fisico), com checagem de existencia; DELETE fisico e correto aqui — `produto_composto` e tabela de composicao, distinta da regra de soft-delete do `produto`
- [x] **COMP-05**: O flag `usaprodutocomposto` do produto master e auto-gerenciado: ligado (`true`) ao adicionar o primeiro componente e desligado (`false`) ao remover o ultimo, sempre na MESMA transacao da escrita em `produto_composto`
- [x] **COMP-06**: A criacao usa PK serial via `INSERT ... RETURNING idprodutocomposto` (nunca MAX+1), e os erros do Postgres sao mapeados para HTTP: `42501`→500 acionavel (GRANT de escrita ausente), `23503`→422, `23505`→409, `23514`→422
- [x] **COMP-07**: Spikes de introspecao na DB de referencia read-only (192.168.3.198) realizados antes de escrever DTO/INSERT: tipo-base + CHECK do dominio `quantidade`, presenca de constraint UNIQUE em `(idprodutomaster, idprodutodetail)`, e inventario de triggers/rules em `produto_composto`
- [x] **COMP-08**: `validarFkExiste` extraido para `athos-fk.util.ts` reutilizavel (refactor sem mudanca de comportamento; cobertura preservada pelos testes existentes do produto)

### Assinatura digital da proposta (P57) — Fase 57

- **P57-S1**: PDF oficial da proposta assinado em PAdES (SHA-256, cadeia incluida) com o A1 e-CNPJ da NFS-e Nacional, valido no validar.iti.gov.br
- **P57-S2**: Liga/desliga PROPOSTA_ASSINATURA_ATIVA (padrao desligado); sem certificado ou desligado o PDF sai sem assinatura e o gerar nunca quebra
- **P57-S3**: Texto visivel de assinatura no rodape da ultima pagina (empresa, CNPJ, data/hora de Brasilia), sem imagem
- **P57-S4**: Arquivo guardado no bucket ja assinado; regeneracao do snapshot assina de forma deterministica; previa nunca assinada; propostas antigas intocadas
- **P57-S5**: Falha ou certificado vencido: proposta segue emitida, PDF nao guardado sem assinatura, aviso no detalhe e nova tentativa no download; aviso de vencimento em menos de 30 dias
- **P57-S6**: Selo "Assinado digitalmente" na tela e na lista quando o PDF guardado esta assinado
- **P57-S7**: Testes de assinatura com certificado de teste gerado no teste (nunca o real); builds e suites verdes

### Proposta dinamica sem Athos (P56) — Fase 56

- **P56-D1**: Item avulso sem cadastro no Athos: nome (obrigatorio), unidade (padrao UN), quantidade e custo; idproduto/nomeAthos opcionais por migration idempotente
- **P56-D2**: Busca no Athos preenche nome, unidade, custo e preco atual; tudo editavel
- **P56-D3**: Custo editavel em todos os itens; com MARGEM recalcula o preco, com VALOR mantem
- **P56-D4**: Preco do item pela margem sobre o custo ou preco final digitado; item do Athos sem ajuste usa o preco do cadastro
- **P56-D5**: Item com preco zero bloqueia gerar com mensagem listando as linhas
- **P56-L1**: Colar lista: parser por linha (ponto e virgula, TAB, numero no inicio ou fim) com previa e linhas ilegiveis marcadas
- **P56-L2**: Confirmar a lista cria os itens avulsos numa transacao unica; limite 200 linhas e 200 itens por proposta (422, nada gravado)
- **P56-G1**: Gerar proposta nao chama o Athos: snapshot do PDF, numero proprio, status ENVIADA e PDF oficial
- **P56-G2**: Numero proprio Proposta.numeroProposta por sequence do Postgres, atribuido so no gerar, exibido P-0001; antigas mantem o numero do Athos
- **P56-G3**: Cliente do Athos ou digitado (nome obrigatorio para gerar) via campos de sobrescrita
- **P56-G4**: Lancar no Athos opcional depois de gerada, uma vez, so com todos os itens e cliente do Athos; PDF nao muda
- **P56-G5**: Lista e busca mostram/aceitam P-0001 e o numero do Athos
- **P56-M1**: Margem por item sobre o custo (ceil no centavo, BigInt; 15,60 a 350% = 70,20)
- **P56-M2**: Ajuste PERCENTUAL recusado na entrada; itens legados mantem o preco gravado
- **P56-M3**: Aplicar margem em todos pula itens sem custo e informa quais
- **P56-M4**: Rota POST /propostas/:id/aplicar-margem substitui aplicar-percentual (controller, service, proxy)
- **P56-M5**: Tela sem a opcao PERCENTUAL; rotulo legado so leitura
- **P56-A1**: Rotas de proposta abertas so com a chave interna; config e templates/preview exigem admin
- **P56-A2**: Proxy: rotas abertas sem sessao; config sem sessao = 401; paginas sem PasswordGate
- **P56-A3**: Chatwoot sugere o cliente da conversa; operador confirma; nunca anexa sozinho
- **P56-A4**: Builds do backend e frontend compilam e testes passam

## v2 Requirements

Reconhecidos, mas deferidos — fora do roadmap atual.

### Composicao Avancada (COMP)

- **COMP-09**: Adicao em lote de multiplos componentes em uma chamada
- **COMP-10**: Endpoint de explosao recursiva de BOM (multi-nivel)
- **COMP-11**: Deteccao de ciclos na composicao

## Out of Scope

| Feature | Reason |
|---------|--------|
| Deteccao de ciclos na composicao | Sem caso pratico reportado; o Athos resolve a explosao no momento da venda (PDV) |
| Adicao em lote / explosao recursiva de BOM | Nao e table-stakes; adicionar quando a operacao exigir |
| Frontend / tela de gestao de kits | v2.5 e API-only, como v2.2/v2.4 |
| Escrita em tabelas do Athos alem de `produto` e `produto_composto` | Excecao de escrita controlada permanece limitada |
| Allocacao de PK via MAX+1 | `idprodutocomposto` e `serial`; usar `RETURNING` (evita o bug de duplicidade ja visto em `conta_pagar`) |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| COMP-01 | Phase 39 | Satisfied |
| COMP-02 | Phase 40 | Satisfied |
| COMP-03 | Phase 40 | Satisfied |
| COMP-04 | Phase 40 | Satisfied |
| COMP-05 | Phase 40 | Satisfied |
| COMP-06 | Phase 40 | Satisfied |
| COMP-07 | Phase 39 | Satisfied |
| COMP-08 | Phase 39 | Satisfied |
| P56-D1 | Phase 56 | Pending |
| P56-D2 | Phase 56 | Pending |
| P56-D3 | Phase 56 | Pending |
| P56-D4 | Phase 56 | Pending |
| P56-D5 | Phase 56 | Pending |
| P56-L1 | Phase 56 | Pending |
| P56-L2 | Phase 56 | Pending |
| P56-G1 | Phase 56 | Pending |
| P56-G2 | Phase 56 | Pending |
| P56-G3 | Phase 56 | Pending |
| P56-G4 | Phase 56 | Pending |
| P56-G5 | Phase 56 | Pending |
| P56-M1 | Phase 56 | Pending |
| P56-M2 | Phase 56 | Pending |
| P56-M3 | Phase 56 | Pending |
| P56-M4 | Phase 56 | Pending |
| P56-M5 | Phase 56 | Pending |
| P56-A1 | Phase 56 | Pending |
| P56-A2 | Phase 56 | Pending |
| P56-A3 | Phase 56 | Pending |
| P56-A4 | Phase 56 | Pending |
| P57-S1 | Phase 57 | Pending |
| P57-S2 | Phase 57 | Pending |
| P57-S3 | Phase 57 | Pending |
| P57-S4 | Phase 57 | Pending |
| P57-S5 | Phase 57 | Pending |
| P57-S6 | Phase 57 | Pending |
| P57-S7 | Phase 57 | Pending |

**Coverage:**
- v1 requirements: 8 total
- Mapped to phases: 8 (100%)
- Unmapped: 0

| Phase | Requirements | Count |
|-------|-------------|-------|
| Phase 39: Scaffold, Leitura e Spikes de Introspecao | COMP-07, COMP-08, COMP-01 | 3 |
| Phase 40: Write CRUD | COMP-02, COMP-03, COMP-04, COMP-05, COMP-06 | 5 |

---
*Requirements defined: 2026-06-29*
*Last updated: 2026-06-29 — traceability preenchida pelo roadmapper (milestone v2.5, fases 39-40)*
