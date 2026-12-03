# Phase 60: Recuperar notas emitidas na Receita (NFS-e Nacional ADN e NF-e) - Research

**Researched:** 2026-12-02
**Domain:** NestJS + Prisma (backend), integracoes fiscais (ADN NFS-e Nacional, SEFAZ NFeDistribuicaoDFe), Athos ERP (somente leitura)
**Confidence:** HIGH para o estado atual do codigo (lido nesta sessao); HIGH para as regras do NT 2014.002 (texto lido localmente, copia nao oficial); MEDIUM para o ADN (manual oficial nao lido, apenas medicoes do usuario); LOW para limites de consumo do ADN (fonte nao oficial).

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
(copiado de 60-CONTEXT.md `## Implementation Decisions`)

- **Armazenamento NFS-e prestador:** Mesma tabela NfseEmitida com campo novo `origem` ('sistema' | 'adn'), migration Prisma aditiva com default 'sistema' (resposta 4a) — **Reversibility:** costly — migration de schema em producao.
- Se o tomador nao casar com cliente do Athos, idclienteAthos precisa aceitar ausencia: tornar idclienteAthos opcional OU guardar CPF/CNPJ/nome do tomador em campos novos (planner decide, migration aditiva).
- **Quando buscar:** Botao "Buscar notas na Receita" na pagina de notas + job automatico diario (resposta 5a).
- **Vinculo ao titulo:** Automatico quando houver UMA unica combinacao cliente (CPF/CNPJ do tomador -> cliente Athos) + valor (tolerancia R$2,00) + data proxima; nos demais casos gerar sugestao para o usuario confirmar na interface (resposta 6a).
- **Notas de entrada (tomador + NF-e de compra):**
  - Incluir nesta fase (resposta 7b): NFS-e tomador do ADN e NF-e de compra via NFeDistribuicaoDFe (SEFAZ AN, certificado A1, distNSU, respeitar limite de consultas/erro 656 consumo indevido).
  - Guardar em estrutura propria de notas de entrada (nao misturar com Contas a Receber); exibir em pagina/aba propria com download do XML. Sem lancamento automatico no Contas a Pagar do Athos.

### Decided autonomously
- [Sync] Q: "Cursor" → Selected: "Cursores separados por fonte (ADN e SEFAZ) e releitura inicial desde NSU 0 para o ADN" — estado interno
- [Dedupe] Q: "Duplicidade" → Selected: "Chave de acesso unica; match com NfseEmitida existente por chave ou numeroNfse antes de inserir" — regra interna
- [Job] Q: "Agendamento" → Selected: "Reusar o mecanismo de agendamento ja usado no backend (ex.: @nestjs/schedule se existir), 1x ao dia fora do horario comercial" — troca local

### Claude's Discretion
- Estrutura exata da tabela de notas de entrada e da tela de sugestoes de vinculo.

### Deferred Ideas (OUT OF SCOPE)
- Lancar notas de entrada automaticamente no Contas a Pagar do Athos.

### Phase requirement IDs
Nenhum ID de requisito esta atribuido a Fase 60 em `.planning/REQUIREMENTS.md` (busca feita nesta sessao: nao ha entrada para a fase). O escopo vem do 60-CONTEXT.md.
</user_constraints>

<project_constraints>
## Project Constraints (from CLAUDE.md and memory)

Diretivas extraidas de `/root/SistemaOrcamento/CLAUDE.md`, `memory/*.md` e do CLAUDE.md global. O planner deve checar compliance contra elas.

- **Idioma:** respostas ao usuario em portugues brasileiro; codigo e identificadores em ingles quando for a convencao do projeto. Subagentes reportam em ingles (feedback_agentes_ingles). [CITED: memory/feedback_idioma.md; memory/feedback_agentes_ingles.md]
- **Sem AskUserQuestion:** perguntas ao usuario em lista numerada de texto. [CITED: memory/feedback_askuserquestion.md]
- **Nao modificar codigo sem pedido explicito:** esta fase e pesquisa; o planner/executor so altera codigo quando o usuario pedir "implementar" ou equivalente. [CITED: memory/feedback_nao_mexer_codigo.md]
- **Athos de producao e somente leitura nesta fase:** nunca escrever dados de teste em 192.168.33.198 (o usuario_leitura tem INSERT em `orcamento`). Testes de escrita so no clone `athos-teste` (Docker, 127.0.0.1:5440, PG14). [CITED: memory/athos_postgres_9_0_5.md; 60-CONTEXT.md "Constraints"]
- **Athos roda PostgreSQL 9.0.5:** SQL novo contra o Athos deve ser compativel com 9.0 (sem `pg_sequence_last_value`, usar `pg_catalog`; validar no clone). [CITED: memory/athos_postgres_9_0_5.md]
- **Tolerancia de cruzamento:** R$2,00 de diferenca por juros; a mesma tolerancia vale para o vinculo NFS-e x titulo. [CITED: CLAUDE.md global, "Cruzamento extrato x Athos"; 60-CONTEXT.md]
- **Nao imprimir segredos:** PEMs do certificado A1 (NFSE_NACIONAL_CERT_PEM / NFSE_NACIONAL_KEY_PEM), DATABASE_URL e tokens nunca devem aparecer em logs, respostas ou relatorios.
- **Nfse-node e ESM:** import sempre dinamico (`await import("nfse-node/cliente")`). [VERIFIED: apps/backend/src/modules/integrations/nfse/nfse-nacional-distribuicao.service.ts:46]
- **Nada de commit nesta pesquisa:** o RESEARCH.md fica no working tree; o commit so acontece quando o usuario pedir.
</project_constraints>

## Summary

A Fase 60 traz para o sistema tres grupos de notas que hoje so existem no portal da Receita: (1) NFS-e em que a empresa e PRESTADORA (inclusive as emitidas fora do sistema, no portal Emissor Nacional), (2) NFS-e em que a empresa e TOMADORA, (3) NF-e de entrada (compras) destinadas ao CNPJ. Os dados medidos pelo usuario em 2026-12-02 (60-CONTEXT.md, nao re-executados nesta sessao) mostram que o ADN responde normalmente: 7 lotes, 314 documentos (302 NFS-e + 12 EVENTO), 225 NFS-e como prestador, terminando com `404 E2220`.

O codigo atual nao serve para isso e precisa ser substituido na parte de cursor. `NfseNacionalDistribuicaoService.sincronizar()` avanca o cursor `NfseDfeSync.ultimoNsu` mesmo quando descarta o documento (linha 111: `if (!nNFSe || emitCnpj !== alvoCnpj) {`), e so atualiza linhas ja existentes (`updateMany` na linha 118). Resultado: notas emitidas fora do sistema nunca entram. A correcao exige uma releitura desde NSU 0 com cursor proprio, nao o `id=1` atual.

Pontos novos que a pesquisa encontrou e que mudam o plano:

