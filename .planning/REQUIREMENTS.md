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

### Cotacao de precos com fornecedores e concorrentes (COT) — Fase 61

- **COT-01**: O operador monta a cotacao (numero proprio C-NNNN) com itens ligados a produto do Athos pela busca ou avulsos; o nome do item e editavel so na cotacao e o Athos nunca e alterado; codigos de item estaveis (I01..)
- **COT-02**: O sistema sugere fornecedores que ja venderam os itens (historico de compras do Athos e NF-e de compra), ordenados; o operador confirma ou edita a lista antes de enviar
- **COT-03**: O cadastro de fornecedor vem do Athos, das NF-e da SEFAZ ou e digitado, e e completado no sistema (WhatsApp, e-mail, observacoes) sem escrever no Athos; codigos de fornecedor estaveis (F01..)
- **COT-04**: O sistema exporta um CSV modelo (com instrucoes para IA externa e ids estaveis) e uma planilha .xlsx por fornecedor, e importa o arquivo preenchido (CSV ou .xlsx) com limites, validacao por linha e sem chamar IA
- **COT-05**: Toda resposta importada, vinda do link ou digitada entra em PENDENTE numa tabela item x fornecedor para revisao; so ACEITA conta na comparacao, nos alertas e no pedido
- **COT-06**: Ao lado de cada item aparece o ultimo preco pago e de qual fornecedor (o mais recente entre o Athos e o XML das NF-e, empate vale a NF-e); alerta quando o preco cotado for estritamente maior, na mesma unidade
- **COT-07**: O item da NF-e e casado ao produto do Athos pelo codigo de barras e pela memoria do codigo do fornecedor, nunca por nome; ambiguo ou sem casamento fica para confirmacao manual
- **COT-08**: A cotacao sai para cada fornecedor pela caixa dedicada do Chatwoot (WhatsApp) e/ou pelo e-mail comercial@, com a lista, o link e a planilha; canal sem configuracao fica desligado com motivo claro; todo envio e confirmado, espacado e registrado
- **COT-09**: A comparacao mostra o total por fornecedor com cobertura, marca "nao comparavel" quando faltam itens e calcula a compra otimizada item a item, com aritmetica em inteiros
- **COT-10**: O pedido de compra (numero PC-NNNN, PDF e mensagem) e gerado por fornecedor vencedor so com itens, quantidades, precos e dados da loja, e enviado pelo mesmo canal; nada e lancado no Athos
- **COT-11**: Precos de concorrentes e sites (Kalunga, Mercado Livre, Amazon) entram por CSV preenchido por IA externa, passam por revisao, ficam separados dos fornecedores e servem so de referencia do preco de venda
- **COT-12**: Nenhum caminho do modulo escreve no Athos (leitura somente-leitura, SQL compativel com Postgres 9.0.5) e papelaria e Box rodam o mesmo codigo, so o ambiente muda
- **COT-13**: O fornecedor responde por um link publico sem cadastro (token aleatorio longo, erro generico para invalido, expirado ou fechado, limite de requisicoes) e pode corrigir ate a cotacao fechar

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
| COT-01 | Phase 61 | Pending |
| COT-02 | Phase 61 | Pending |
| COT-03 | Phase 61 | Pending |
| COT-04 | Phase 61 | Pending |
| COT-05 | Phase 61 | Pending |
| COT-06 | Phase 61 | Pending |
| COT-07 | Phase 61 | Pending |
| COT-08 | Phase 61 | Pending |
| COT-09 | Phase 61 | Pending |
| COT-10 | Phase 61 | Pending |
| COT-11 | Phase 61 | Pending |
| COT-12 | Phase 61 | Pending |
| COT-13 | Phase 61 | Pending |

**Coverage:**
- v1 requirements: 8 total
- Mapped to phases: 8 (100%)
- Unmapped: 0

| Phase | Requirements | Count |
|-------|-------------|-------|
| Phase 39: Scaffold, Leitura e Spikes de Introspecao | COMP-07, COMP-08, COMP-01 | 3 |
| Phase 40: Write CRUD | COMP-02, COMP-03, COMP-04, COMP-05, COMP-06 | 5 |
| Phase 61: Cotacao de precos com fornecedores e concorrentes | COT-01, COT-02, COT-03, COT-04, COT-05, COT-06, COT-07, COT-08, COT-09, COT-10, COT-11, COT-12, COT-13 | 13 |

---
*Requirements defined: 2026-06-29*
*Last updated: 2026-06-29 — traceability preenchida pelo roadmapper (milestone v2.5, fases 39-40)*
*Last updated: 2026-12-08 — requisitos COT-01..COT-13 da Fase 61 adicionados antes da execucao*
