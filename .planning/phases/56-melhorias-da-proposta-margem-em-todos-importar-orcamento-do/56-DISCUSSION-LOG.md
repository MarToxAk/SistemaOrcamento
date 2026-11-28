# Phase 56: Melhorias da proposta - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-28
**Phase:** 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
**Areas discussed:** Importar orcamento do Athos, Acesso sem senha (Chatwoot)

---

## Importar orcamento do Athos

| Option | Description | Selected |
|--------|-------------|----------|
| Preco do orcamento (valoritem) | Mesmo preco que o cliente ja viu | |
| Preco atual do cadastro | Igual a adicionar item; sempre atualizado | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| Embutir desconto no preco unitario | Valor liquido vira o preco | |
| Ignorar desconto | Preco cheio; ajusta depois por margem/valor | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| Guardar idorcamentoOrigem (recomendado) | Coluna aditiva, mostra na tela/lista, nao no PDF | ✓ |
| Nao guardar | | |

**User's choice:** 1b, 2b, 3 ok

---

## Acesso sem senha (Chatwoot)

| Option | Description | Selected |
|--------|-------------|----------|
| Abrir no Chatwoot preenchendo cliente nesta fase | postMessage fetch-info como /orcamento/novo | ✓ |
| Deixar para depois | | |

**User's choice:** 4a

---

## Decided autonomously

[auto] [Margem] — Q: "Rota de aplicar em todos" → Selected: "POST :id/aplicar-margem substitui aplicar-percentual" (reversible technical — decided autonomously: so o frontend do sistema chama)
[auto] [Margem] — Q: "Limites da margem" → Selected: "regras do D-31" (reversible technical — decided autonomously: regra local do util)
[auto] [Margem] — Q: "Itens ja salvos com PERCENTUAL" → Selected: "preco gravado mantido, tipo legado so leitura" (reversible technical — decided autonomously: ajusteTipo e texto livre)
[auto] [Importar] — Q: "Onde importar" → Selected: "so nova proposta" (reversible technical — decided autonomously: botao e rota novos)
[auto] [Importar] — Q: "Custo e nome" → Selected: "do cadastro atual (D-12)" (reversible technical — decided autonomously: reusa adicionarItem)
[auto] [Importar] — Q: "Cliente" → Selected: "idcliente do orcamento quando houver" (reversible technical — decided autonomously: editavel depois)
[auto] [Importar] — Q: "Orcamento cancelado ou vendido" → Selected: "importa com aviso" (reversible technical — decided autonomously: so leitura)

## Claude's Discretion

- Layout do botao/modal de importacao e aviso de itens pulados; produto ilegivel e pulado com aviso.

## Deferred Ideas

- Debito SQL_LER_PRODUTOS da Fase 44.