1. **NF-e de entrada: janela de 90 dias.** RESOLVED: 1a automatic ciencia, behind flag (CONTEXT SEFAZ decisions). O NT 2014.002 diz que documentos "estarão disponíveis para distribuição por até 90 dias após sua recepção pelo Ambiente Nacional" (texto lido localmente; o campo `ultNSU` da mesma NT fala em "no máximo nos últimos 3 meses" para NSU 0). Notas de compra mais antigas que isso nao podem ser recuperadas pela distribuicao. Isso limita a promessa "recuperar" da fase para NF-e.
2. **NF-e: resumo primeiro, XML completo depois da manifestacao.** RESOLVED: 2b flag NFE_DISTRIBUICAO_ATIVA default false (CONTEXT). Sem uma manifestacao do destinatario ("Ciencia da Operacao", "Operacao nao Realizada" ou "Confirmacao de Operacao"), a SEFAZ devolve apenas o resumo (resNFe). Obter o XML completo (procNFe) exige um evento de manifestacao, que e uma escrita na SEFAZ em nome da empresa. Decisao do usuario (ver Open Questions).
3. **NF-e: consumo indevido (cStat 656) bloqueia o CNPJ por 1 hora.** RESOLVED: 3a 90-day limit accepted (CONTEXT). Consultar de novo depois de cStat 137 (nenhum documento) dentro de 1 hora gera 656. Qualquer outro consumidor do mesmo CNPJ (Athos, contador) com sequencia de NSU diferente tambem causa bloqueio. Precisa de cursor persistido e de trava.
4. **A biblioteca nfse-node nao tem NF-e.** RESOLVED: first ADN document NSU 1 dated 2025-11-21 (CONTEXT [ADN]). Nao existe lib Node mantida para NFeDistribuicaoDFe; os pacotes encontrados sao SUS por baixo download (ver Package Legitimacy Audit). A chamada SOAP com mTLS deve ser feita com `node:https` + `axios` (ja dependencias).
5. **O bug do DANFSe (UTC) esta na biblioteca, nao no XML.** RESOLVED: cert CN matches 62391927000157, valid to 2027-07-31 (CONTEXT [Cert]). `formatadores.js` fixa `timeZone: 'UTC'` na renderizacao de data/hora. A correcao viavel e no nosso wrapper: deslocar as duas datas de emissao em -3 h antes de chamar `desenharDanfse`.
6. **`nfse-node` expoe `listarEventos(chave)` e `baixarDfe(nsu, {cnpjConsulta, lote})`** RESOLVED: AVC open, VEN overdue (CONTEXT [Athos]). e o proprio d.ts recomenda usar `resultado.ultimoNsu` em vez do maior NSU do lote. O codigo atual ignora esse campo.
7. **Cancelamento nao tem coluna no NfseEmitida.** RESOLVED: fix in wrapper (CONTEXT [DANFSe]). O modelo nao tem campo de situacao; o unico caminho atual de "cancelar" e o `DELETE` (`cancelarNfseEmitida` faz `tx.nfseEmitida.delete`). O EVENTO de cancelamento precisa de coluna nova (`canceladaEm`), nao de delete.

**Primary recommendation:** (a) estender NfseEmitida de forma aditiva (`origem`, `canceladaEm`, `tomadorDocumento`, `tomadorNome`, `idclienteAthos` opcional); (b) criar um importador ADN com cursor proprio `adn-nfse` iniciando em 0 e classificacao por documento (prestador, tomador, evento); (c) criar a tabela `NotaEntrada` e o cursor `sefaz-nfe` com cliente SOAP proprio, respeitando as esperas de 1 hora persistidas; (d) reusar `@Cron` com `timeZone: "America/Sao_Paulo"` e um botao manual que compartilha a mesma trava; (e) so implementar a manifestacao depois de decisao explicita do usuario.

## Decisions Needed From The User (bloqueiam partes da fase)

Ver a lista completa em Open Questions. As tres que bloqueiam a parte de NF-e:

1. **Manifestacao "Ciencia da Operacao" para as NF-e de entrada.** Aprovar que o sistema registre a ciencia na SEFAZ (escrita em nome da empresa), para obter o XML completo? Sem isso, a tela mostra apenas o resumo (emitente, chave, valor, data), sem XML.
2. **Outro consumidor de NFeDistribuicaoDFe para o CNPJ 62391927000157?** Se o Athos ou o contador ja consulta a distribuicao desse CNPJ, o NSU do sistema colide com o deles e o 656 vira rotina. Precisa de confirmacao antes de ligar o job de NF-e.
3. **Aceitar a janela de 90 dias da NF-e.** Notas de compra com mais de ~90 dias nao entram por esse caminho. Confirmar que e aceitavel (ou que o usuario baixa essas no portal da NF-e).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Consulta ao ADN (NFS-e) com mTLS | API / Backend | — | Certificado A1 fica no servidor (env); cliente ja existe em nfse-node |
| Consulta SEFAZ NFeDistribuicaoDFe (SOAP + mTLS) | API / Backend | — | Mesmo A1; sem navegador; cursor e esperas precisam de estado persistido |
| Cursores (adn-nfse, sefaz-nfe) e esperas de 1 h | Database / Storage | API / Backend | Estado sobrevive a reinicio; evita 656 entre execucoes |
| Job diario + botao manual | API / Backend | — | `@nestjs/schedule` ja roda em producao; botao chama o mesmo servico |
| Matching tomador -> cliente Athos e titulos | API / Backend (SQL read-only no Athos) | Database / Storage (sugestoes) | Athos e somente leitura; sugestoes gravadas no banco proprio |
| Vinculo automatico / sugestao de titulo | API / Backend | Frontend (confirmacao) | Regra de negocio no servidor; usuario confirma sugestoes na UI |
| Download XML e DANFSe de notas importadas | API / Backend | — | `xmlNacional` ja e Tier 1 do `baixarDanfsePdf`; DANFSe via nfse-node/danfse |
| Pagina de notas e de notas de entrada | Browser / Client | Frontend Server (proxy) | Padrao Next.js existente (proxy Route Handler para o backend) |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| nfse-node | 0.3.2 (instalado; ultima publicada 0.3.2, modificada 2026-08-15) | Cliente ADN (`baixarDfe`, `listarEventos`), DANFSe (`lerNfse`, `desenharDanfse`) | Ja em producao no codigo; ESM; cobre o ADN e o layout NT 008/2026 |
| axios | ^1.7.7 (declarado; ultima 1.22.0) | POST SOAP da SEFAZ com `httpsAgent` mTLS | Ja e dependencia do backend; evita nova lib |
| node:https | nativo (Node 22.22.1 local; nfse-node exige >=20) | `https.Agent({ cert, key })` com o A1 | Mesmo mecanismo que `criarClienteSefin` usa internamente |
| node:zlib | nativo | `gunzipSync` do docZip (GZip + base64) | Mesmo padrao de `consultarXmlPorChave` |
| @nestjs/schedule | ^6.1.3 (declarado; ultima 12.0.4) | Job diario `@Cron` | Ja usado em 5 jobs do backend; NAO atualizar para 12.x nesta fase |
| @prisma/client / prisma | ^5.22.0 / ^5.19.1 | Models e migrations | Padrao do projeto |
| nfe-danfe-pdf | ^1.0.3 (ultima 1.0.3) | DANFE (NF-e modelo 55) das notas de entrada | Ja usado por `danfe-pdf.service.ts` |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| node-forge | ^1.4.0 | Ja usado no projeto (cert) | Nao e necessario para a Fase 60 |
| jest / ts-jest | ^30.3.0 / ^29.4.9 | Testes do backend | Todos os testes novos |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| SOAP proprio para NFeDistribuicaoDFe | xml-nfe.io, nfe-node (npm), node-nfe-plus | Todos com < 10 downloads/semana (SUS); nao adotar |
| SOAP proprio | @projetoacbr/acbrlib-nfe-node | Exige biblioteca nativa ACBr; fora de escopo para um servidor Node puro |
| Patch da lib nfse-node para fuso | Wrapper local com deslocamento de Date | Lib nao expoe timezone; patch em node_modules nao e sustentavel |
| Parser XML novo (xmldom) | Regex (padrao atual de `nfse-xml-parser.util.ts`) | Regex basta para os campos usados; `@xmldom/xmldom` so como dependencia transitiva, nao declarada no backend |

**Installation:** nenhuma dependencia nova e necessaria. Se o planner decidir por `@xmldom/xmldom` para o SOAP, ele precisa declara-la e passar pelo gate de legitimidade antes.

