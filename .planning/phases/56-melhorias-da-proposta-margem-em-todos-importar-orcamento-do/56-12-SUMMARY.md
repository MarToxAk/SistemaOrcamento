---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 12
subsystem: ui
tags: [nextjs, react, propostas, cliente-digitado, chatwoot, postmessage]

requires:
  - phase: 56-05
    provides: acesso aberto com chave interna nas rotas de propostas e rota de busca de clientes do Athos
  - phase: 56-09
    provides: contrato de tipos do frontend (tipos.ts) e checagens .mjs do padrao da fase
provides:
  - Painel de cliente com duas origens: cliente do Athos (busca) ou cliente digitado (clienteOverride)
  - ClienteDigitado: formulario que preserva as chaves nao editadas do objeto de sobrescritas
  - chatwoot-contato.ts puro (extrairContatoChatwoot, montarConsultaCliente, contatoDaMensagem) com checagem executavel
  - SugestaoClienteChatwoot: sugestao do cliente da conversa com confirmacao manual de um clique
affects: [56-13]

actuals:
  tokens: 8200
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "Modulo puro sem imports e so com sintaxe apagavel, importado direto pela checagem .mjs (Node >= 22.18)"
    - "Mesclagem de sobrescritas sobre o ULTIMO objeto enviado (ref), pois o servidor troca o objeto inteiro a cada PATCH"
    - "Mensagem do Chatwoot so vale com event.source === window.parent (comparacao estrita; nulo/indefinido nunca conta)"

key-files:
  created:
    - apps/frontend/src/app/propostas/_componentes/cliente-digitado.tsx
    - apps/frontend/src/app/propostas/_componentes/sugestao-cliente-chatwoot.tsx
    - apps/frontend/src/app/propostas/_shared/chatwoot-contato.ts
    - apps/frontend/scripts/checar-propostas-chatwoot.mjs
  modified:
    - apps/frontend/src/app/propostas/_componentes/cliente-painel.tsx

key-decisions:
  - "identifier do contato do Chatwoot so vira documento se parecer CPF/CNPJ (sem +, 11 ou 14 digitos) e nao for o telefone do contato; evita telefone de 11 digitos virar CPF"
  - "Consulta do Athos usa so documento OU nome (documento tem prioridade); sem retorno por documento nao ha segunda consulta por nome, o operador usa a busca normal"
  - "O resumo do cliente digitado aparece no modo somente leitura e no modo busca do Athos; no modo digitado o proprio formulario mostra os valores"
  - "A resposta de /api/athos/clientes nao traz cidade (so codigoMunicipio e uf); a sugestao mostra a cidade apenas se vier"

patterns-established:
  - "Sugestao externa nunca chama onSelecionar sem clique do operador"
  - "Fora de iframe o componente de sugestao nao renderiza nem registra ouvinte"

requirements-completed: [P56-G3, P56-A3]

coverage:
  - id: G3
    description: "Painel de cliente aceita cliente do Athos (busca) ou cliente digitado gravado em clienteOverride, preservando as chaves nao editadas; texto de ajuda diz que gerar exige so o nome e lancar no Athos exige cliente do Athos"
    requirement: P56-G3
    verification:
      - kind: typecheck
        ref: "npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json"
        status: pass
    human_judgment: true
    rationale: "Fluxo de tela (alternar origem, digitar, sair do campo e ver o PATCH) sem teste de interface; precisa de olhar humano no navegador"
  - id: A3-parser
    description: "extrairContatoChatwoot, montarConsultaCliente e contatoDaMensagem: nome, documento 11/14 digitos, prioridade do documento, contato so com telefone sem consulta, origem diferente do pai recusada, entradas invalidas sem lancar"
    requirement: P56-A3
    verification:
      - kind: unit
        ref: "apps/frontend/scripts/checar-propostas-chatwoot.mjs (27 casos OK)"
        status: pass
    human_judgment: false
  - id: A3-sugestao
    description: "Dentro do Chatwoot a tela pede os dados do contato, procura no Athos e lista candidatos; anexar exige clique em Usar este cliente; fora do iframe nada aparece"
    requirement: P56-A3
    verification:
      - kind: typecheck
        ref: "npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json"
        status: pass
    human_judgment: true
    rationale: "Integracao real com o iframe do Chatwoot e com o Athos nao e exercitada por teste automatizado"

duration: 20min
completed: 2026-11-28
status: complete
plan_head_before: 372daf93c957b7f21bf285535bd66c8830eddfa3
plan_head_after: 40cf11de21533a65f820a200dfb3f2d9f9a7130e
commits: 4
---

