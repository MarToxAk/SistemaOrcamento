---
status: testing
phase: 57-assinatura-digital-icp-brasil
source: [57-VERIFICATION.md]
started: 2026-11-29T00:44:48Z
updated: 2026-11-29T00:44:48Z
---

## Current Test

number: 1
name: PDF assinado aprovado no validar.iti.gov.br com o certificado real
expected: |
  Com PROPOSTA_ASSINATURA_ATIVA=true (e NFSE_NACIONAL_CERT_PEM/KEY_PEM no Portainer), gerar uma proposta de teste com dados ficticios, baixar o PDF e enviar em validar.iti.gov.br: assinatura aprovada com o e-CNPJ da Bom Custo. Se nao aprovar, trocar PROPOSTA_ASSINATURA_PERFIL (padrao -> sem-politica -> pbad) e repetir com nova proposta (57-ROTEIRO-ATIVACAO.md secao 6).
awaiting: user response

## Tests

### 1. PDF assinado aprovado no validar.iti.gov.br com o certificado real
expected: Assinatura aprovada com o e-CNPJ da Bom Custo; se nao, trocar o perfil na ordem padrao, sem-politica, pbad e registrar o vencedor.
result: [pending]

### 2. PDF no leitor (Adobe/navegador)
expected: Painel de assinaturas mostra a assinatura da empresa valida, sem aviso de alteracao; texto "Assinado digitalmente por ..." legivel no rodape da ultima pagina, sem sobrepor o rodape.
result: [pending]

### 3. Selo e avisos na tela /propostas
expected: Selo "Assinado digitalmente" na lista e no cabecalho da proposta assinada; proposta antiga mostra o motivo de nao estar assinada; aviso amarelo quando o certificado vence em menos de 30 dias.
result: [pending]

## Summary

total: 3
passed: 0
issues: 0
pending: 3
skipped: 0
blocked: 0

## Gaps