**Version verification:** `npm view nfse-node version` -> 0.3.2 (2026-08-15); `npm view @nestjs/schedule version` -> 12.0.4; `npm view axios version` -> 1.22.0; `npm view nfe-danfe-pdf version` -> 1.0.3. Versoes instaladas: nfse-node 0.3.2 (lido em `node_modules/nfse-node/package.json`).

## Package Legitimacy Audit

Gate executado com `gsd_run query package-legitimacy check --ecosystem npm ...` nesta sessao.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| nfse-node 0.3.2 | npm | ~5 anos (publicado 2021) | 408/semana | github.com/invoyx/nfse-node | [SUS] (low-downloads) | Ja em uso no codigo. Manter, com aviso: SDK nao oficial. Nenhuma instalacao nova. |
| nfe-danfe-pdf 1.0.3 | npm | — | 2544/semana | github.com/flaviosoliver/nfe-danfe-pdf | [OK] | Approved (ja em uso) |
| @nestjs/schedule | npm | — | 7085446/semana | repo NestJS | [SUS] (too-new, sinal de idade) | Ja em uso; sem instalacao nova. Nao atualizar. |
| axios | npm | — | 139000967/semana | repo axios | [SUS] (too-new, sinal de idade) | Ja em uso; sem instalacao nova |
| node-forge | npm | — | 53534038/semana | github.com/digitalbazaar/forge | [SUS] (too-new) | Ja em uso; sem instalacao nova |
| xml-nfe.io 0.0.9 | npm | 2024-10 | 5/semana | github.com/ImesulMetalurgica/nfe-xml.io | [SUS] (low-downloads) | REMOVED: nao adotar (candidato a NFeDistribuicaoDFe) |
| nfe-node 0.0.2 | npm | 2021-03 | 6/semana | github.com/sobreirami/nfe-node | [SUS] (low-downloads) | REMOVED: nao adotar |
| node-nfe-plus 1.0.0 | npm | 2025-02 | 5/semana | sem repositorio | [SUS] (low-downloads, no-repository) | REMOVED: nao adotar |

**Packages removed due to [SLOP] verdict:** nenhum.
**Packages flagged as suspicious [SUS]:** nfse-node (ja em producao; lib nao oficial, 408 downloads/semana). Os tres candidatos a NF-e foram descartados por [SUS] e nao entram no plano. Os demais [SUS] sao sinais de idade ou de downloads de pacotes ja usados em producao, sem nova instalacao.

*Nenhum pacote novo e recomendado. Se o planner incluir alguma dependencia, ela precisa de checkpoint:human-verify antes da instalacao.*

## Architecture Patterns

### System Architecture Diagram

```
  [Cron 0 4 * * * America/Sao_Paulo]      [POST /cobranca/nfse/sincronizar-dfe  (botao, x-internal-api-key)]
                 │                                          │
                 └──────────────► trava unica (single-flight) ◄┘
                                          │
              ┌───────────────────────────┴────────────────────────────┐
              ▼                                                        ▼
  ADN NFS-e (cursor adn-nfse, inicia NSU 0)              SEFAZ AN NFeDistribuicaoDFe (cursor sefaz-nfe)
  baixarDfe(nsu, {cnpjConsulta, lote})                   POST SOAP + mTLS (A1)  nfeDistDFeInteresse
              │                                                        │
   por documento (lote de ate 50):                       retDistDFeInt → docZip (GZip+base64)
    ├─ NFSE e emit == nosso ─► NfseEmitida origem=adn     ├─ resNFe (resumo) ─► NotaEntrada tipo=resumo
    │     ├─ match por chaveAcesso / numeroNfse          └─ procNFe (so apos manifestacao) ─► NotaEntrada tipo=completo
    │     └─ match tomador ─► Athos cliente (SELECT)        (filtrar: destinatario == nosso CNPJ)
    │           └─ titulos (SELECT) ─► 1 candidato? vincula : NfseSugestaoVinculo
    ├─ NFSE e toma == nosso ─► NotaEntrada tipo=nfse-tomador
    └─ EVENTO e101101 ─► canceladaEm na NfseEmitida (ou NfseEventoAdn pendente)
              │
              ▼
  Banco proprio (Prisma/Postgres):  NfseEmitida, NotaEntrada, DfeSincronizacao, NfseSugestaoVinculo
  Athos (PG 9.0.5, somente SELECT):  conta_receber, cliente, cliente_fisico, cliente_juridico
              │
              ▼
  Frontend: /contas-receber/notas (botao, selo origem, sugestoes) ; pagina de notas de entrada
```

### Recommended Project Structure

Arquivos novos e alterados (sugestao; o planner decide a divisao final):

```
apps/backend/src/modules/integrations/nfse/
├── nfse-nacional-distribuicao.service.ts     # existente: manter apenas como referencia; substituir pelo importador
├── nfse-adn-importacao.service.ts            # NOVO: cursor adn-nfse, classificacao, trava
├── nfse-adn-importacao.job.ts                # NOVO: @Cron diario (ou no mesmo service, padrao dos jobs)
├── nfe-distribuicao.service.ts               # NOVO: SOAP NFeDistribuicaoDFe + esperas 137/656
├── nfse-xml-parser.util.ts                   # ESTENDER: extrair toma (CNPJ/CPF/xNome) e tipo do documento
├── danfse-nacional-pdf.service.ts            # ALTERAR: wrapper com deslocamento de fuso (-3 h)
└── nfse-nacional-cert.util.ts                # existente (reusar)
apps/backend/src/modules/cobranca/
├── notas-entrada.controller.ts / .service.ts # NOVO: listar/baixar notas de entrada, botao de busca
└── (cobranca-notas.service.ts)               # ALTERAR: origem, cancelada, nomeCliente sem idclienteAthos
apps/backend/prisma/migrations/<timestamp>_add_notas_receita/migration.sql   # NOVO (aditiva)
apps/frontend/src/app/contas-receber/notas/                                  # ALTERAR: botao, selo ADN, sugestoes
```

### Pattern 1: Cursor que so avanca com o que foi processado
**What:** Cursor por fonte, persistido ao fim de cada lote, avancado com `lote.ultimoNsu` quando presente (senao o maior NSU do lote). Documento descartado NAO impede o avanco, mas o cursor so anda depois que o lote foi gravado.
**When to use:** ADN NFS-e e NF-e.
**Why:** O codigo atual avanca o cursor e ignora documentos que ainda nao existem no banco (ver Pitfall 1).

### Pattern 2: Classificacao por documento
**What:** Cada documento do lote cai em uma de tres filas: prestador (emit == nosso CNPJ), tomador (toma == nosso CNPJ ou CPF), evento (EVENTO).
**Why:** O lote mistura as tres coisas. Hoje o codigo so trata NFSE com `emit` igual ao alvo; o tomador vira `ignorados++` e o evento e descartado.

### Pattern 3: Espera persistida (NF-e)
**What:** Ao receber cStat 137, gravar `esperaAte = agora + 1 h` no cursor `sefaz-nfe`. Ao receber 656, gravar a mesma espera e o `ultNSU` informado na resposta. O botao manual e o cron consultam `esperaAte` antes de chamar a SEFAZ e devolvem "aguarde ate HH:MM" sem consultar.
**Why:** NT 2014.002 (ver Summary, item 3).

### Pattern 4: Vinculo por regra unica, senao sugestao
**What:** Um titulo e vinculado automaticamente somente quando: (a) o tomador casa com exatamente um `idcliente`; (b) existe exatamente UM titulo aberto desse cliente com `|valor - vServ| <= 2,00`; (c) a data do titulo esta dentro da janela (valor inicial sugerido: +/-30 dias de `dataEmissao` — ASSUMED, a confirmar). Qualquer outro caso grava uma sugestao em `NfseSugestaoVinculo`.
**Why:** CONTEXT, decisao "Vinculo ao titulo".