# Phase 56 Plan 12: Cliente digitado e sugestao do Chatwoot Summary

**Painel de cliente com escolha entre cliente do Athos e cliente digitado (gravado em clienteOverride sem perder chaves), mais sugestao do cliente da conversa dentro do Chatwoot com origem validada contra window.parent e confirmacao manual de um clique.**

## Accomplishments

- `cliente-digitado.tsx`: formulario com razao social (destacada como obrigatoria para gerar), CPF/CNPJ, logradouro, numero, complemento, bairro, cidade, UF (caixa alta) e CEP, nas mesmas chaves e limites do `orgao-painel`. Cada campo grava ao sair, mesclando com o ultimo objeto enviado (ref) e enviando `{ clienteOverride }` (ou `null` quando vazio); campo vazio remove a chave; erro reverte a base da mesclagem.
- `cliente-painel.tsx`: sem cliente do Athos e em rascunho, controle segmentado "Cliente do Athos" / "Cliente sem cadastro (digitar)"; o modo digitado abre sozinho quando ja ha `clienteOverride.razaoSocial`; resumo do cliente digitado (com "nao informado") tambem no modo somente leitura; a frase que exigia cliente do Athos para gerar foi trocada por "Gerar exige ao menos o nome do cliente. Lancar no Athos exige cliente do Athos." Com cliente do Athos o comportamento (trocar e remover) segue igual.
- `chatwoot-contato.ts` (puro): acha o contato nos mesmos lugares da tela de orcamento, extrai nome/documento/email/telefone sem lancar, monta a consulta `take=5` com `documento` ou `nome` (3+ caracteres) e valida a origem por igualdade estrita com o pai.
- `checar-propostas-chatwoot.mjs`: 27 casos executaveis (RED comprovado antes da implementacao).
- `sugestao-cliente-chatwoot.tsx`: so renderiza e so registra ouvinte dentro de iframe; processa apenas `contatoDaMensagem({ source: event.source, pai: window.parent, data })`; pede os dados ao Chatwoot pelas duas formas de postMessage (com `targetOrigin` do `document.referrer` quando valido, senao "*") e repete uma vez apos 1,2 s; consulta `/api/athos/clientes` abortando a anterior; lista ate 5 candidatos com "Usar este cliente"; mensagens para nenhum resultado, erro de rede e contato so com telefone (nada exibido).

## Task Commits

1. **Task 1 (tracer): cliente digitado ponta a ponta no painel** - `0273f4c` (feat). Gate do tracer: verify automatizado reexecutado (tsc e checagem de formatadores, ambos 0) antes de expandir.
2. **Task 2 RED: checagem do parser** - `34db8ea` (test)
3. **Task 2 GREEN: parser puro de contato** - `4480059` (feat)
4. **Task 3: sugestao do Chatwoot com confirmacao** - `40cf11d` (feat)

## Verification

- `npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json`: exit 0, sem `error TS`.
- `node apps/frontend/scripts/checar-propostas-chatwoot.mjs`: exit 0, 27 linhas OK.
- `node apps/frontend/scripts/checar-propostas-formatadores.mjs` e `checar-propostas-rotas.mjs`: exit 0.
- ESLint nao esta configurado no frontend (sem `eslint.config.*`); nao executado.

## Deviations from Plan

None - plan executed exactly as written.

Observacoes (nao sao desvios): a resposta de `/api/athos/clientes` nao tem `cidade` (so `codigoMunicipio` e `uf`), entao a sugestao mostra nome e documento mascarado e a cidade apenas se o servidor passar a enviar. Se o operador escolher um cliente do Athos com `clienteOverride` ja preenchido, a sobrescrita continua valendo no PDF (comportamento do servidor, visivel em "Dados do orgao > Sobrescrever dados no PDF").

## Known Stubs

None.

## Threat Flags

None. A mitigacao dos tres riscos do plano esta implementada: T-56-36 (origem `=== window.parent` e payload valido, casos de recusa no `.mjs`), T-56-37 (so lista candidatos, anexar exige clique, telefone sozinho nao sugere) e T-56-38 (nome/documento so vao para `/api/athos/clientes`; ao Chatwoot so vai o pedido padrao de fetch-info).

## Self-Check: PASSED

- FOUND: cliente-digitado.tsx, sugestao-cliente-chatwoot.tsx, chatwoot-contato.ts, checar-propostas-chatwoot.mjs
- FOUND commits: 0273f4c, 34db8ea, 4480059, 40cf11d
