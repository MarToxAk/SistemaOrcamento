-- Athos do BOX: permissoes minimas para o sistema lancar sozinho no caixa a venda do PIX.
-- Rodar UMA vez, como administrador, no banco "athos" do Box. NAO rodar no Athos da papelaria.
-- Pode ser repetido sem problema.
BEGIN;

GRANT INSERT ON venda, venda_item, forma_pagamento_venda, recebimento_cartao, relacao_orcamento_venda TO usuario_leitura;

-- O gatilho tg_alterarpiscofins atualiza estas colunas do item recem-inserido.
GRANT UPDATE (aliquotapis, aliquotacofins, valorpis, valorcofins) ON venda_item TO usuario_leitura;
GRANT UPDATE (statusorcamento) ON orcamento TO usuario_leitura;
GRANT UPDATE (senha) ON senha_pdv TO usuario_leitura;

GRANT USAGE ON SEQUENCE
  venda_idvenda_seq,
  venda_item_iditemvenda_seq,
  forma_pagamento_venda_idformapagamentovenda_seq,
  recebimento_cartao_idrecebimentocartao_seq,
  relacao_orcamento_venda_idrelataocaorcamentovenda_seq
TO usuario_leitura;

COMMIT;

-- Para desfazer: os mesmos comandos com REVOKE ... FROM usuario_leitura.
