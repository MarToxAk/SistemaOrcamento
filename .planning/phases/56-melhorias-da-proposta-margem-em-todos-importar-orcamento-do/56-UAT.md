---
status: testing
phase: 56-proposta-dinamica-sem-athos
source: [56-VERIFICATION.md]
started: 2026-11-28T21:34:18Z
updated: 2026-11-28T21:34:18Z
---

## Current Test

number: 1
name: Sugestao de cliente dentro do Chatwoot
expected: |
  Abrindo /propostas/<id> dentro de uma conversa do Chatwoot aparece a sugestao do cliente do Athos (nome/documento do contato); nada e anexado sem clicar em "Usar este cliente"; contato so com telefone nao gera sugestao e cai na busca normal. Fora do Chatwoot a sugestao nao aparece.
awaiting: user response

## Tests

### 1. Sugestao de cliente dentro do Chatwoot
expected: Dentro do Chatwoot aparece a sugestao do cliente do Athos; nada e anexado sem o clique em "Usar este cliente"; contato so com telefone cai na busca normal; fora do Chatwoot a sugestao nao aparece.
result: [pending]

### 2. Colar a lista real da Secretaria de Educacao e gerar o PDF P-NNNN
expected: Colar a lista (ex.: 12 brinquedos) cria todas as linhas com nome e quantidade; preencher custos, aplicar margem em todos e gerar; o PDF sai com numero proprio P-NNNN, data/hora de Brasilia, codigo em branco nos avulsos e total certo; nada e lancado no Athos (NAO clicar em "Lancar no Athos"). Uma proposta antiga lancada na Fase 55 continua mostrando o numero do Athos no PDF.
result: [pending]

### 3. Acesso sem senha em janela anonima
expected: Em janela anonima, /propostas e /propostas/<id> abrem sem senha e o menu Propostas aparece; /configuracoes/propostas (dados bancarios) continua pedindo a senha.
result: [pending]

### 4. Concorrencia em banco real (editar x gerar)
expected: Com o sistema rodando no banco real, dar duplo clique em "Gerar proposta" (ou editar um item enquanto gera): um sucesso e um aviso de conflito (409); nenhum numero pulado; depois de gerada a proposta nao muda mais.
result: [pending]

## Summary

total: 4
passed: 0
issues: 0
pending: 4
skipped: 0
blocked: 0

## Gaps
