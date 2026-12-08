/**
 * Template Handlebars do PDF do pedido de compra (Fase 61, plano 61-19, D-15 e D-18).
 *
 * Fonte propria do codigo (nao usa a tabela pdf-templates nem o enum PdfTemplateFamilia). Documento A4
 * autocontido: CSS inline, sem script, sem link e sem recurso externo; o logo chega como data URI. Todo valor
 * (moeda, quantidade, data, documento) chega formatado por montarContextoPedido: aqui so se imprime. Nenhum
 * helper nem partial: o render usa knownHelpersOnly. O pedido leva somente dados da loja, identificacao do
 * fornecedor, itens, quantidades, precos e totais.
 */
export const PEDIDO_COMPRA_TEMPLATE = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>Pedido de compra {{numero}} - {{loja.nome}}</title>
<style>
  @page { size: A4; }
  :root {
    --accent:#0e6d73;
    --ink:#222222;
    --ink-soft:#555555;
    --ink-faint:#777777;
    --line:#cccccc;
    --line-soft:#e5e5e5;
    --wash:#f5f5f5;
  }
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  html,body{margin:0;padding:0;font-family:'Liberation Sans',Arial,Helvetica,sans-serif;color:var(--ink);background:#fff;font-size:9.5pt;line-height:1.45}
  .num{font-variant-numeric:tabular-nums}
  .head{display:flex;gap:14px;align-items:flex-start;padding-bottom:10px;border-bottom:1.5px solid var(--accent);margin-bottom:14px}
  .head__logo{width:64px;height:64px;object-fit:contain}
  .head__co{flex:1}
  .head__co h1{margin:0 0 3px;font-size:13pt;font-weight:700;line-height:1.2}
  .head__co p{margin:0;font-size:8.5pt;color:var(--ink-soft)}
  .title{display:flex;justify-content:space-between;align-items:baseline;margin:0 0 12px}
  .title h2{margin:0;font-size:14pt;letter-spacing:.06em;color:var(--accent);font-weight:700;text-transform:uppercase}
  .title__meta{font-size:9pt;color:var(--ink-soft);text-align:right}
  .title__meta b{color:var(--ink)}
  .block{margin:0 0 12px;page-break-inside:avoid}
  .block h3{margin:0 0 5px;padding-bottom:2px;font-size:9pt;text-transform:uppercase;letter-spacing:.08em;color:var(--accent);border-bottom:1px solid var(--line)}
  .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:4px 14px}
  .field small{display:block;font-size:7.5pt;text-transform:uppercase;letter-spacing:.05em;color:var(--ink-faint)}
  .field span{display:block;word-break:break-word}
  table.itens{width:100%;border-collapse:collapse;margin:0 0 6px}
  table.itens thead{display:table-header-group}
  table.itens th{white-space:nowrap;padding:5px 6px;font-size:8pt;text-transform:uppercase;letter-spacing:.04em;text-align:left;color:var(--ink);border-top:1px solid var(--ink);border-bottom:1px solid var(--ink);background:var(--wash)}
  table.itens td{padding:5px 6px;vertical-align:top;border-bottom:1px solid var(--line-soft);word-break:break-word}
  table.itens tr{page-break-inside:avoid}
  table.itens .r{text-align:right}
  table.itens .c{text-align:center}
  .col-seq{width:7%}
  .col-un{width:8%}
  .col-qtd{width:11%}
  .col-vu{width:18%}
  .col-tot{width:15%}
  .total{display:flex;justify-content:flex-end;margin:0 0 14px;page-break-inside:avoid}
  .total__box{min-width:210px;padding:6px 10px;border-top:1.5px solid var(--accent);display:flex;justify-content:space-between;gap:24px;font-size:11pt;font-weight:700}
</style>
</head>
<body>
  <div class="head">
    {{#if loja.logoDataUri}}<img class="head__logo" src="{{loja.logoDataUri}}" alt="">{{/if}}
    <div class="head__co">
      <h1>{{loja.nome}}</h1>
      {{#if loja.cnpj}}<p>CNPJ {{loja.cnpj}}</p>{{/if}}
      {{#if loja.endereco}}<p>{{loja.endereco}}</p>{{/if}}
      {{#if loja.telefones}}<p>{{loja.telefones}}</p>{{/if}}
      {{#if loja.email}}<p>{{loja.email}}</p>{{/if}}
    </div>
  </div>

  <div class="title">
    <h2>Pedido de compra</h2>
    <div class="title__meta">
      <div>Pedido nº <b class="num">{{numero}}</b></div>
      <div>Emitido em <b class="num">{{data}}</b></div>
    </div>
  </div>

  <div class="block">
    <h3>Fornecedor</h3>
    <div class="grid">
      <div class="field"><small>Nome</small><span>{{fornecedor.nome}}</span></div>
      {{#if fornecedor.documento}}<div class="field"><small>{{fornecedor.rotuloDocumento}}</small><span class="num">{{fornecedor.documento}}</span></div>{{/if}}
      <div class="field"><small>Referência</small><span class="num">Cotação {{cotacaoReferencia}}</span></div>
    </div>
  </div>

  <table class="itens">
    <thead>
      <tr>
        <th class="col-seq">Item</th>
        <th>Descrição</th>
        <th class="col-un c">Un.</th>
        <th class="col-qtd r">Qtd.</th>
        <th class="col-vu r">Preço unitário</th>
        <th class="col-tot r">Total</th>
      </tr>
    </thead>
    <tbody>
      {{#each itens}}
      <tr>
        <td class="num">{{sequencia}}</td>
        <td>{{nome}}</td>
        <td class="c">{{unidade}}</td>
        <td class="r num">{{quantidade}}</td>
        <td class="r num">{{precoUnitario}}</td>
        <td class="r num">{{total}}</td>
      </tr>
      {{/each}}
    </tbody>
  </table>

  <div class="total"><div class="total__box"><span>Total geral</span><span class="num">{{totalGeral}}</span></div></div>
</body>
</html>
`;
