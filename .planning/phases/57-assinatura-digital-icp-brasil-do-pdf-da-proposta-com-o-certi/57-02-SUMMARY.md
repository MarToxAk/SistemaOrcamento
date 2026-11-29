---
phase: 57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi
plan: 02
subsystem: propostas-pdf
tags: [pades, icp-brasil, fail-closed, certificate-validity, signature-profile, chain, config]

requires:
  - phase: 57-01
    provides: CadesPemSigner, assinarPdf, PERFIS, carregarParPemNfseNacional/lerPemOpcional, fixture de certificado
provides:
  - resolverConfigAssinatura (DESLIGADA | SEM_CERTIFICADO | INVALIDA | PRONTA) com flag exata, validade, perfil e cadeia
  - inspecionarCertificado (OK | VENCENDO | VENCIDO | AINDA_NAO_VALIDO) e descreverEstadoAssinatura / EstadoAssinaturaServidor
  - PropostasPdfService.assinarSeAtivo fail-closed (D-08) e estadoAssinatura() publico para o detalhe (plano 04)
affects: [57-04, 57-05, 57-07]

actuals:
  tokens: 10800
  tasks: 2
  commits: 2
plan_head_before: 490142dee871c2fa9d90c0f9be0df245c404306b
plan_head_after: 83f5a4918816a37683f473b1621f9643af5cc8fa
commits: 2

tech-stack:
  added: []
  patterns:
    - "Uniao discriminada de configuracao com vocabulario FECHADO de motivos/avisos (nenhum texto de excecao, PEM ou caminho em valores retornados)"
    - "Funcoes puras que nunca logam e nunca lancam; o service decide log e erro"
    - "Um unico agora por assinatura (validade do certificado, texto visivel e /M)"

key-files:
  created: []
  modified:
    - apps/backend/src/modules/propostas/propostas-assinatura.util.ts
    - apps/backend/src/modules/propostas/propostas-assinatura.util.test.ts
    - apps/backend/src/modules/propostas/__fixtures__/certificado-teste.ts
    - apps/backend/src/modules/propostas/propostas-pdf.service.ts
    - apps/backend/src/modules/propostas/propostas-pdf.service.test.ts

key-decisions:
  - "Dias restantes por floor (inteiros): 12 dias e meio = 12; aviso 'Certificado A1 vence em N dia(s).' quando faltam menos de 30 dias"
  - "Leitura da flag fica DENTRO do try de resolverConfigAssinatura: se o ConfigService explodir, o resultado e INVALIDA (503), nunca 'desligada' silenciosa"
  - "Cadeia ilegivel em PROPOSTA_ASSINATURA_CADEIA_PEM vira aviso e assina sem ela (a cadeia e opcional); folha/chave/validade invalidas sao fail-closed"
  - "Flag ligada sem certificado segue D-02: sai sem assinatura, assinado false, aviso no log (nao e 503)"

patterns-established:
  - "Service so mapeia a uniao em log + PropostaError; toda decisao de configuracao mora no util"

requirements-completed: [P57-S1, P57-S2, P57-S4, P57-S5, P57-S7]

coverage:
  - id: D1
    description: "Flag exata 'true' (D-02): desligada ou ligada sem par PEM guarda o PDF renderizado, assinado false, sem lancar"
    requirement: "P57-S2"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.service.test.ts#flag e ausencia de certificado (D-02)"
        status: pass
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-assinatura.util.test.ts#resolverConfigAssinatura (D-02)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Falha segura (D-08/D-09): certificado vencido, ainda nao valido, chave que nao confere, RSA < 2048, nao-RSA, PEM ilegivel ou erro da biblioteca viram 503 PDF_INDISPONIVEL ANTES de armazenar, sem PEM/caminho/texto de biblioteca"
    requirement: "P57-S4"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.service.test.ts#falha segura (D-08, D-09)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Certificado com menos de 30 dias assina e avisa no log e em avisoCertificado; perfil (D-12) e cadeia (D-13) por env; previas nunca assinam (D-06)"
    requirement: "P57-S5"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.service.test.ts#perfil e cadeia (D-12, D-13) e #previa nunca assina (D-06)"
        status: pass
    human_judgment: false
  - id: D4
    description: "estadoAssinatura() devolve {ativa, assinavel, motivo, avisoCertificado} so da configuracao, sem I/O de rede, sem lancar"
    requirement: "P57-S7"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.service.test.ts#estadoAssinatura()"
        status: pass
    human_judgment: false

duration: 40min
completed: 2026-11-28
status: complete
---

# Phase 57 Plan 02: Configuracao, validade e falha segura da assinatura Summary

**`gerarOficial` agora so assina com a flag exata `true`, nunca guarda um PDF sem assinatura quando ha certificado configurado e a assinatura falha (503 `PDF_INDISPONIVEL` antes de `armazenarPdf`), avisa quando o A1 vence em menos de 30 dias e aceita perfil e cadeia por variavel de ambiente, tudo por funcoes puras de vocabulario fechado que nao vazam PEM, caminho nem texto de biblioteca.**

## Performance

