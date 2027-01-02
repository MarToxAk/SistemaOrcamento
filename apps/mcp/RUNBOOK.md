# MCP das duas lojas: instalação, conexão e volta atrás

Um único servidor MCP atende a papelaria e a Box, para Claude e ChatGPT. Ele roda ao lado do MCP atual, em outro
endereço. Nada aqui desliga ou altera o MCP atual antes da etapa 7.

Nenhuma etapa deste roteiro foi executada ainda. Publicar o endereço, criar o login e subir o contêiner dependem de
autorização.

## 1. O que é preciso ter antes

- Um provedor de login com OAuth 2.1 (código de autorização com PKCE). Ainda não foi escolhido. Ele precisa:
  - assinar tokens de acesso em formato JWT com chave pública (RS, PS, ES ou EdDSA) e publicar as chaves (jwks_uri);
  - colocar o endereço público do MCP no campo `aud` do token de acesso (parâmetro `resource`, às vezes chamado de API
    ou audience no painel);
  - publicar os metadados do servidor de autorização, com PKCE S256;
  - aceitar os clientes Claude e ChatGPT, de preferência um cliente cadastrado para cada um, sem cadastro aberto.
- Um endereço HTTPS novo para o MCP, diferente do atual.
- As chaves de cada loja, retiradas da configuração do backend daquela loja.

## 2. Variáveis

A lista está em `.env.example`. Guarde o arquivo preenchido fora do repositório, com leitura só para o administrador.

| Variável | O que é |
|---|---|
| `MCP_ENDERECO_PUBLICO` | Endereço público completo, com caminho e sem barra no fim. Precisa ser igual ao `aud` do token |
| `MCP_EMISSOR` | Igual ao campo `iss` do token, inclusive a barra final, se houver |
| `MCP_JWKS_URL` | Endereço das chaves públicas do provedor |
| `MCP_USUARIOS_PERMITIDOS` | Pessoas que podem entrar. Vazio: ninguém entra |
| `MCP_CLAIM_USUARIO` | Campo do token com a pessoa. Vazio: `sub`. Com `email`, o token precisa trazer `email_verified` |
| `MCP_ESCOPOS` | Opcional: escopos exigidos |
| `MCP_REGISTRO` | Opcional: arquivo do registro de alterações |
| `MCP_PAPELARIA_*`, `MCP_BOX_*` | Nome, endereço da API e chaves de cada loja |

O servidor não inicia se faltar uma variável obrigatória, se um endereço não for https ou se as duas lojas tiverem o
mesmo endereço. A chave da calculadora é opcional e deve ser exclusiva: não repita a interna, a de admin nem a do Athos.

## 3. Login

1. No provedor, cadastre a API (recurso) com o endereço público do MCP.
2. Cadastre um cliente para o Claude e outro para o ChatGPT, com PKCE. Copie o endereço de retorno (redirect URI) da
   página oficial de cada um no dia da configuração, porque pode mudar:
   - Claude: https://claude.com/docs/connectors/building/authentication
   - ChatGPT: https://developers.openai.com/apps-sdk/build/auth
3. Deixe o cadastro aberto de clientes desligado, se o provedor permitir.
4. Anote o identificador de cada pessoa autorizada (o `sub` ou o e-mail verificado) e preencha `MCP_USUARIOS_PERMITIDOS`.

## 4. Subir ao lado do atual

1. Construa a imagem a partir de `apps/mcp`, com um nome próprio, sem reaproveitar o do MCP atual.
2. Crie um volume próprio para `/dados`, gravável pelo usuário `nobody`. Sem ele, as consultas funcionam e toda
   alteração é recusada.
3. Suba um único contêiner, com um único processo, na porta 8000, ligado só ao proxy. Os códigos de confirmação ficam na
   memória: ao reiniciar, as prévias abertas deixam de valer.
4. No proxy, publique o endereço novo com HTTPS. Encaminhe também `/.well-known/oauth-protected-resource` (com o
   caminho do MCP no fim), que o Claude e o ChatGPT leem para achar o login. Não registre o cabeçalho `Authorization`.
5. Opcional: aceitar no proxy só os endereços de saída publicados pela Anthropic e pela OpenAI. Isso bloqueia o Claude
   Code usado em um computador, que se conecta direto da rede local.

## 5. Conectar

**Claude:** Configurações, Conectores, adicionar conector personalizado. Informe o endereço público e, nas opções
avançadas, o cliente cadastrado na etapa 3. Entre com a sua conta.

**ChatGPT:** ative o modo de desenvolvedor, se o plano permitir, e crie o conector com o endereço público, autenticação
OAuth e o cliente cadastrado. Guia: https://developers.openai.com/api/docs/guides/developer-mode. Depois de qualquer
mudança nas ferramentas deste servidor, use a opção de atualizar o conector no ChatGPT; ele guarda a lista antiga.

Nos dois, mantenha a aprovação manual das ferramentas que alteram dados. Não marque "sempre permitir" nelas.

## 6. Teste antes de trocar

Nos dois clientes, um de cada vez:

1. Sem login, o endereço responde 401.
2. Uma conta fora da lista não entra.
3. Com login, aparecem as ferramentas e todas pedem a loja.
4. Uma consulta em cada loja, por exemplo um produto conhecido. O nome da loja precisa aparecer na resposta.
5. Uma prévia de alteração sem confirmar. O registro de alterações continua vazio e o produto não muda.
6. Uma alteração real pequena e combinada, confirmada, em uma loja só, de preferência a papelaria. Confira o registro.

Não verificado até agora: qual provedor funciona nos dois clientes, se o plano do ChatGPT aceita ferramentas de
alteração, o uso pelo celular e o Claude Code com cliente cadastrado.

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
