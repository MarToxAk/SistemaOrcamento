# Fase 61 - Roteiro de ativacao da cotacao de precos (papelaria e Box)

**Quem executa:** somente o usuario (Diego). Nenhum agente faz deploy, aplica migration, preenche variaveis da stack, cria caixa
no Chatwoot ou escreve no Athos de producao. Segredos (senha do e-mail comercial, token do Chatwoot) sao digitados por voce na
stack do Portainer e **nunca** entram em arquivo do repositorio, chat, issue ou commit. Este documento cita so **nomes** de
variaveis.

**Regras deste roteiro:**

- O modulo nasce **desligado**: com as variaveis de envio vazias o sistema sobe normalmente e so os canais de envio ficam
  indisponiveis (a tela mostra o motivo, citando o nome da variavel que falta, nunca um valor).
- Nenhuma consulta ou escrita direta no banco. A migration roda sozinha no inicio do container do backend (bootstrap existente);
  nao aplique nada a mao no banco de producao.
- URL da API: `https://orcamentoapi.bomcustoilhabela.com.br` primeiro; se nao responder, `http://localhost:4000` (no servidor).
- Stacks: papelaria = `orcamentoapp2`; Box = `orcamento3`. O deploy e manual no Portainer (atualizar a imagem e recriar a stack).

---

## 1. O que o modulo faz e o que ele nunca faz

**Faz:**

- Area **Cotacoes** no admin (`/cotacoes`): monta a cotacao com itens do Athos (busca) e itens avulsos, escolhe fornecedores
  (do Athos ou digitados), abre, recebe respostas, compara e gera pedidos de compra.
- **Respostas** por tres caminhos, sempre com revisao humana antes de valer: CSV/planilha preenchida (inclusive a feita por uma
  IA externa), link publico que o fornecedor abre no celular e digitacao manual. Preco novo entra como **Pendente**; so conta na
  comparacao depois de **Aceita**.
- **Ultimo preco pago** por item: o mais recente entre o historico de compras do Athos e as notas de compra (NF-e) da SEFAZ,
  com alerta quando o preco cotado vem mais alto.
- **Comparacao** item por fornecedor, cobertura e compra otimizada; **pedidos de compra em PDF** por fornecedor vencedor.
- **Envio** da cotacao e do pedido por WhatsApp (caixa dedicada no Chatwoot) e por e-mail (conta comercial@), um fornecedor por
  vez, com confirmacao explicita, intervalo entre envios e no maximo 30 WhatsApps por hora.

**Nunca faz:**

- Nao chama nenhuma IA. O CSV modelo sai do sistema e o CSV preenchido volta; a IA fica do lado de fora.
- **Nao escreve no Athos.** O modulo so le (produtos, compras, fornecedores). O pedido de compra fica no sistema; nao e lancado
  no Athos.
- Nao envia nada sozinho: todo envio e uma acao do admin, com confirmacao, para um fornecedor.
- Nao faz scraping de site de concorrente (precos de concorrentes entram por CSV).

---

## 2. Variaveis da stack, por loja

Cada loja usa as **suas proprias** variaveis (papelaria e Box nao compartilham caixa nem conta de e-mail de cotacao). Todas
comecam **vazias**; vazio = canal desligado.

| Variavel | O que e | Padrao seguro |
|----------|---------|---------------|
| `COTACAO_CHATWOOT_INBOX_ID` | numero (id) da caixa de entrada dedicada a fornecedores no Chatwoot da loja | vazio (WhatsApp desligado) |
| `COTACAO_SMTP_HOST` | servidor SMTP da conta comercial@ | vazio |
| `COTACAO_SMTP_PORT` | porta (465 para TLS implicito) | vazio |
| `COTACAO_SMTP_USER` | endereco da conta comercial@ | vazio |
| `COTACAO_SMTP_PASS` | senha de aplicativo da conta (so na stack) | vazio |
| `COTACAO_SMTP_FROM` | remetente mostrado ao fornecedor, igual ao endereco da conta | vazio |
| `COTACAO_LINK_VALIDADE_DIAS` | validade do link publico do fornecedor, de 1 a 30 dias | `7` |

Regras:

- Os cinco `COTACAO_SMTP_*` sao necessarios **juntos**; faltando qualquer um, o e-mail fica desligado e a tela cita o nome do que
  falta. Sao credenciais **proprias**, separadas das `SMTP_*` da cobranca.
