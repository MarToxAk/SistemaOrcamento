---
quick_id: 261208-dlg
description: corrigir NF-e homologacao (hom1) e CAs publicas da SEFAZ
date: 2026-12-08
---

# Quick 261208-dlg: NF-e da Receita - homologacao em hom1 e CAs publicas

## Contexto (teste real em 2026-12-08, sem gravar nada)
- `hom.nfe.fazenda.gov.br` responde HTTP 404 para NFeDistribuicaoDFe e NFeRecepcaoEvento4. O servico de homologacao do Ambiente Nacional fica em `hom1.nfe.fazenda.gov.br` (consulta retornou cStat 137; ciencia com chave ficticia foi lida e recusada com cStat 617).
- `hom1` usa cadeia SERPRO (AC SERPRO AR46 OV TLS CA 2025, raiz GlobalSign R46) e nao envia o intermediario.
- `www.nfe.fazenda.gov.br` (evento de ciencia em producao) usa Let's Encrypt com a raiz nova ISRG Root YR, ausente no Node da imagem.
- `www1` (distribuicao em producao) envia o intermediario SERPRO e a raiz R46 ja esta no Node.

## Tarefas
1. URLs de homologacao de distribuicao e evento -> `hom1.nfe.fazenda.gov.br`. Producao nao muda.
2. Novo `sefaz-ca.util.ts` com as duas CAs publicas (ISRG Root YR e AC SERPRO AR46 OV TLS CA 2025), conferidas contra as cadeias reais.
3. `montarOpcoesTls` passa a usar SEMPRE raizes do Node + CAs da SEFAZ (+ `NFE_DISTRIBUICAO_CA_PEM` opcional). Verificacao do servidor continua obrigatoria.
4. Ajustar testes; `tsc` e jest da pasta nfse.

## Fora do escopo
Ligar `NFE_DISTRIBUICAO_ATIVA`, certificado A1 do Box.
