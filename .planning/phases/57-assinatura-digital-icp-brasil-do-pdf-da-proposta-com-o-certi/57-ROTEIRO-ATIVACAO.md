# Fase 57 - Roteiro de ativacao e UAT da assinatura digital do PDF da proposta

**Quem executa:** somente o usuario (Diego). Nenhum agente le o certificado A1 real, liga a flag, altera env de producao ou envia
arquivo ao site do governo. A fase foi entregue com a assinatura **desligada**; este roteiro e o unico caminho para ligar e provar
que o **validar.iti.gov.br** aceita a assinatura (decisao D-16).

**Regras deste roteiro:**

- A flag so e ligada no **Portainer** (stack do backend). Nenhum arquivo versionado liga a assinatura.
- Nunca cole certificado, chave privada ou senha em chat, issue, commit ou neste arquivo.
- URL da API: `https://orcamentoapi.bomcustoilhabela.com.br` primeiro; se nao responder, `http://localhost:4000` (no proprio servidor).

---

## 1. O que esta pronto

- A assinatura digital ICP-Brasil (PAdES, com o e-CNPJ A1 da Bom Custo) esta implementada e **desligada por padrao**.
- **Somente o PDF oficial** da proposta e assinado (na emissao e na regeneracao a partir do mesmo snapshot). A **previa nunca e assinada**.
- Propostas **ja emitidas antes** da fase continuam com o arquivo guardado como esta; nao sao reassinadas (D-07).
- Com a flag ligada, o arquivo guardado no bucket ja e o assinado. Se a assinatura falhar, a proposta continua emitida e o download
  responde "PDF indisponivel" ate o problema ser corrigido; o sistema nunca entrega o PDF sem assinatura com a flag ligada (D-08, D-14).
- A ultima pagina ganha um rodape discreto com o nome da empresa, o CNPJ e a data/hora de Brasilia, alem do campo de assinatura no arquivo.

## 2. Antes de ligar

1. No Portainer, confirme que `NFSE_NACIONAL_CERT_PEM` e `NFSE_NACIONAL_KEY_PEM` estao preenchidas. E o **mesmo** e-CNPJ A1 da NFS-e;
   **nao ha segredo novo** (D-01).
2. Confirme que `PROPOSTA_ASSINATURA_ATIVA` esta `false` (ou ausente).
3. Opcional: `PROPOSTA_ASSINATURA_CADEIA_PEM` com **somente os certificados publicos** das intermediarias ICP-Brasil, em uma linha com
   `\n` literal, como nas variaveis da NFS-e (D-13). Nunca coloque chave privada nessa variavel.
4. Confirme o deploy do codigo da fase (migration `pdfAssinado` aplicada no bootstrap, logs do backend sem
   `DB_READINESS_FAILED` nem `MIGRATION_DEPLOY_FAILED`) seguindo `deploy/UPDATE_RUNBOOK.md`.

## 3. Ligar

1. Na stack do Portainer, defina `PROPOSTA_ASSINATURA_ATIVA=true` e faca o redeploy do backend.
2. Para **desligar** (rollback), volte para `PROPOSTA_ASSINATURA_ATIVA=false` e faca o redeploy. Somente o texto exato `true` liga;
   qualquer outro valor deixa o PDF oficial sem assinar.

## 4. Gerar uma proposta de teste

1. Em `/propostas`, crie uma proposta com **cliente ficticio** e um **total pequeno** (nada de dados reais de cliente).
2. Gere a proposta e baixe o PDF.
3. Abra a **ultima pagina** e confira o rodape: "Assinado digitalmente por ... CNPJ ... em DD/MM/AAAA HH:MM (horário de Brasília)".
   Ele deve estar **legivel** e **nao pode sobrepor** o rodape do Chromium ("Proposta comercial nº P-NNNN - ...").
4. Abra o **painel de assinaturas** do leitor de PDF: deve aparecer uma assinatura da empresa e o documento nao deve aceitar alteracoes.

## 5. Validar no ITI

1. Acesse **https://validar.iti.gov.br** e envie o PDF baixado no passo 4.
2. Esperado: a assinatura aparece como **valida/aprovada** para o e-CNPJ da Bom Custo ("Documento com assinaturas validas").
3. **Atencao:** o arquivo e enviado a um servico publico do governo. Envie **somente a proposta de teste com dados ficticios**,
   nunca uma proposta real de cliente (D-16).

## 6. Se nao for aprovado

Troque `PROPOSTA_ASSINATURA_PERFIL` no Portainer **nesta ordem**, fazendo o redeploy a cada troca:

1. `padrao` (ETSI.CAdES.detached com a politica AD-RB v1.1; e o default);
2. `sem-politica`;
3. `pbad` (Filter PBAD_PAdES / SubFilter PBAD.PAdES).

A cada troca **gere uma proposta NOVA de teste** (arquivos antigos nao sao reassinados) e valide de novo no passo 5.
Anote abaixo o **perfil vencedor** e avise a equipe para que ele vire o padrao no codigo e no `.env.example`.

## 7. Se o leitor de PDF disser "identidade desconhecida"

O leitor pode nao confiar por padrao na raiz ICP-Brasil. Os ajustes usuais sao:

- colocar as **intermediarias publicas** em `PROPOSTA_ASSINATURA_CADEIA_PEM` e fazer o redeploy;
- importar a **AC Raiz ICP-Brasil** no leitor (Adobe Reader: Preferencias > Assinaturas > Identidades e certificados confiaveis).

O aviso de "cadeia incompleta" no log do backend aponta para a mesma variavel (D-13).

