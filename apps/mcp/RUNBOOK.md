# MCP das duas lojas: instalação, conexão e volta atrás

Um único servidor MCP atende a papelaria e a Box, para Claude e ChatGPT. Ele roda ao lado do MCP atual, em outro
endereço. Nada aqui desliga ou altera o MCP atual antes da etapa 7.

Nenhuma etapa deste roteiro foi executada ainda. Publicar o endereço, criar o login e subir o contêiner dependem de
autorização.

## 1. O que é preciso ter antes

- Dois endereços novos no domínio, apontando para a VPS: um para o login e outro para o MCP.
- O e-mail de cada pessoa que vai usar.
- As chaves de cada loja, retiradas da configuração do backend daquela loja.

A stack é `deploy/docker-compose.mcp.vps.yml`, separada das lojas. As imagens `orcamento-mcp` e `orcamento-mcp-login`
são montadas pelo GitHub a cada merge no `main`; nada é ligado sozinho.

| Contêiner | O que faz |
|---|---|
| `mcp-porta` | Única entrada. Repassa só o login e o MCP; painel, realm `master` e cadastro de clientes respondem 404 |
| `mcp-login` | Keycloak, com senha e código do aplicativo autenticador sempre exigidos |
| `mcp-login-banco` | Banco do login, sem acesso à internet |
| `mcp-lojas` | O MCP. Um único processo: ao reiniciar, as prévias abertas deixam de valer |
| `mcp-copias` | Cópia diária do banco do login e do registro de alterações, por 14 dias |

## 2. Subir no Portainer

1. Crie uma stack nova com o conteúdo de `deploy/docker-compose.mcp.vps.yml`.
2. Preencha as variáveis de `deploy/stack.mcp.env.example`. Use um segredo novo em cada uma (`openssl rand -hex 32`). Em
   `MCP_IMAGE` e `LOGIN_IMAGE`, prefira a etiqueta `sha-<commit>`. Se faltar uma variável obrigatória, a stack não sobe
   e diz qual é.
3. Se o Portainer responder "denied" ao baixar as imagens, torne os dois pacotes públicos no GitHub (elas não têm
   segredos) ou cadastre o acesso ao `ghcr.io` no Portainer.
4. Faça o deploy. A primeira subida leva cerca de um minuto.
5. No proxy, aponte os dois domínios para `mcp-porta`, porta `8080`, esquema `http`, com certificado e "Force SSL". O
   proxy precisa estar na rede de `PROXY_REDE`. Não registre o cabeçalho `Authorization` nem os parâmetros do endereço.

`LOGIN_SEGREDO_*`, `LOGIN_RETORNO_*` e o domínio do MCP só são lidos pelo login na primeira subida. Depois, mude no
painel. `MCP_USUARIOS_PERMITIDOS` vale a cada novo deploy.

## 3. Painel e pessoas

O painel só atende dentro da VPS. Libere uma vez, e depois entre por túnel:

```bash
docker exec mcp-login /opt/keycloak/bin/preparar-painel.sh   # na VPS, uma vez
ssh -L 8086:127.0.0.1:8086 usuario@vps                       # no seu computador
# abra http://localhost:8086/admin/master/console/
```

1. Entre com o administrador provisório, crie um definitivo no realm `master` (papel `admin`), entre com ele e apague o
   provisório. Ative o aplicativo autenticador também nele.
2. No realm `lojas`, crie cada pessoa com nome, sobrenome, e-mail, "Email verified" ligado e senha temporária. No
   primeiro acesso ela troca a senha e cadastra o aplicativo autenticador.
3. O e-mail precisa estar também em `MCP_USUARIOS_PERMITIDOS`. Sem os dois, a pessoa não entra.

Para tirar alguém: retire o e-mail da variável, faça o deploy e desative a conta no painel. Quem perder o celular: apague
a credencial "OTP" da pessoa; ela cadastra outro no próximo acesso.

A conexão dura até 30 dias sem uso e no máximo 90 dias; depois é preciso entrar de novo.

## 4. Cópia, recuperação e atualização

As cópias ficam no volume `mcp_copias`, na mesma VPS. Leve-as também para fora dela: `docker cp mcp-copias:/copias .`
O contêiner `mcp-copias` aparece como "unhealthy" se passar mais de 26 horas sem uma cópia boa.