- **Duration:** ~40 min
- **Tasks:** 2 (ambas `auto`)
- **Files:** 5 modificados, nenhum criado
- **Commits:** 2 de codigo (medidos de `490142d` a `83f5a49`), mais o commit deste SUMMARY

## Accomplishments

- `propostas-assinatura.util.ts`: `inspecionarCertificado`, `resolverConfigAssinatura` (uniao `DESLIGADA | SEM_CERTIFICADO | INVALIDA | PRONTA`), `descreverEstadoAssinatura`, `EstadoAssinaturaServidor`, `MOTIVO`, `DIAS_AVISO_VENCIMENTO`. Ordem de leitura: flag, par PEM, chave (RSA >= 2048), certificados, folha por `checkPrivateKey`, cadeia opcional (`PROPOSTA_ASSINATURA_CADEIA_PEM`/`_PATH`, so blocos CERTIFICATE, dedupe por SHA-256), perfil, signer, validade.
- `propostas-pdf.service.ts`: `assinarSeAtivo` reescrito sobre a uniao com um unico `agora`; `INVALIDA` lanca 503 antes de armazenar (o caso vencido le "...certificado A1 vencido."); `SEM_CERTIFICADO` sai sem assinatura com aviso (D-02); `PRONTA` registra `avisos` e `avisoVencimento` e assina; falha da biblioteca vira mensagem fixa e o log leva so o nome do erro. Metodo publico `estadoAssinatura()`.
- `gerarPrevia` e `gerarPreviaTemplate` continuam sem nenhum codigo de assinatura (D-06), provado por teste com flag e certificado validos.
- Fixture: opcao `autoassinado` (folha emitida pela propria chave) para o caso "so a folha autoassinada nao gera aviso de cadeia".
- Assuncao A7 confirmada: `new Date(validTo)` parseia o formato do Node no host (Node 22) e em `node:20-bookworm-slim` (`v20.20.2`).

## Verification

| Comando | Resultado |
|---|---|
| `npm --prefix apps/backend run test -- src/modules/propostas/propostas-assinatura.util.test.ts` | 50 passed |
| `npm --prefix apps/backend run test -- src/modules/propostas/propostas-pdf.service.test.ts` | 48 passed |
| `npm --prefix apps/backend run test -- src/modules/propostas` | 627 passed, 13 skipped (smokes sem flag), 0 failed |
| `npm exec -w @orcamento/backend -- tsc -p tsconfig.json --noEmit` | exit 0, sem erros |
| `git grep --untracked -q -e '-----BEGIN [A-Z ]*PRIVATE KEY-----' -- apps` | exit 1 (nenhum literal) |
| `grep -c estadoAssinatura propostas-pdf.service.ts` | 1 |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] Leitura da flag dentro do try**
- **Found during:** Task 1
- **Issue:** o plano exige que `descreverEstadoAssinatura` nunca lance; com a leitura da flag fora do try, um `ConfigService` que lance propagaria.
- **Fix:** a leitura da flag ficou dentro do try de `resolverConfigAssinatura`; uma falha ali resulta em `INVALIDA` (fail-closed, 503), nunca em "desligada" silenciosa.
- **Files modified:** `apps/backend/src/modules/propostas/propostas-assinatura.util.ts`
- **Commit:** 4f31e3e

**2. [Rule 3 - Blocking] Worktree sem node_modules**
- **Issue:** o ambiente nao tem `node_modules`; criei symlinks `node_modules` e `apps/backend/node_modules` apontando para o checkout compartilhado (somente leitura de uso, nunca commitados, `git add` sempre por arquivo). Nenhum `prisma generate` foi necessario (o client do checkout compartilhado ja serve).

### Observacoes de ambiente

- O ledger `gsd-plan-head-before-57-02` nao pode ser gravado dentro de `.git/worktrees/...` (a ferramenta recusa o comando); a base foi medida contra o SHA do dispatch (`490142d`), igual ao 57-01.
- O gate completo do Node 20 em container nao foi reexecutado neste plano (os symlinks absolutos de `node_modules` nao resolvem dentro do container); so a assuncao A7 foi confirmada em `node:20-bookworm-slim`. Os testes novos nao usam nada especifico de versao alem de `X509Certificate`, ja coberto no 57-01. Recomendo rodar o gate Node 20 no plano 57-07.

## Authentication Gates

None.

## Known Stubs

None.

## Threat Flags

None. Nao ha endpoint, rota ou acesso a arquivo novo alem da leitura opcional de `PROPOSTA_ASSINATURA_CADEIA_PATH` (certificados publicos), com falha absorvida em aviso fixo sem o caminho. Mitigacoes T-57-05 a T-57-08 aplicadas e cobertas por teste (nenhuma mensagem, log ou estado contem marcador PEM, texto de lixo ou caminho; so o texto exato `true` liga; previas nunca assinam).

## Self-Check: PASSED

- Arquivos modificados presentes: util, util.test, fixture, service, service.test.
- Commits presentes no HEAD: `4f31e3e`, `83f5a49`.
- `STATE.md` e `ROADMAP.md` nao foram modificados (propriedade do orquestrador).
