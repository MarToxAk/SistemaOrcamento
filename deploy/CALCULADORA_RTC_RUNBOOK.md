# Calculadora do Simples Nacional (IBS/CBS): empacotamento, rede e atualização

Este roteiro é só documentação. Nada dele é executado pelo sistema, e a implantação depende de
autorização do dono. Sem `CALCULADORA_RTC_URL` a conferência fica desligada e o restante da API de
produtos funciona como antes.

Os valores entre `<...>` são seus: diretórios, nomes de container, redes, alias e chaves.

## 1. Versões fixadas

A calculadora do Simples não tem dados próprios: o banco SQLite é gerado pelos scripts do
repositório do regime regular. **Os dois commits só mudam juntos.**

| Repositório (github.com/ReceitaFederal) | Commit | Versão |
|---|---|---|
| `calculadora-rtc-simples-nacional` | `ad83b06e2672c45636124e3115974dcf5b39d3be` | 1.0.3 |
| `calculadora-rtc-regime-regular` | `ff5ac61d7cc3a6f74165a77c855739b4d454ae28` | 1.8.0, banco V0078 |

Licença MIT, Java 25, sem imagem Docker oficial e sem arquivo compose.

## 2. Gerar o banco e o JAR

Em uma máquina de build, fora dos containers do sistema. Precisa de internet para o Maven. A
imagem do Maven com Java 25 dispensa instalar Java e o Maven Wrapper (o repositório não traz o
JAR do wrapper). Confirme a tag antes de usar.

```bash
cd <DIR_BUILD>
git clone https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional.git simples
git clone https://github.com/ReceitaFederal/calculadora-rtc-regime-regular.git regular
git -C simples checkout ad83b06e2672c45636124e3115974dcf5b39d3be
git -C regular checkout ff5ac61d7cc3a6f74165a77c855739b4d454ae28

cp -r regular/flyway simples/flyway
cd simples
mkdir -p calculadora/db

docker run --rm -v "$PWD":/src -w /src maven:3.9-eclipse-temurin-25 \
  mvn --batch-mode --errors flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf
ls -lh calculadora/db/calculadora-pro.db

docker run --rm -v "$PWD":/src -w /src maven:3.9-eclipse-temurin-25 \
  mvn --batch-mode --errors clean package
ls -lh target/api-simples-nacional.jar
```

O `clean package` roda os testes, que usam o banco gerado. Os testes da versão 1.0.3 foram
ajustados até a **V0077** e o banco fixado é o **V0078**: se algum falhar, leia a falha antes de
decidir usar `-DskipTests`.

## 3. Imagem e execução

Crie `<DIR_BUILD>/simples/Dockerfile.runtime`:

```dockerfile
FROM eclipse-temurin:25-jre
WORKDIR /app
COPY target/api-simples-nacional.jar app.jar
COPY calculadora/db/calculadora-pro.db calculadora/db/calculadora-pro.db
USER 10001
# -XX:-UseBASE64Intrinsics: mitigação publicada pelo projeto na versão 1.0.1
ENTRYPOINT ["java", "-XX:-UseBASE64Intrinsics", "-Dspring.profiles.active=offline", "-jar", "app.jar"]
```

```bash
docker build -f Dockerfile.runtime -t <IMAGEM>:1.0.3-v0078 .
docker run -d --name <CONTAINER_CALCULADORA> --restart unless-stopped --memory 1g \
  -p 127.0.0.1:<PORTA_LOCAL>:8082 <IMAGEM>:1.0.3-v0078
```

A calculadora **não tem autenticação**. Nunca publique a porta 8082 (API) nem a 9103 (métricas)
em interface pública ou no Nginx. A publicação acima é só em `127.0.0.1`, para o teste do host.

## 4. Rede

Cada backend precisa alcançar a calculadora pela rede Docker da própria stack. Publicação em
`127.0.0.1` do host não é visível de dentro dos containers.

```bash
docker network connect --alias <ALIAS_CALCULADORA> <REDE_PAPELARIA> <CONTAINER_CALCULADORA>
docker network connect --alias <ALIAS_CALCULADORA> <REDE_BOX> <CONTAINER_CALCULADORA>
```

O backend da papelaria compartilha o namespace de rede do container do Tailscale, e o do Box usa
a rede própria. Confira a resolução do nome com uma requisição **de dentro de cada backend**:

```bash
docker exec <CONTAINER_BACKEND> node -e \
  "fetch('http://<ALIAS_CALCULADORA>:8082/api/versao').then(r=>r.text()).then(console.log)"
```

Refaça o `network connect` sempre que o container da calculadora ou a rede de uma stack forem
recriados, e repita o teste depois de cada redeploy.

Depois, nas variáveis de **cada stack** (papelaria e Box) e com redeploy das duas:

```
CALCULADORA_RTC_URL=http://<ALIAS_CALCULADORA>:8082/api
CALCULADORA_RTC_APP_KEY=<chave nova desta loja>
```