### Pattern 5: Trava unica para cron e botao
**What:** Um unico ponto de entrada (`executarImportacao()`) com trava: `pg_try_advisory_lock` (ou flag em memoria se houver uma unica replica — ASSUMED). Se a trava estiver ocupada, a chamada retorna "ja em execucao".
**Why:** O NT alerta que varias aplicacoes para o mesmo CNPJ com NSUs fora de sequencia viram uso indevido (ver Pitfall 7).

### Anti-Patterns to Avoid
- **Avancar o cursor sem persistir os documentos:** o bug atual. Gravar o cursor so depois do `upsert`/`create` de cada documento do lote.
- **Usar `maxNSU` do lote quando `ultimoNsu` existe:** a propria doc do nfse-node avisa que o ADN pode consumir NSU sem entregar documento (ver Pitfall 3).
- **Deletar NfseEmitida para cancelar:** o fluxo atual de re-emissao usa `delete`; a nota cancelada importada precisa ficar visivel com `canceladaEm`.
- **Consultar a SEFAZ dentro da janela de espera:** gera 656 e bloqueia o CNPJ por mais 1 h.
- **Lancar a NF-e de entrada no Athos:** fora de escopo (deferred).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Cliente ADN (URL, mTLS, E2220, normalizacao de lote) | Cliente HTTP do zero | `criarClienteSefin` (nfse-node/cliente) | Ja trata envelope de erro, GZip e `ultimoNsu` |
| DANFSe (layout NT 008/2026) | Renderer proprio | `desenharDanfse` / `lerNfse` (nfse-node/danfse) | Layout e canhoto; so ajustar o fuso no wrapper |
| DANFE da NF-e de entrada | Renderer proprio | `nfe-danfe-pdf` (ja usado em `danfe-pdf.service.ts`) | Ja validado no projeto |
| Gunzip do docZip | Implementacao propria | `zlib.gunzipSync(Buffer.from(b64, "base64"))` | Mesmo padrao de `consultarXmlPorChave` |
| mTLS para SEFAZ | Manipulacao de TLS | `https.Agent({ cert: certPem, key: keyPem })` | Mesmo A1 das NFS-e; sem libs novas |
| Agendamento | setInterval ou cron proprio | `@Cron` (`@nestjs/schedule`, `ScheduleModule.forRoot()` em app.module.ts) | Padrao em producao |
| Manifestacao NF-e (Ciencia) | Escrever o evento sem decisao | Aguardar decisao do usuario | Escrita juridica na SEFAZ em nome da empresa |

**Key insight:** o que e dificil aqui e a semantica (NSU, 137/656, 90 dias, resumo vs completo), nao o transporte. Reimplementar o transporte gera pouco valor e mais superficie de erro.

## Runtime State Inventory

Esta fase nao e rename. Mas tem estado de runtime que muda o plano:

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Cursor do ADN | Linha `NfseDfeSync` id=1 com `ultimoNsu` atual (valor nao lido nesta sessao; avancado pelo codigo atual) | Nao reutilizar: criar cursor `adn-nfse` iniciando em 0. Deixar a linha antiga intacta (historico). |
| Notas ja existentes em NfseEmitida | Linhas com `chaveAcesso`/`xmlNacional` preenchidos pelo backfill de 260828-g45 | Backfill via nova importacao so completa os campos faltantes; `origem` = 'sistema' por default |
| Certificado A1 | Env `NFSE_NACIONAL_CERT_PEM`/`NFSE_NACIONAL_KEY_PEM` (nomes verificados em `nfse-nacional-cert.util.ts`) | Confirmar que o CNPJ do certificado e 62391927000157 (SEFAZ rejeita com 593 se a CNPJ-base diferir) |
| Consumidores externos da distribuicao NF-e | Desconhecido (Athos ou contador podem consultar) | Confirmar antes de ligar o job de NF-e (Open Question 2) |
| Schedules | Jobs existentes com `@Cron` (cron de 30 min, retencao diaria 03:30) | Novo job em horario fora do comercial (ex.: 04:00 America/Sao_Paulo), sem colidir com `pesquisa-retencao` (03:30) |
| Migrations em producao | `prisma migrate deploy` roda no bootstrap do container | Migration precisa ser aditiva e idempotente (ver Code Examples) |

## Common Pitfalls

### Pitfall 1: Cursor avanca sobre documentos nao gravados
**What goes wrong:** notas emitidas fora do sistema nunca entram.
**Why it happens:** `nsu` e persistido no fim de cada lote (`upsert` em `nfseDfeSync`), independentemente de o documento ter sido gravado; e a gravacao (`updateMany`) so atualiza linhas existentes.
**Evidence:** `nfse-nacional-distribuicao.service.ts:117-120` (`updateMany` com `where: { numeroNfse: nNFSe, OR: [{ chaveAcesso: null }, { xmlNacional: null }] }`) e `:132-136` (upsert do cursor dentro do loop). O 60-CONTEXT menciona 5 notas emitidas fora do sistema em novembro e a de 01/12 nesse caso.
**How to avoid:** criar as linhas que faltam (origem 'adn') e so depois avancar o cursor; cursor novo `adn-nfse` em 0.
**Warning signs:** `ignorados` alto e `atualizadas` baixo em execucoes repetidas.

### Pitfall 2: Reaproveitar o cursor `id=1` ja avancado
**What goes wrong:** a releitura comeca do ponto atual e as notas antigas nunca entram.
**How to avoid:** cursor `adn-nfse` novo, `ultimoNsu = 0`.

### Pitfall 3: Avancar pelo maior NSU do lote
**What goes wrong:** NSU consumido sem documento e pulado; o documento seguinte se perde.
**Evidence:** `node_modules/nfse-node/dist/cliente/indice.d.ts` (interface `ClienteSefin.baixarDfe`): "prefira `resultado.ultimoNsu` (quando presente) em vez do maior NSU dos documentos recebidos". `distribuicao.d.ts`: `ultimoNsu?: number;` com a nota de que o campo "nao aparece em toda resposta".
**How to avoid:** `const proximo = lote.ultimoNsu ?? Math.max(...docs.map(d => d.nsu))`.

### Pitfall 4: EVENTO antes do NFS-e no mesmo fluxo
**What goes wrong:** cancelamento lido antes da nota ser importada, e a marca se perde.
**How to avoid:** gravar eventos em tabela propria (`NfseEventoAdn`: nsu, chaveNfse, tipoEvento) e aplicar `canceladaEm` no momento de importar a NFS-e (e tambem ao gravar o evento, se a nota ja existir).
**Codes:** o enum do XML de evento de NFS-e traz `e101101` como primeiro codigo (ver Code Examples). A relacao "e101101 = cancelamento" e a leitura padrao do `listarEventos` ("cancelamento, substituicao") — ASSUMED ate validar contra um evento real medido.

### Pitfall 5: Tomador por CPF/CNPJ com pontuacao
**What goes wrong:** cliente nao casa por texto formatado.
**How to avoid:** comparar somente digitos, igual ao SQL de busca de clientes do Athos (`REGEXP_REPLACE(... '[^0-9]', '', 'g')`, verificado em `athos.service.ts:1454`).

