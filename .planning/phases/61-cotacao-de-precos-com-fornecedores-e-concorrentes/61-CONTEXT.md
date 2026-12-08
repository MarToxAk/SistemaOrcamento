# Phase 61: Cotacao de precos com fornecedores e concorrentes - Context

**Gathered:** 2026-12-05 / 2026-12-08 (conversa com o usuario, perguntas numeradas em texto)
**Status:** Ready for planning

<domain>
## Phase Boundary

Modulo de cotacao de precos no sistema (papelaria e Box, mesma imagem): o operador monta uma lista de itens,
envia a fornecedores, recebe as respostas (via CSV preenchido por IA externa), compara, escolhe e gera o pedido
de compra. Na mesma fase: precos de concorrentes e sites como referencia do preco de venda.

Fora do escopo: chamar IA de dentro do sistema; scraping ou API de sites; lancar compra/pedido no Athos;
copiar codigo do repositorio Cotai (sem licenca).
</domain>

<decisions>
## Implementation Decisions

### Escopo e lojas
- **D-01:** Vale para papelaria e Box (regra geral do usuario: toda mudanca e para as duas lojas). Nada de
  configuracao especifica por loja alem do que ja vem do ambiente (Athos, Chatwoot, e-mail).
- **D-02:** Compras (fornecedores) e concorrentes/sites entram JUNTOS nesta fase (resposta 4b).

### IA fora do sistema (CSV)
- **D-03:** O sistema NAO chama IA. Exporta um CSV modelo e importa o CSV preenchido, no mesmo padrao do CSV da
  proposta (Fase 58: `apps/frontend/src/app/propostas/_shared/importar-csv.ts`, separador `;`, UTF-8 com BOM e
  fallback Windows-1252, limites de linhas/caracteres, mensagens de erro por linha).
- **D-04:** O CSV exportado traz instrucoes/exemplo para a IA externa (como o CSV da proposta, D-18/D-19 da Fase 58)
  e identificadores estaveis por linha (item da cotacao e fornecedor) para a importacao casar sem ambiguidade.
- **D-05:** Concorrentes/sites (Kalunga, Mercado Livre, Amazon etc.) tambem por CSV preenchido por IA externa;
  sem scraping e sem API. Servem so de referencia para o preco de venda.
- **D-06:** Toda importacao gera uma tabela item x fornecedor para REVISAO antes de valer (operador corrige/descarta).

### Itens e produtos
- **D-07:** Cada item da cotacao e associado ao produto do Athos como na proposta (busca no Athos como atalho;
  item avulso permitido; nome editavel so na cotacao, nunca altera o Athos).

### Ultimo preco pago (resposta 1c)
- **D-08:** Mostrar ao lado de cada item o ultimo preco pago e de qual fornecedor, combinando as DUAS fontes e
  exibindo o MAIS RECENTE:
  - custo/compras do Athos (leitura);
  - notas de compra NF-e importadas da SEFAZ (`NotaEntrada` tipo `nfe`, origem `sefaz`, XML completo; papelaria ja
    tem 112 notas de 61 fornecedores, ultimos 90 dias) - preco unitario por item do XML.
- **D-09:** Alerta quando o preco cotado vier mais caro que o ultimo pago.
- **D-10:** Casamento item do XML -> produto do Athos: pelo codigo de barras (cEAN/cEANTrib) e/ou pela associacao ja
  feita na cotacao; o pesquisador define a estrategia e o que fazer quando nao casa.

### Fornecedores (respostas 2b e 3c)
- **D-11:** Cadastro de fornecedor: puxa do cadastro de fornecedor do Athos e completa no sistema (WhatsApp,
  e-mail, observacoes) sem alterar o Athos. Fornecedor que so existe nas notas da SEFAZ (CNPJ/nome) pode ser
  completado no sistema tambem.
- **D-12:** Sugestao de fornecedores: o sistema sugere quem ja vendeu aquele item (pelas notas de compra e pelo
  historico do Athos); o operador confirma/edita a lista antes de enviar.