## 8. Mensagens que voce pode ver

| Mensagem | O que significa e o que fazer |
|----------|-------------------------------|
| "certificado A1 vencido" | Renove o certificado A1 no Portainer. A proposta continua emitida; o download tenta assinar de novo (D-08). |
| "Certificado A1 vence em N dia(s)." | Aviso no log e na tela quando faltam menos de 30 dias. Programe a renovacao (D-09). |
| Motivo "desligada" | `PROPOSTA_ASSINATURA_ATIVA` nao esta `true`. |
| Motivo "sem certificado" | As variaveis `NFSE_NACIONAL_*` nao estao disponiveis para o backend. |
| Motivo "emitida antes da assinatura" | Proposta emitida antes da fase ou com a flag desligada; o arquivo guardado nao e reescrito. |
| Motivo "assinatura pendente" | A assinatura falhou na emissao; o download tenta assinar de novo. |

## 9. Checklist

- [ ] Secao 2: `NFSE_NACIONAL_CERT_PEM` e `NFSE_NACIONAL_KEY_PEM` conferidas; flag em `false` antes de ligar
- [ ] Secao 2 (opcional): `PROPOSTA_ASSINATURA_CADEIA_PEM` preenchida so com certificados publicos
- [ ] Secao 3: `PROPOSTA_ASSINATURA_ATIVA=true` no Portainer e redeploy feito
- [ ] Secao 4: proposta de teste (cliente ficticio) gerada e PDF baixado
- [ ] Secao 4: rodape "Assinado digitalmente" legivel, sem sobrepor o rodape do Chromium
- [ ] Secao 4: painel de assinaturas do leitor mostra a assinatura da empresa
- [ ] Secao 5: PDF de teste enviado ao validar.iti.gov.br e aprovado
- [ ] Secao 6 (se preciso): perfis testados na ordem `padrao`, `sem-politica`, `pbad`, com proposta nova a cada troca
- [ ] Tela: selo "Assinado digitalmente" na lista e no cabecalho so da proposta assinada; proposta antiga mostra o motivo, sem selo
- [ ] Aviso de vencimento do certificado conferido (se faltar menos de 30 dias)

**Data da validacao:** ____ / ____ / ________

**Perfil vencedor (`PROPOSTA_ASSINATURA_PERFIL`):** ______________________

**Observacoes:** ________________________________________________

---

## Verificacao automatica da fase

**Data:** 2026-11-28. **Node do host:** v22.22.1. **Node do container:** v20.20.2 (`node:20-bookworm-slim`).

Resultado do gate automatico (todos aprovados; nenhum comando tocou `orcamento-postgres` (5435), `athos-teste` (5440) nem o Athos de producao):

- Aprovado: suite completa do backend no host (Node 22): 142 suites passaram (9 puladas por serem smokes/integracao com flag),
  **2852 testes passaram**, 53 pulados, 0 falhas.
- Aprovado: testes de assinatura e do service de PDF no container **Node 20** (`propostas-assinatura.util.test.ts` e
  `propostas-pdf.service.test.ts`): 2 suites, 98 testes passaram (linha separada, runtime de producao e do CI).
- Aprovado: `tsc -p tsconfig.json --noEmit` do backend (inclui testes), sem `error TS`.
- Aprovado: build do backend (`tsc -p tsconfig.build.json`).
- Aprovado: build do frontend (`next build`), sem "Failed to compile" nem "Type error".
- Aprovado: as tres checagens `.mjs` do frontend (`checar-propostas-rotas`, `-formatadores`, `-chatwoot`), **somente no host Node 22**
  (exigem Node >= 22.18; no Node 20 elas imprimem SKIP, por isso nao rodam no container). Nenhuma linha SKIP e as linhas
  `OK estadoVisualAssinatura ...` presentes.
- Aprovado: smoke do PDF com Chromium real (`propostas-pdf.smoke.test.ts`): 3 testes passaram, 0 pulados.
- Aprovado: smoke da assinatura com Chromium real (`propostas-assinatura.smoke.test.ts`): 2 testes passaram, 0 pulados
  (certificados gerados no proprio teste; nunca o certificado real).
- Aprovado: `prisma validate` (schema valido).
- Aprovado: `npm ci --dry-run --ignore-scripts` (package-lock em sincronia com os package.json).

Ponto aberto (guarda de segredos da tarefa 1): `git grep --untracked -q -e "-----BEGIN [A-Z ]*PRIVATE KEY-----" -- apps .planning`
saiu com codigo 0 (esperado 1) porque duas linhas de teste do plano 57-04 usam o texto falso `-----BEGIN ...PRIVATE KEY-----` (marcador partido) como
canario de vazamento (`propostas.service.test.ts` linha 1141 e `propostas.gerar.test.ts` linha 290). Sao so o cabecalho dentro de uma
mensagem de erro simulada, sem corpo de chave; nenhuma chave real foi encontrada. Decisao do orquestrador: reescrever o canario no
plano 04 ou restringir a guarda a exigir o corpo base64.

Pendente para o UAT de fim de fase (exigem o certificado real, o site do ITI e um navegador; **nao executados aqui**):

- [ ] Validar o PDF assinado de uma proposta de teste em validar.iti.gov.br (e girar o perfil se preciso, secao 6).
- [ ] Abrir o PDF no leitor: rodape legivel sem sobrepor o rodape do Chromium e painel de assinaturas com a assinatura da empresa.
- [ ] Conferir na tela `/propostas` o selo "Assinado digitalmente" (lista e cabecalho), o motivo da proposta antiga e o aviso de vencimento do certificado.