### Pitfall 6: Fuso do DANFSe
**What goes wrong:** DANFSe mostra 19:49 em vez de 16:49 (caso medido no 60-CONTEXT).
**Evidence:** `node_modules/nfse-node/dist/danfse/formatadores.js` linha 18 `return data.toLocaleDateString('pt-BR', { timeZone: 'UTC' });` e linha 24 `const hora = data.toLocaleTimeString('pt-BR', { timeZone: 'UTC', hour12: false });`; `desenho.js:255` e `:259` chamam `formatarDataHora` para `dataHoraEmissaoNfse` e `dataHoraEmissaoDps`. A funcao `gerarDanfse` (indice.js) faz `lerNfse` + `desenharDanfse` sem opcao de fuso.
**How to avoid:** no wrapper, deslocar `dataHoraEmissaoNfse` e `dataHoraEmissaoDps` em -3 h antes de `desenharDanfse` (Brasil sem horario de verao desde 2019 — ASSUMED, de conhecimento de treino). NAO deslocar `competencia` (data, nao data-hora). Este ajuste tambem corrige a data (ex.: emissao 22:00 BRT viraria dia seguinte em UTC).

### Pitfall 7: Consumo indevido (656) e concorrencia
**What goes wrong:** o CNPJ fica bloqueado 1 h a cada consulta prematura.
**Evidence:** NT 2014.002 (texto local): "A realização de novas consultas em 1h, após receber a mensagem cStat137, gerará o uso indevido, retornando cStat=656." e "Atenção: Se diversas aplicações do mesmo ator ... efetuarem consultas por NSU para o mesmo CNPJ ... essas devem seguir a mesma sequência de numeração ordenada e de forma ascendente."
**How to avoid:** espera persistida (Pattern 3), trava unica (Pattern 5), consulta imediata enquanto `ultNSU < maxNSU` e espera de 1 h quando `ultNSU == maxNSU` (NT, secao 3.11.4.1 item 2).

### Pitfall 8: Eventos de notas proprias na mesma distribuicao NF-e
**What goes wrong:** eventos de NF-e de saida da empresa (manifestacoes de clientes) entram como "entrada".
**Evidence:** NT 2014.002 v1.13, nota OBS: eventos "serão distribuídos ao emitente independente de manifestação do destinatário, ainda que emitente e destinatário sejam iguais."
**How to avoid:** tratar como entrada somente resumos/completos cujo destinatario seja o CNPJ da empresa e cujo emitente seja outro CNPJ.

### Pitfall 9: Janela de 90 dias da NF-e
**What goes wrong:** o usuario espera recuperar compras antigas.
**How to avoid:** comunicar na UI e no plano; a primeira execucao deve ser feita logo apos o deploy.

### Pitfall 10: idclienteAthos deixa de ser obrigatorio
**What goes wrong:** erros de tipo em varios consumidores.
**Evidence:** `apps/backend/prisma/schema.prisma:361` (`  idclienteAthos Int`). Ha dezenas de ocorrencias de `idclienteAthos` no backend (grep: 137 linhas, a maioria de Athos/cobranca/propostas).
**How to avoid:** tornar opcional e rodar `tsc` para listar os consumidores; os que listam NFS-e (`cobranca-notas.service.ts`, `cobranca-notas-titulos.service.ts`, `cobranca.service.ts`) devem usar `tomadorNome` quando nao houver cliente.

### Pitfall 11: chaveAcesso nao e unica
**What goes wrong:** unique constraint falha em producao por duplicatas antigas.
**Evidence:** `chaveAcesso    String?` (schema.prisma:364) sem `@unique`.
**How to avoid:** antes de adicionar unique, rodar consulta de duplicidade (read-only) em producao; ou usar indice nao-unico + checagem no servico.

### Pitfall 12: SQL no Athos que nao roda em PostgreSQL 9.0
**What goes wrong:** erro de sintaxe so em producao.
**How to avoid:** validar no clone `athos-teste` (PG14 em Docker) e escrever apenas o que 9.0 aceita (sem `FILTER`, `LATERAL`, `GROUPING SETS`, sem `pg_sequence_last_value`).

### Pitfall 13: Migration quebra o deploy
**What goes wrong:** `prisma migrate deploy` falha no bootstrap e o container nao sobe.
**Evidence:** `apps/backend/scripts/bootstrap-runtime.sh:19` `if ! npm --workspace @orcamento/backend run prisma:deploy -- --schema prisma/schema.prisma; then`, seguido de `MIGRATION_DEPLOY_FAILED`.
**How to avoid:** SQL com `IF NOT EXISTS`/`ADD COLUMN IF NOT EXISTS`; nenhum `DROP`; relaxar `NOT NULL` e aceitavel.

### Pitfall 14: Zip bomb / XML gigante
**What goes wrong:** gunzip de um docZip grande consome memoria.
**How to avoid:** limite de tamanho descompactado (padrao do projeto: `TAMANHO_MAXIMO_XML_BYTES = 5 * 1024 * 1024` em `cobranca-notas.service.ts`).

## Code Examples

Exemplos de design: [ASSUMED] salvo onde indicado.

### Cliente ADN com cursor correto (proposta)
```typescript
// Source: nfse-node/dist/cliente/indice.d.ts (baixarDfe) + NfseNacionalDistribuicaoService (estrutura atual)
const { criarClienteSefin } = await import("nfse-node/cliente");
const cliente = criarClienteSefin({ ambiente, certificado: { chavePrivadaPem: keyPem, certificadoPem: certPem }, timeoutMs: 30_000 });

let nsu = cursor.ultimoNsu; // BigInt ou Number, inicia em 0 para adn-nfse
for (let i = 0; i < MAX_LOTES; i++) {
  let lote;
  try {
    lote = await cliente.baixarDfe(nsu, { cnpjConsulta: alvoCnpj });
  } catch (err) {
    if ((err as any)?.status === 404 && (err as any)?.erros?.[0]?.codigo === "E2220") break; // fim da fila (medido)
    throw err;
  }
  const docs = lote?.documentos ?? [];
  if (docs.length === 0) break;
  await processarLote(docs);                        // grava antes de avancar
  const proximo = lote.ultimoNsu ?? Math.max(...docs.map((d) => d.nsu!));
  await gravarCursor("adn-nfse", proximo);          // persistido por lote
  nsu = proximo;
}
```
Base: `if ((err as any)?.status === 404 && (err as any)?.erros?.[0]?.codigo === "E2220") {` existe em `nfse-nacional-distribuicao.service.ts:84` [VERIFIED]. O restante e proposta.

### Wrapper DANFSe com correcao de fuso (proposta)
```typescript
// Source: nfse-node/dist/danfse/indice.js (gerarDanfse = lerNfse + desenharDanfse) — verificado
const { lerNfse, desenharDanfse } = await import("nfse-node/danfse");
const dados = lerNfse(xmlNacional);
const BRT_PARA_UTC_MS = 3 * 60 * 60 * 1000; // Brasil sem horario de verao desde 2019 (ASSUMED)
const deslocar = (d: Date) => new Date(d.getTime() - BRT_PARA_UTC_MS);
dados.dataHoraEmissaoNfse = deslocar(dados.dataHoraEmissaoNfse);
dados.dataHoraEmissaoDps = deslocar(dados.dataHoraEmissaoDps);
return await desenharDanfse(dados, opcoes);
```
Teste sugerido: XML com `dhEmi` "2026-12-01T16:49:00-03:00" deve resultar em `dataHoraEmissaoNfse.getUTCHours() === 16` depois do deslocamento (ASSUMED: valor de exemplo).

