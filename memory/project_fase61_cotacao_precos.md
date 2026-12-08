---
name: project_fase61_cotacao_precos
description: Fase 61 cotacao de precos (fornecedores e concorrentes) - decisoes de 2026-12-05; IA fica fora do sistema via CSV
metadata:
  type: project
---

Fase 61 criada em 2026-12-05: cotacao de precos para papelaria e Box (fornecedores para compra + concorrentes/sites como referencia de preco de venda).

Decisoes do usuario (2026-12-05):
- **O sistema nao chama IA.** Exporta um CSV modelo e importa o CSV preenchido, no mesmo padrao do CSV da proposta (Fase 58, `apps/frontend/src/app/propostas/_shared/importar-csv.ts`). O operador usa uma IA externa para ler as respostas dos fornecedores (mensagem, planilha, PDF, foto).
- **Concorrentes/sites tambem via CSV** preenchido por IA externa; sem scraping nem API de site.
- **Associacao ao produto do Athos igual a proposta** (busca no Athos, item avulso permitido).
- Mostrar ultimo custo pago no Athos e fornecedor, com alerta se a cotacao vier mais cara.
- Envio da cotacao pelo Chatwoot (WhatsApp) e e-mail; gera pedido de compra (PDF/mensagem) por fornecedor vencedor, **sem lancar no Athos**.
- Nao usar codigo do repositorio Cotai (sem licenca); so a ideia.

Decisoes 2026-12-08 (rodada 3): ultimo preco pago combina Athos + notas de compra NF-e da SEFAZ e mostra o mais recente (1c); sistema sugere fornecedores que ja venderam o item e o operador confirma (2b); fornecedor puxa do Athos e completa no sistema (3c); compras e concorrentes na mesma fase (4b). Contexto completo em `.planning/phases/61-*/61-CONTEXT.md`.

**Planejada em 2026-12-08:** 21 planos (61-01..61-21) em 8 ondas, plan-checker sem bloqueios na rodada 2; commit na branch local `docs/fase-61-planejamento` (ainda sem push). Proximo: `/gsd-execute-phase 61`. Pontos humanos: 61-02 precisa do clone `athos-teste` (127.0.0.1:5440); 61-07 confirmar instalacao do exceljs 4.4.0; 61-16 criar caixa Chatwoot de fornecedores, credenciais COTACAO_SMTP_* do comercial@ e responder `UAT COT-08 whatsapp/email` e `UAT COT-13 link` PASS|FAIL.

**Why:** usuario prefere controlar a IA por fora (sem custo/chave no sistema) e reaproveitar o fluxo que ja conhece da proposta.
**How to apply:** no discuss/plan da Fase 61 nao propor integracao de IA nem scraping; projetar o formato do CSV de exportacao/importacao. Relacionado: [[project_proposta_atacado_orgao_publico]].
