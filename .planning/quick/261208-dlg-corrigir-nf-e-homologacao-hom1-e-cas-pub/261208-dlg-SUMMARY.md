---
quick_id: 261208-dlg
status: complete
date: 2026-12-08
---

# Quick 261208-dlg: NF-e da Receita - homologacao em hom1 e CAs publicas

## Feito
- URLs de homologacao da distribuicao DF-e e do evento de ciencia: `hom.nfe` (HTTP 404) -> `hom1.nfe.fazenda.gov.br`. Producao inalterada (`www1` distribuicao, `www` evento).
- `sefaz-ca.util.ts`: CAs publicas ISRG Root YR (Let's Encrypt, raiz de `www.nfe`/`hom.nfe`) e AC SERPRO AR46 OV TLS CA 2025 (intermediario que `hom1` nao envia).
- `montarOpcoesTls`: sempre raizes do Node + CAs da SEFAZ (+ `NFE_DISTRIBUICAO_CA_PEM` opcional); `rejectUnauthorized` continua true.

## Verificado
- jest `src/modules/integrations/nfse`: 21 suites, 377 testes ok; `tsc --noEmit` ok.
- TLS real: antes so `www1` era confiavel; com as CAs, `www1`, `hom1`, `www` e `hom` sao confiaveis.
- Teste em homologacao na papelaria (script, sem gravar no banco): distribuicao em `hom1` respondeu cStat 137; ciencia com chave ficticia foi assinada, lida e recusada com cStat 617 (nada registrado).

## Pendente (fora do escopo)
- Ligar `NFE_DISTRIBUICAO_ATIVA` em producao (papelaria primeiro).
- Box sem certificado A1 (`NFSE_NACIONAL_CERT_PEM/KEY/CNPJ` vazios).