### Requisicao SOAP NFeDistribuicaoDFe (estrutura da NT)
```xml
<!-- Source: NT 2014.002 (texto local, secao 5, Exemplo 1 - homologacao). Valores de producao: tpAmb=1, cUFAutor=35 (SP) -->
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <soap:Body>
    <nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe">
      <nfeDadosMsg>
        <distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">
          <tpAmb>1</tpAmb>
          <cUFAutor>35</cUFAutor>
          <CNPJ>62391927000157</CNPJ>
          <distNSU><ultNSU>000000000000000</ultNSU></distNSU>
        </distDFeInt>
      </nfeDadosMsg>
    </nfeDistDFeInteresse>
  </soap:Body>
</soap:Envelope>
```
Notas: a NT mostra `<soap:Envelope>` com namespace SOAP 1.1 (`http://schemas.xmlsoap.org/soap/envelope/`); a versao do envelope no WSDL de producao NAO foi confirmada (ver Assumptions A4). `versao="1.01"` e a versao do leiaute da mensagem (`distDFeInt`), enquanto o portal lista o servico como versao 1.00 — sao coisas diferentes. A tag `nfeDadosMsg` e o padrao das NFe 4.00 (ASSUMED; confirmar no WSDL). O codigo `cUFAutor` = 35 mapeia para SP em `formatadores.js` (linha 7: `'35': 'SP'`) [VERIFIED].

### Persistencia da espera (proposta)
```typescript
// proposta; nomes de campo sugeridos
if (cStat === "137") await gravarEspera("sefaz-nfe", new Date(Date.now() + 60 * 60 * 1000));
if (cStat === "656") await gravarEspera("sefaz-nfe", new Date(Date.now() + 60 * 60 * 1000)); // e ultNSU da resposta
if (esperaAte && esperaAte > new Date()) return { status: "aguarde", ate: esperaAte };
```

### Consulta de titulos candidatos (proposta; SQL PostgreSQL 9.0-compatible)
```sql
-- Athos: somente SELECT. Tabelas/colunas verificadas em athos-conta-receber-baixa.service.ts:247-252 e athos.service.ts:1454.
SELECT cr.idcontareceber, cr.idcliente, cr.valor,
       to_char(cr.datavencimento, 'YYYY-MM-DD') AS datavencimento,
       TRIM(cr.statusconta) AS statusconta
  FROM conta_receber cr
 WHERE cr.idcliente = $1
   AND TRIM(cr.statusconta) = $2            -- valor de "aberto" a confirmar (ASSUMED: 'AVC')
   AND ABS(cr.valor - $3) <= 2.00
   AND cr.datavencimento BETWEEN $4 AND $5;
```

```sql
-- Documento do tomador -> cliente Athos (digitos apenas)
SELECT c.idcliente
  FROM cliente c
  LEFT JOIN cliente_fisico cf ON cf.idcliente = c.idcliente
  LEFT JOIN cliente_juridico cj ON cj.idcliente = c.idcliente
 WHERE REGEXP_REPLACE(COALESCE(cf.cpf, ''), '[^0-9]', '', 'g') = $1
    OR REGEXP_REPLACE(COALESCE(cj.cnpj, ''), '[^0-9]', '', 'g') = $1;
```
Padrao identico ao de `athos.service.ts:1454` [VERIFIED]. O status de recebimento usado no codigo e `'REC'` (`athos-conta-receber-baixa.service.ts:277`: `UPDATE conta_receber SET statusconta = 'REC' WHERE idcontareceber = $1`) [VERIFIED].

### Migration aditiva (proposta; estilo do projeto)
```sql
-- Fase 60: notas recuperadas da Receita. Aditiva e idempotente (roda no bootstrap via prisma migrate deploy).
ALTER TABLE "NfseEmitida"
  ADD COLUMN IF NOT EXISTS "origem" TEXT NOT NULL DEFAULT 'sistema',
  ADD COLUMN IF NOT EXISTS "canceladaEm" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "tomadorDocumento" TEXT,
  ADD COLUMN IF NOT EXISTS "tomadorNome" TEXT;
ALTER TABLE "NfseEmitida" ALTER COLUMN "idclienteAthos" DROP NOT NULL;

CREATE TABLE IF NOT EXISTS "DfeSincronizacao" (
  "fonte" TEXT NOT NULL,
  "ultimoNsu" BIGINT NOT NULL DEFAULT 0,
  "esperaAte" TIMESTAMP(3),
  "ultimaExecucaoEm" TIMESTAMP(3),
  "ultimoErro" TEXT,
  CONSTRAINT "DfeSincronizacao_pkey" PRIMARY KEY ("fonte")
);
-- + NotaEntrada, NfseEventoAdn, NfseSugestaoVinculo (mesmo padrao)
```
Coluna `origem` como TEXT (nao enum) para manter aditividade. `BIGINT` para NSU: o NT define NSU com ate 15 digitos, acima do limite de `INTEGER` (ASSUMED: volume real ainda desconhecido; BIGINT e a escolha segura). O cursor antigo `NfseDfeSync.ultimoNsu` e `INTEGER`.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Backfill que avanca o cursor com `maxNSU` | Cursor `ultimoNsu` da resposta (lib nfse-node) | Lib atual (0.3.x) | Evita pular NSU consumido sem documento |
| NFS-e Nacional distribuida somente para municipios conveniados | ADN contribuinte com mTLS e procuracao (manual municipios v1.1, 03/11/2026, via busca) | 2026 | Procuracao (E2245) nao se aplica ao proprio CNPJ; checar ao usar `cnpjConsulta` de outro CNPJ |
| NT 2014.002 v1.13–1.15 (texto local) | Versoes posteriores existem (v1.40 aparece em PDF de terceiro de 2026-07) | — | Confirmar a versao vigente no portal da NF-e antes de implementar |

**Deprecated/outdated:**
- Distribuicao de NFS-e pela API do ADN foi **suspensa em 08/05/2023** (aviso gov.br). Historico: nao se aplica a 2026, pois as medicoes de 2026-12-02 mostram o ADN respondendo (7 lotes, E2220 no fim). [CITED: gov.br/nfse noticia "API de distribuicao NFS-e ficara suspensa"]
- O cursor do NFS-e com NSU reiniciado a 1 apos a rotina de reprocessamento de 2023 (mencionado no mesmo aviso) — nao afeta a releitura desde 0 medida hoje; registrar apenas.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | "e101101" = cancelamento de NFS-e (o XSD so enumera o codigo) | Pitfall 4, Code | Eventos mal classificados; cancelamentos nao marcados |
| A2 | Status de "aberto" em conta_receber e 'AVC' (o 'AVC' documentado no CLAUDE.md e de contas a pagar) | Pattern 4, SQL | Nenhum titulo casa; ou casa titulo pago |
| A3 | Janela de data do vinculo: +/-30 dias de dataEmissao | Pattern 4 | Sugestoes demais ou vinculo errado |
| A4 | Envelope SOAP 1.1 vs 1.2 e nome do elemento `nfeDadosMsg` no WSDL de producao | SOAP example | Requisicao rejeitada na primeira tentativa (o WSDL nao foi lido: HTTP 403 para o GET sem navegador) |
| A5 | Codigos de manifestacao 210200 (Confirmacao), 210210 (Ciencia), 210220 (Desconhecimento), 210240 (Operacao nao realizada) | Decisions, Open Q 1 | Evento errado em escrita juridica; validar na NT de manifestacao antes |
| A6 | Brasil sem horario de verao desde 2019 (deslocamento fixo de -3 h) | Pitfall 6 | DANFSe com hora errada em partes do ano (nao esperado) |
| A7 | Uma unica replica do backend (trava em memoria basta) | Pattern 5 | Duas execucoes simultaneas; usar advisory lock do Postgres por seguranca |
| A8 | `BIGINT` suficiente para NSU | Migration | Nenhum; tipo maior que o necessario |
| A9 | Nao se sabe se ha linhas duplicadas de `chaveAcesso` em `NfseEmitida` (nao medido nesta sessao) | Pitfall 11 | Unique constraint falha no deploy; checar com consulta de leitura antes da migration |
| A10 | Os documentos de tomador do ADN trazem XML completo (o codigo atual le `doc.xml` para todo NFSE) | Architecture | Se nao trouxerem, a NFS-e tomador vira apenas resumo |
| A11 | Retencao do ADN para NFS-e (janela de consulta) e desconhecida; medicao do usuario nao informou a data mais antiga | Summary, Open Q 4 | Notas antigas podem nao existir mais no ADN |
| A12 | Limite de consumo do ADN: "429 + Retry-After", "espera de 1 h" (fonte nao oficial, nfe.io) | Pitfall 7 (NFS-e) | Bloqueio no job diario; respeitar Retry-After |
| A13 | Estrutura de "emitente" e "destinatario" no resNFe (campos CNPJ) segue o layout da NT | Pitfall 8 | Filtro errado de entrada |
| A14 | `cUFAutor` 35 e o da empresa (sede em SP) | Code examples | Erro de codigo de UF na requisicao |