- **A caixa de fornecedores precisa ficar FORA de `CHATWOOT_AUTOMATION_INBOX_IDS`** (o padrao dessa lista e `1,21`). Se o id da
  caixa de cotacao estiver nessa lista, a automacao de clientes (fechamento de conversa e pesquisa de satisfacao) pegaria as
  conversas dos fornecedores; por isso o sistema **recusa o canal** e mostra o motivo. Nao adicione o id novo a essa lista.
- As variaveis do Chatwoot que ja existem na loja (`CHATWOOT_BASE_URL`, `CHATWOOT_ACCOUNT_ID`, `CHATWOOT_API_TOKEN`) continuam
  as mesmas; nada novo e preciso para elas.
- Referencia dos nomes e comentarios: `deploy/stack.env.example` (bloco "Cotacao de precos com fornecedores").

---

## 3. Ordem do deploy

1. Atualizar a imagem do backend e do frontend no Portainer (stack `orcamentoapp2` primeiro; Box depois, quando a papelaria
   estiver conferida). **Deixe as sete variaveis da secao 2 vazias** neste momento.
2. Recriar a stack. A migration `20261208120000_add_cotacoes` (tabelas novas, so aditiva) roda sozinha no inicio do backend.
3. Conferir os logs do backend: nao pode haver `DB_READINESS_FAILED` nem `MIGRATION_DEPLOY_FAILED`.
4. `GET {API}/health` responde ok.
5. Abrir `/cotacoes` (sessao admin) e confirmar que a lista abre vazia.

**Conferencia:** se o passo 3 ou 4 falhar, nao siga; restaure a imagem anterior no Portainer (as tabelas novas ficam, vazias, sem
efeito).

---

## 4. Ordem de ativacao (uma etapa por vez, com conferencia em cada uma)

1. **Canais desligados.** Crie uma cotacao de teste com 2 itens e 1 fornecedor. No estagio **Envio**, os dois cartoes de canal
   aparecem desligados, cada um com o motivo citando o nome da variavel. *Conferir:* nenhum valor aparece na tela.
2. **Fluxo so com Athos.** Busque um produto do Athos, adicione um item avulso, abra a cotacao, baixe o CSV modelo, preencha,
   importe, aceite as respostas e abra **Comparacao**. *Conferir:* o item comprado recentemente mostra o ultimo preco pago com
   fornecedor, data e unidade; um preco mais alto mostra o alerta.
3. **Notas de compra (NF-e).** Somente na papelaria (a Box ainda nao tem certificado). No estagio **Respostas**, clique em
   **Atualizar itens das notas**. *Conferir:* a linha de cobertura mostra quantas notas tem itens do total de notas; **anote
   esses dois numeros** na secao 8. Sem itens de NF-e a tela rotula o ultimo preco como "somente Athos".
4. **Link publico.** Na lista de fornecedores da cotacao (pagina principal da cotacao aberta), use **Gerar link** de um fornecedor e abra no celular. *Conferir:* preencher dois precos, enviar,
   reabrir e corrigir um; no app os precos aparecem em **Respostas** como Pendente, origem "Pelo link"; ao **fechar** a cotacao, a
   pagina do celular passa a mostrar a mensagem de indisponivel.
5. **WhatsApp para o numero da equipe.** Crie a caixa de fornecedores no Chatwoot (secao 5), preencha
   `COTACAO_CHATWOOT_INBOX_ID` na stack e reinicie **so o backend**. *Conferir:* o cartao do WhatsApp fica Ativo. Cadastre como
   fornecedor um numero **da equipe** e envie. O texto com a lista de itens e o link chega na conversa da caixa dedicada, a
   planilha .xlsx chega no WhatsApp, um segundo envio e recusado ate marcar **Reenviar**, e resolver a conversa no Chatwoot nao
   dispara mensagem de fechamento nem de satisfacao ao fornecedor.
6. **E-mail para a caixa da equipe.** Preencha os cinco `COTACAO_SMTP_*` na stack e reinicie so o backend. *Conferir:* o cartao
   do e-mail fica Ativo; enviar a mesma cotacao para um e-mail **da equipe**; chega de comercial@ com o .xlsx anexo.
7. **Pedido de compra.** Em **Comparacao**, gere os pedidos otimizados, abra um PDF (so dados da loja, nome e documento do
   fornecedor, itens, quantidades, precos unitarios e totais; sem condicao de pagamento, entrega ou prazo) e envie para o numero
   e o e-mail da equipe.
