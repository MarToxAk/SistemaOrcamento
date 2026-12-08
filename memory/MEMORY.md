# Memory Index

- [NFS-e iiBrasil - Integração](nfse-iibrasil-integracao.md) — HISTORICO/descontinuado (removido na Fase 54): referência de notas antigas, template XML e lógica de fallback de município; o emissor atual é a NFS-e Nacional
- [NFS-e Nacional (Sefin) - Integração](nfse-nacional-sefin-integracao.md) — Emissão automática via API do governo: código pronto, certificado A1 configurado/validado, mas BLOQUEADO por cadastro do município (erro E0084) até habilitação do CNPJ em Ilhabela entrar em vigor 01/09/2026
- [Visão Geral do Projeto](project-overview.md) — Arquitetura geral, tecnologias, workspaces e propósito do Sistema de Orçamento BomCusto
- [Backend — Arquitetura NestJS](backend-architecture.md) — Estrutura de módulos, entry point, configuração global e convenções do backend NestJS
- [Módulo de Orçamentos (Quotes)](quotes-module.md) — Endpoints, lógica de negócio, geração de PDF e fluxo de aprovação do módulo principal
- [Schema do Banco de Dados (Prisma)](database-schema.md) — Modelos, enums, relacionamentos e índices do banco PostgreSQL via Prisma
- [Frontend — Arquitetura Next.js](frontend-architecture.md) — Páginas, rotas de API, componentes e configuração do frontend Next.js 14
- [Pacote Compartilhado (@bomcusto/shared)](shared-package.md) — Tipos TypeScript compartilhados entre backend e frontend
- [Integração Athos ERP](integration-athos.md) — Conexão read-only direta no banco PostgreSQL do ERP legado Athos
- [Integração Chatwoot CRM](integration-chatwoot.md) — Envio de mensagens, sync de contatos e envio de PDF de orçamentos via Chatwoot
- [Integração EFI Pay (Pagamentos PIX)](integration-efi.md) — Geração de cobranças PIX, parcelamentos e recebimento de webhooks de pagamento
- [Integração PDV](integration-pdv.md) — Leitura read-only do banco do PDV para importação de dados de venda
- [Infraestrutura e Deploy](infra-deployment.md) — Docker, CI/CD GitHub Actions, Nginx, Tailscale VPN e configuração de produção

## Preferências e referências (migradas da memória automática do Claude)

- [Idioma preferido](feedback_idioma.md) — Sempre responder em português brasileiro
- [Sem AskUserQuestion](feedback_askuserquestion.md) — Usar perguntas em texto numerado, nunca AskUserQuestion
- [Não mexer no código sem pedido](feedback_nao_mexer_codigo.md) — Perguntas how-to querem explicação, não edição
- [Athos roda PostgreSQL 9.0.5](athos_postgres_9_0_5.md) — versão antiga; usar pg_catalog, sem pg_sequence_last_value
- [URLs do projeto](project_urls.md) — VPS orcamentoapi.bomcustoilhabela.com.br primeiro, fallback localhost:4000
- [Fase 52 CSAT + recompensa](project_fase52_csat_recompensa.md) — decisoes tomadas (2026-11-22); fase criada no roadmap, proximo: /gsd-discuss-phase 52
- [Proposta atacado/orgao publico](project_proposta_atacado_orgao_publico.md) — pedida 2026-11-27; desde 2026-11-28 montada sem Athos (itens avulsos, numero proprio, lancar no Athos opcional)
- [Agentes em ingles](feedback_agentes_ingles.md) — subagentes trabalham/reportam em ingles (menos tokens); usuario segue em portugues
- [Fase 61 cotacao de precos](project_fase61_cotacao_precos.md) — IA fora do sistema via CSV; implementada na branch feat/fase-61-cotacao (2026-12-08), falta deploy e ativacao por loja (roteiro 61-ROTEIRO-ATIVACAO.md); nunca escreve no Athos