**If this table is empty:** N/A — ha 14 premissas acima; cada uma precisa de confirmacao antes de virar decisao travada.

## Open Questions (RESOLVED)

Resolved in 60-CONTEXT.md on 2026-12-03.

1. **Manifestacao (Ciencia da Operacao) para NF-e de entrada (BLOQUEANTE para o XML das NF-e)**
   - O que sabemos: sem manifestacao o sistema recebe so o resumo (NT, texto local). A manifestacao e um evento de escrita na SEFAZ em nome da empresa.
   - O que nao sabemos: se o usuario aceita que o sistema registre a ciencia automaticamente, ou prefere manifestar no portal.
   - Recomendacao: fase entrega o resumo sem XML por padrao; a manifestacao vira um botao separado, desligado ate decisao explicita.

2. **Outro consumidor da distribuicao NF-e para o CNPJ 62391927000157 (BLOQUEANTE para o job de NF-e)**
   - O que sabemos: o NT exige sequencia unica de NSU por CNPJ entre aplicacoes.
   - O que nao sabemos: se o Athos, o contador ou outro sistema ja consome essa distribuicao.
   - Recomendacao: confirmar antes de agendar o job de NF-e.

3. **Janela de 90 dias da NF-e (BLOQUEANTE para expectativa)**
   - Confirmar que notas de compra com mais de ~90 dias ficam fora do sistema (download manual no portal, se necessario).

4. **Data mais antiga das NFS-e medidas (nao bloqueante)**
   - O usuario mediu 302 NFS-e a partir do NSU 0, mas nao informou a menor `dataHoraGeracao`. Isso mostra a janela de retencao do ADN (A11). Pedir a menor data ao rodar a medicao de novo (leitura, sem escrita).

5. **Certificado A1 e CNPJ (nao bloqueante, verificacao)**
   - Confirmar que o A1 em `NFSE_NACIONAL_CERT_PEM` pertence a 62391927000157 (a SEFAZ devolve 593 se a CNPJ-base diferir). Confirmar sem imprimir o certificado (so o CN/CNPJ).

6. **Status de "aberto" em conta_receber (nao bloqueante)**
   - Confirmar o codigo usado para titulo em aberto (A2) com um `SELECT DISTINCT TRIM(statusconta)` de leitura no clone `athos-teste` ou, se o usuario autorizar, leitura em producao.

7. **Fuso do DANFSe (nao bloqueante, recomendacao)**
   - Aprovar o ajuste no wrapper (sem patch da lib). Alternativa: abrir issue na invoyx/nfse-node.