Gere uma chave por loja com `openssl rand -hex 32`. Ela precisa ser diferente de
`INTERNAL_API_KEY`, `ADMIN_API_KEY` e `ATHOS_API_TOKEN` (se repetir, o sistema recusa tudo) e só pode ser entregue
ao aplicativo de cadastro de produtos e ao MCP. Nunca grave a chave no repositório.

## 5. Teste de fumaça

Use só dados inventados. As alíquotas abaixo **não são reais**.

Direto na calculadora, no host:

```bash
BASE=http://127.0.0.1:<PORTA_LOCAL>/api
curl -s $BASE/versao
curl -s $BASE/versao/status   # leia somente dbAtualizada

curl -s $BASE/calculadora/observabilidade/simples-nacional/nao-assistido \
  -H 'content-type: application/json' -d '{
    "id": "teste", "versao": "3.0.0", "data": "2027-01-02", "tpDoc": "65", "CRT": "1",
    "aliquotasEfetivas": { "anexoI": { "pIBSSN": "0.11", "pCBSSN": "0.22" } },
    "itens": [{ "numero": 1, "cAtivSN": "01", "cClassTrib": "000001",
                "baseCalculo": "10.00", "valorImpostoSeletivo": "0.00" }]
  }'
```

Esperado: `estadoItem` igual a `CALCULADO`. Repetindo com `"cClassTrib": "999999"`, esperado
`INCONSISTENCIA_ENTRADA`.

`/versao/status` compara a versão da aplicação com a do regime regular, por isso
`aplicacaoAtualizada` não serve aqui. Ele consulta o serviço oficial e precisa de saída para a
internet.

Depois pelo backend de cada loja:

```bash
curl -s -i <URL_BACKEND>/api/athos/produtos/conferencia-ibscbs \
  -H 'content-type: application/json' \
  -H 'x-internal-api-key: <CHAVE_INTERNA>' \
  -H 'x-calculadora-api-key: <CHAVE_DA_CALCULADORA>' \
  -d '{
    "data": "2027-01-02", "tpDoc": "65", "cAtivSN": "01", "cclasstribibscbs": "000001",
    "baseCalculo": "10.00",
    "aliquotasEfetivas": { "anexoI": { "pIBSSN": "0.11", "pCBSSN": "0.22" } }
  }'
```

Esperado: 200 com `resultado` igual a `conferido`; com `999999`, 422 com `reprovado`; sem a chave
dedicada, 401.

## 6. Atualização e volta atrás

A base muda com frequência e inclui datas de vigência: atualize antes do uso real e sempre que
`dbAtualizada` vier `false`.

1. Troque os **dois** commits da seção 1 juntos e refaça as seções 2 e 3 com uma tag nova.
2. Suba o container novo em outra porta local e faça o teste de fumaça direto.
3. Troque o container, refaça a rede (seção 4) e teste pelo backend das duas lojas.
4. Mantenha a imagem anterior até o teste passar, para voltar se preciso.

Para desligar a conferência: esvazie `CALCULADORA_RTC_URL` nas duas stacks e faça o redeploy. O
endpoint passa a responder 503 `nao_conferido` e o cadastro de produtos continua funcionando.

## 7. Contrato do aplicativo de cadastro

O Swagger não é publicado em produção, então este resumo é a referência.

`POST /api/athos/produtos/conferencia-ibscbs`, com os dois cabeçalhos: `x-internal-api-key` e
`x-calculadora-api-key`.

| Campo | Obrigatório | Formato |
|---|---|---|
| `data` | sim | `AAAA-MM-DD` |
| `tpDoc` | sim | `"55"` (NF-e) ou `"65"` (NFC-e) |
| `cAtivSN` | sim | 1 ou 2 dígitos, sem padrão (definido com o contador) |
| `cclasstribibscbs` | sim | 6 dígitos |
| `ncm` | não | 8 dígitos |
| `baseCalculo` | sim | texto com ponto decimal, até 2 casas |
| `aliquotasEfetivas` | sim | `anexoI` e/ou `anexoII`, cada um com `pIBSSN` e `pCBSSN` em texto |

| Status | Significado |
|---|---|
| 200 | `conferido`: a classificação passou |
| 400 | requisição fora do formato: não conferido |
| 401 | chave ausente ou inválida: não conferido |
| 422 | a calculadora respondeu sem aprovar: `reprovado`, ou `nao_conferido` (caso não implementado) |
| 429 | mais de 60 requisições por minuto: não conferido |
| 503 | sem resposta utilizável ou conferência desligada: `nao_conferido` |

Regras:

- Nunca trate uma classificação como conferida sem um 200.
- Confira antes de gravar o produto. O `POST`/`PATCH athos/produtos` não exige a conferência: a
  ordem é responsabilidade do aplicativo.
- A conferência vale para `cclasstribibscbs` com a atividade, a data e o modelo informados. Os
  campos de `camposNaoConferidos` continuam sem conferência, inclusive `cstibscbs`.
- O NCM não é comprovado (`ncmConferido` é sempre `false`): a calculadora aprova classes sem lista
  de NCM mesmo com um NCM inexistente.
- Não grave as alíquotas do cálculo em `ibsaliquota`/`cbsaliquota` sem confirmação do contador.
- Só mercadorias (anexos I e II). Serviços não são cobertos.