8. **Fornecedor real.** So depois de todas as etapas acima, envie para um fornecedor de verdade, um por vez.

---

## 5. Caixa dedicada no Chatwoot

1. Chatwoot -> Configuracoes -> Caixas de entrada -> Adicionar caixa.
2. Tipo **API**, do mesmo tipo da ponte de WhatsApp ja usada com clientes; de um nome claro (por exemplo "Fornecedores - Cotacao").
3. Anote o **numero (id)** da caixa (aparece na URL da caixa).
4. Confirme que esse numero **nao** esta em `CHATWOOT_AUTOMATION_INBOX_IDS`.
5. Coloque o numero em `COTACAO_CHATWOOT_INBOX_ID` **da stack daquela loja**. Cada loja tem a sua caixa.

---

## 6. Como desligar tudo de volta

- **So um canal:** esvazie `COTACAO_CHATWOOT_INBOX_ID` (WhatsApp) ou qualquer um dos `COTACAO_SMTP_*` (e-mail) na stack e reinicie
  o backend. O cartao do canal volta a "desligado" e nenhum envio sai.
- **Link publico:** na lista de fornecedores da cotacao, **Revogar link** em cada fornecedor; cancelar ou fechar a cotacao tambem torna o link indisponivel.
- **Voltar a versao anterior:** restaurar a imagem anterior no Portainer. As tabelas da fase ficam (vazias ou com historico) e nao
  afetam o resto do sistema.
- O historico de envios e respostas fica guardado; esvaziar as variaveis nao apaga nada.

---

## 7. Diferencas da loja Box

- Mesma imagem e mesmo codigo; muda so o ambiente e os dados.
- **Athos proprio** da Box: busca de produtos, ultimo preco e fornecedores vem dele.
- **Sem NF-e ate existir certificado:** nao ha itens de NF-e, entao o ultimo preco vem so do Athos e a tela rotula "somente
  Athos". Nao e erro.
- **Caixa e conta de e-mail proprias:** `COTACAO_CHATWOOT_INBOX_ID` e `COTACAO_SMTP_*` sao preenchidos na stack `orcamento3`, com
  a caixa da Box. Sem eles, os dois canais ficam desligados com o motivo na tela.
- Todo o resto (importar, comparar, pedidos em PDF, link publico) funciona igual a papelaria.

---

## 8. Resultado do teste real

Preenchido depois da rodada de aceite com destinos da equipe (nenhum fornecedor real contatado). Resultado dos tres testes
obrigatorios:

```
UAT COT-08 whatsapp: PENDENTE
UAT COT-08 email: PENDENTE
UAT COT-13 link: PENDENTE
```

Premissas da pesquisa que o teste do WhatsApp confirma:

- **A1:** a conversa na caixa dedicada e criada sem passo manual (comportamento do `source_id` na ponte de WhatsApp tipo API).
- **A9:** o anexo .xlsx e entregue **no lado do WhatsApp** (nao so aparece no Chatwoot).

Se o resultado contradisser A1 ou A9, o caso vira um plano de correcao da fase, nao um ajuste a mao.

**Cobertura de NF-e (pergunta aberta 8 da pesquisa):** notas com itens / total de notas na papelaria: `____ / ____` (anotar apos
"Atualizar itens das notas").

**Verificacoes humanas restantes (fim da fase), todas pendentes:**

1. Ida e volta da planilha: baixar o .xlsx de um fornecedor, preencher (incluindo um preco escrito `1.250`), importar, corrigir e
   importar de novo, aceitar tudo, e clicar em **Atualizar itens das notas** na papelaria. Esperado: a linha do `1.250` e
   apontada com o numero da linha, os precos aceitos contam na comparacao, um item comprado recentemente mostra o ultimo preco
   pago e um preco mais alto mostra o alerta.
2. Pedido em PDF: gerar os pedidos otimizados, abrir um PDF e enviar para o numero e o e-mail da equipe. Esperado: so dados da
   loja, fornecedor, itens, quantidades, precos unitarios e totais; chega pelos dois canais.
3. Perfil Box: na stack `orcamento3`, abrir uma cotacao e os estagios Respostas e Envio. Esperado: ultimo preco "somente
   Athos" quando nao ha NF-e, os dois canais desligados com motivo quando as variaveis `COTACAO_*` estao vazias, e o resto igual.