8. **Escopo da tela de notas de entrada e das sugestoes (Claude's Discretion)** RESOLVED: Claude's Discretion (CONTEXT).
   - Estrutura de tabela e tela e decisao do planner; nao precisa do usuario.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | nfse-node (>=20), backend | ✓ (local) | 22.22.1 | — |
| ADN NFS-e (`adn.nfse.gov.br`) | Importacao NFS-e | ✓ medido em producao pelo usuario (2026-12-02) | — | — |
| SEFAZ AN NFeDistribuicaoDFe (`www1.nfe.fazenda.gov.br`) | Notas de entrada | ? (GET do WSDL devolveu HTTP 403 sem UA de navegador — resposta HTTP, nao falha de rede; nenhuma consulta distNSU foi feita) | — | Sem fallback; testar em producao com o A1 |
| Certificado A1 (env NFSE_NACIONAL_*) | Ambos | ✓ configurado (conforme 60-CONTEXT) | — | — |
| Athos PG 9.0.5 (SELECT) | Matching de titulos | ✓ producao (somente leitura); clone athos-teste (Docker 127.0.0.1:5440) para validar SQL | 9.0.5 / PG14 no clone | — |
| Postgres do backend (Prisma) | Migrations, cursores | ✓ (DATABASE_URL do container; nao consultado) | — | — |
| Docker / bootstrap | Deploy da migration | ✓ (bootstrap-runtime.sh roda `prisma migrate deploy`) | — | — |

**Missing dependencies with no fallback:**
- Nenhuma ausencia confirmada. A conectividade da SEFAZ para o POST SOAP ainda nao foi testada de producao.

**Missing dependencies with fallback:**
- Nenhuma.

## Validation Architecture

> Config do Nyquist: `.planning/config.json` nao tem a chave `workflow.nyquist_validation` — tratado como habilitado.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Jest ^30.3.0 + ts-jest ^29.4.9 (apps/backend) |
| Config file | apps/backend/jest.config.js (`rootDir: 'src'`, `testRegex: '.*\\.test\\.ts$'`) |
| Quick run command | `npm --workspace @orcamento/backend test -- nfse-adn nfe-distribuicao danfse` |
| Full suite command | `npm --workspace @orcamento/backend test` |

Forma do comando: `npm --workspace @orcamento/backend` aparece no Dockerfile e no bootstrap; `npm test` roda `jest` (apps/backend/package.json).

### Phase Requirements → Test Map
Sem IDs de requisito; mapeamento por comportamento do CONTEXT:

| Behavior | Test Type | Automated Command | File Exists? |
|----------|-----------|-------------------|-------------|
| Cursor avanca somente apos gravar; releitura desde 0 | unit (Prisma mockado) | `jest nfse-adn-importacao` | ❌ Wave 0 |
| Classifica prestador / tomador / evento | unit | `jest nfse-adn-importacao` | ❌ Wave 0 |
| EVENTO e101101 marca canceladaEm sem delete | unit | `jest nfse-adn-importacao` | ❌ Wave 0 |
| Vinculo automatico unico vs sugestao | unit (funcao pura) | `jest nfse-vinculo` | ❌ Wave 0 |
| Espera 137/656 persistida e respeitada pelo botao e pelo cron | unit (SOAP mockado) | `jest nfe-distribuicao` | ❌ Wave 0 |
| Filtro: so destinatario == nosso CNPJ | unit | `jest nfe-distribuicao` | ❌ Wave 0 |
| DANFSe recebe datas deslocadas -3 h | unit (nfse-node/danfse mockado) | `jest danfse-nacional-pdf` | ✅ atualizar existente |
| Migration aditiva roda em base limpa e em base com dados | manual / SQL | `prisma migrate deploy` em base de dev | ❌ manual |

### Sampling Rate
- **Per task commit:** `npm --workspace @orcamento/backend test -- <arquivo>`
- **Per wave merge:** suite completa do backend
- **Phase gate:** suite verde + `tsc --noEmit` (idclienteAthos opcional) antes de `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `apps/backend/src/modules/integrations/nfse/nfse-adn-importacao.service.test.ts` — cursor, classificacao, eventos
- [ ] `apps/backend/src/modules/integrations/nfse/nfe-distribuicao.service.test.ts` — SOAP mock, 137/656, filtro
- [ ] `apps/backend/src/modules/integrations/nfse/nfse-vinculo.util.test.ts` — regra de vinculo (funcao pura)
- [ ] Atualizar `danfse-nacional-pdf.service.test.ts` para o novo wrapper
- Padrao de mock a reusar (verificado em `nfse-nacional-distribuicao.service.test.ts:5-8`):
  ```typescript
  jest.mock(
    "nfse-node/cliente",
    () => ({ criarClienteSefin: jest.fn(), descompactarGZipBase64: jest.fn() }),
    { virtual: true },
  );
  ```
  O modulo e ESM; o mock virtual evita carregar o pacote. Para `nfse-node/danfse`, mesmo padrao.

## Security Domain

> `security_enforcement` nao esta configurado (ausente = habilitado).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (endpoints) | `x-internal-api-key` via InternalAuthGuard global (comentario em cobranca.controller.ts: "Requer autenticacao via x-internal-api-key (InternalAuthGuard global)") |
| V3 Session Management | no | — |
| V4 Access Control | yes | Botao e job so por rota autenticada; nenhuma rota publica para notas de entrada |
| V5 Input Validation | yes | Validar chave (50 digitos NFS-e, 44 NF-e) e CNPJ/CPF (digitos) antes de SQL e antes de gravar |
| V6 Cryptography | yes | mTLS com A1 via `https.Agent`; nunca hand-roll; nunca logar PEM |

### Known Threat Patterns for Node + SOAP + XML

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| XML External Entity / entidades no retorno SOAP | Information disclosure | Nao habilitar entidades; o parse e por regex/parser sem DTD externo |
| Zip bomb no docZip | Denial of service | Limite de tamanho descompactado (5 MB, padrao do projeto) |
| SQL injection no matching Athos | Tampering | Parametros `$1..$n` (padrao do projeto); nunca concatenar CPF/CNPJ |
| Consumo indevido de SEFAZ (656) | Denial of service (proprio CNPJ) | Espera persistida; trava unica |
| Vazamento de PEM/segredo em log | Information disclosure | Logar so CNPJ mascarado e contagens |
| Escrita indevida no Athos | Tampering | Athos somente SELECT nesta fase; escrita so em clone de teste |
| Manifestacao sem autorizacao | Repudiation | Nao implementar manifestacao sem decisao do usuario |

## Sources

### Primary (HIGH confidence — lido nesta sessao no repositorio ou no pacote instalado)
- `apps/backend/src/modules/integrations/nfse/nfse-nacional-distribuicao.service.ts` (lido) — cursor, classificacao, updateMany
- `apps/backend/src/modules/integrations/nfse/nfse-nacional-cert.util.ts` (lido) — `carregarCertNfseNacional`
- `apps/backend/src/modules/integrations/nfse/nfse-xml-parser.util.ts` (lido) — `parseNfseXml`
- `apps/backend/src/modules/integrations/nfse/danfse-nacional-pdf.service.ts` (lido) — wrapper atual
- `apps/backend/prisma/schema.prisma:357-393` (lido) — NfseEmitida, NfseDfeSync
- `apps/backend/src/modules/integrations/athos/athos-conta-receber-baixa.service.ts:247-282` (lido)
- `apps/backend/src/modules/integrations/athos/athos.service.ts:1440-1470` (lido)
- `apps/backend/src/modules/pesquisa/pesquisa-retencao.job.ts:36-43` (lido) — padrao @Cron
- `apps/backend/scripts/bootstrap-runtime.sh:14-21` (lido) — prisma migrate deploy
- `apps/backend/jest.config.js` (lido)
- `node_modules/nfse-node/dist/cliente/indice.d.ts`, `distribuicao.d.ts`, `cliente/indice.js` (lidos) — baixarDfe, listarEventos, ultimoNsu
- `node_modules/nfse-node/dist/danfse/{formatadores.js, indice.js, desenho.d.ts, leitura.d.ts}` (lidos)
- `node_modules/nfse-node/schemas/adn/v1/adn-contribuinte-v1.json` (lido) — `lote` default true, `cnpjConsulta`
- `node_modules/nfse-node/schemas/nfse/v1.01/tiposSimples_v1.01.xsd:1539-1546` (lido) — TSCodigoEventoNFSe
- `.planning/phases/60-.../60-CONTEXT.md` (lido) — decisoes e medicoes do usuario (nao re-executadas)

### Secondary (MEDIUM confidence — fonte oficial ou oficial-agregadora lida nesta sessao)
- NT 2014.002 v1.13–1.15 (PDF hospedado em https://inventti.com.br/wp-content/uploads/2022/05/NT2014.002_v1.13-a-1.15-WsNFeDistribuicaoDFe-1.pdf), texto extraido localmente com pdftotext (copia nao oficial; portal oficial nao alcancado). Trechos usados: 90 dias (linhas 158–159), resumo sem manifestacao (163–165), 137/1 h (448–449), 656 (816–840), lote de 50 (403–414), cStat 589/593/656 (lista de rejeicoes), exemplo SOAP (948–1012), eventos ao emitente (OBS 1.13).
- Portal Fazenda SP, lista de URL de webservices (https://portal.fazenda.sp.gov.br/servicos/nfe/Paginas/URL-WEBSERVICES.aspx) via WebFetch — producao `https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx` (versao 1.00); homologacao `https://hom.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx`.
- gov.br/nfse noticia "API de distribuicao NFS-e ficara suspensa" (https://www.gov.br/nfse/pt-br/noticias/api-de-distribuicao-nfs-e-ficara-suspensa) via WebFetch — suspensao de 08/05/2023 (historico).
- Manual municipios APIs ADN v1.1 (03/11/2026) e manual contribuintes (https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/) — apenas trechos de busca (E2244, E2245, validacao de CNPJ raiz); PDFs nao lidos.

### Tertiary (LOW confidence — fonte nao oficial, usar so como pista)
- nfe.io, distribuicao (https://nfe.io/docs/distribuicao-processamento-e-periodicidade/ e https://nfe.io/docs/distribuicao-comum-an-vs-adn/) via WebFetch — regras de 429/Retry-After para o ADN e 1 h para NFS-e. Nao confirmadas em documento oficial.
- Snippets de Focus NFe, Alterdata, Senior, Inventti e Tecnospeed (busca) — concordam com a NT sobre 137/656; usados apenas como corroboracao.
- Versao "v1.40" do NT em PDF de terceiro (https://www.reformatributaria.com/wp-content/uploads/2026/07/NT2014.002_v1.40-WsNFeDistribuicaoDFe-CNPJ-alfa.pdf) — nao lida; so indica que existem revisoes posteriores.

### Nao usado / descartado
- Pacotes npm candidatos a NF-e (xml-nfe.io, nfe-node, node-nfe-plus) — SUS por downloads; nao adotados.
- WSDL de producao (https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx?wsdl) — GET devolveu HTTP 403; nao lido. Nenhuma consulta distNSU foi feita nesta sessao.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — pacotes e versoes verificados (npm e node_modules).
- Architecture: MEDIUM — desenho proposto; depende de A7, A10 e da resposta das Open Questions 1–3.
- Pitfalls: HIGH para 1, 6, 7, 8 (codigo ou NT lidos); MEDIUM para 4, 11, 12 (dependem de medicao).
- ADN (NFS-e) limits: LOW — apenas fonte nao oficial e medicao do usuario.
- NF-e (SEFAZ) rules: MEDIUM-HIGH — NT lido localmente, versao 1.15 (2022); versoes posteriores podem mudar detalhes.

**Research date:** 2026-12-02
**Valid until:** 2026-12-16 para o lado NF-e (NT pode ser revisado; confirmar a versao vigente); 2026-12-31 para o lado ADN e codigo.