Recuperar o login:

```bash
docker stop mcp-login
docker exec mcp-copias ls /copias
docker exec mcp-copias pg_restore --clean --if-exists --single-transaction -h login-banco -U keycloak -d keycloak /copias/ARQUIVO.dump
docker start mcp-login
```

O Keycloak recebe correções de segurança com frequência. Para atualizar: mude a versão nas duas linhas de
`apps/mcp/login/Dockerfile`, faça uma cópia (`docker restart mcp-copias`) e só então o deploy. Voltar de versão exige
recuperar a cópia, porque a versão nova altera o banco.

## 5. Conectar

**Claude:** Configurações, Conectores, adicionar conector personalizado. Informe o endereço público e, nas opções
avançadas, o cliente `claude` e o valor de `LOGIN_SEGREDO_CLAUDE`. Entre com a sua conta.

**ChatGPT:** ative o modo de desenvolvedor, se o plano permitir, e crie o conector com o endereço público, autenticação
OAuth, o cliente `chatgpt` e o valor de `LOGIN_SEGREDO_CHATGPT`. Se a página do conector mostrar um endereço de retorno
diferente do padrão, troque-o no painel, no cliente `chatgpt`. Guia: https://developers.openai.com/api/docs/guides/developer-mode. Depois de
qualquer mudança nas ferramentas deste servidor, use a opção de atualizar o conector no ChatGPT; ele guarda a lista antiga.

Nos dois, mantenha a aprovação manual das ferramentas que alteram dados. Não marque "sempre permitir" nelas.

## 6. Teste antes de trocar

Nos dois clientes, um de cada vez:

1. Sem login, o endereço responde 401.
2. Uma conta fora da lista não entra.
3. Com login, aparecem as ferramentas e todas pedem a loja.
4. Uma consulta em cada loja, por exemplo um produto conhecido. O nome da loja precisa aparecer na resposta.
5. Uma prévia de alteração sem confirmar. O registro de alterações continua vazio e o produto não muda.
6. Uma alteração real pequena e combinada, confirmada, em uma loja só, de preferência a papelaria. Confira o registro.

Testado só com clientes simulados e lojas falsas. Não verificado até agora: o Claude e o ChatGPT reais, se o plano do ChatGPT aceita ferramentas de
alteração, o uso pelo celular e o Claude Code em um computador (o retorno dele, em `localhost`, não está cadastrado).

## 7. Trocar e voltar atrás

- **Trocar:** com o teste aprovado, desligue o conector antigo no Claude e use só o novo. O servidor antigo continua no
  ar.
- **Voltar atrás:** desligue o conector novo e ligue o antigo. Nada mais precisa mudar.
- **Aposentar o antigo:** o servidor com endereço secreto só é removido quando o dono pedir. Ao remover, troque as
  chaves que ele usava, porque ficaram protegidas só pelo endereço.

## 8. Registro de alterações

Arquivo `/dados/alteracoes.jsonl` (ou `MCP_REGISTRO`), uma linha antes de cada gravação (quem, loja, operação, valores
anteriores e enviados) e outra com o desfecho, ligadas pelo campo `id`:

- `ok`: gravou.
- `erro`: a loja recusou, nada foi gravado.
- `desconhecido`: tempo esgotado ou falha. Leia o estado atual na loja antes de qualquer nova tentativa.
- Linha sem desfecho: o servidor parou no meio. Trate como desconhecido.

O arquivo tem dados de clientes e valores. Inclua o volume na cópia de segurança e restrinja a leitura. Ele só cresce:
guarde e recomece quando ficar grande, com o contêiner parado.

## 9. Problemas comuns

| Sintoma | Causa provável |
|---|---|
| 401 depois do login | `aud` diferente do endereço público, emissor com ou sem barra final, token opaco (não JWT) ou pessoa fora da lista |
| 403 | Falta um escopo de `MCP_ESCOPOS` |
| O contêiner não inicia | Variável ausente ou inválida: o nome aparece na última linha do log |
| Toda alteração é recusada por causa do registro | O volume de `/dados` não existe ou não é gravável |
| "não está disponível nesta loja" | O sistema daquela loja está em uma versão sem essa operação |
| IBS/CBS sempre "não conferido" | Calculadora não instalada ou chave dedicada não configurada. É uma conferência opcional |