### Envio e pedido
- **D-13:** Envio da cotacao a cada fornecedor pelo Chatwoot (WhatsApp) e/ou e-mail, com a lista de itens
  (e o CSV/planilha anexo quando fizer sentido).
- **D-14:** Comparacao item a item: total por fornecedor e compra otimizada (mais barato por item).
- **D-15:** Gera pedido de compra (PDF e/ou mensagem) por fornecedor vencedor, enviado pelo mesmo canal.
  NAO lanca nada no Athos.

### Decisoes da rodada 4 (2026-12-08, apos a pesquisa)
- **D-16 (1b):** WhatsApp para fornecedores por uma caixa de entrada SEPARADA no Chatwoot (fora da allowlist das
  automacoes de cliente). O id da caixa vem do ambiente por loja (ex.: `COTACAO_CHATWOOT_INBOX_ID`); sem ele, o envio
  por WhatsApp fica desabilitado com mensagem clara. Os inboxes de WhatsApp existentes sao `Channel::Api` (ponte
  externa, nao a API oficial da Meta): nao ha template a aprovar.
- **D-17 (2):** O fornecedor recebe a mensagem com:
  - **link publico sem cadastro** (token aleatorio longo, como a pesquisa publica `/pesquisa/[token]`): ele abre,
    digita preco unitario (e opcionalmente prazo/observacao) por item e envia; pode reabrir e corrigir ate a cotacao
    ser fechada ou o link expirar; resposta entra direto na tabela de revisao (D-06) marcada como "pelo link";
  - **planilha Excel (.xlsx)** com os itens para preencher, que tambem pode ser importada de volta (alem do CSV para
    IA externa, D-03). Nova dependencia permitida para ler/gerar .xlsx (ex.: `exceljs`), com limites de tamanho/linhas.
- **D-18 (3a):** Pedido de compra so com itens, quantidades, precos e dados da loja (sem condicao de pagamento/prazo).
- **D-19 (4b):** E-mail das cotacoes sai da conta **comercial@** (papelaria), com credenciais proprias no ambiente
  (ex.: `COTACAO_SMTP_*`, separadas das `SMTP_*` da cobranca); sem elas, o envio por e-mail fica desabilitado com
  mensagem clara. Box usa as variaveis da propria stack.

### Respondido pelo orquestrador (pesquisa, perguntas 3/4/5/8/10)
- **D-20:** Papelaria: 112 NF-e de compra, todas com XML completo. Box tem Athos proprio; sem certificado A1 ainda,
  entao no Box o ultimo preco vem so do Athos ate o certificado existir (degradacao silenciosa por fonte vazia).
- **D-21:** "Mais recente" = maior data de emissao entre as duas fontes; empate -> vale a NF-e.
- **D-22:** Alerta quando o preco cotado for estritamente maior que o ultimo pago, sem tolerancia.
- **D-23:** Numeracao propria: cotacao `C-0001`, pedido de compra `PC-0001`.

### Claude's Discretion
- Modelo de dados (cotacao, itens, fornecedores, respostas, precos de referencia), telas e navegacao no padrao
  `AdminShell`/`pa-*` da Fase 58, numeracao propria da cotacao, layout do PDF do pedido via `pdf-templates`.
</decisions>

<canonical_refs>
## Canonical References
- `memory/project_fase61_cotacao_precos.md` - decisoes da conversa.
- `memory/project_proposta_atacado_orgao_publico.md` - padrao da proposta (itens avulsos, busca Athos, PDF).
- `.planning/phases/58-*/58-CONTEXT.md` - CSV da proposta (D-18/D-19) e padrao visual.
- `.planning/phases/60-*/` - `NotaEntrada`, distribuicao NF-e (XML completo das compras).
- `memory/athos_postgres_9_0_5.md` - Athos PG 9.0.5, leitura; nunca escrever no Athos de producao.
</canonical_refs>
