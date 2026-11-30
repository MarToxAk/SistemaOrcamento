---
phase: 261130-fur-botao-excluir-na-lista-de-propostas-so-r
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/backend/src/modules/propostas/propostas.errors.ts
  - apps/backend/src/modules/propostas/propostas.service.ts
  - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
  - apps/backend/src/modules/propostas/propostas.excluir.test.ts
  - apps/backend/src/modules/propostas/propostas.controller.ts
  - apps/backend/src/modules/propostas/propostas.excluir.http.test.ts
  - apps/frontend/src/lib/propostas-rotas.ts
  - apps/frontend/scripts/checar-propostas-rotas.mjs
  - apps/frontend/src/app/propostas/page.tsx
  - apps/frontend/src/app/propostas/lista.module.css
autonomous: true
requirements: [QUICK-261130-FUR]

estimate:
  tokens: 50000
  raw_tokens: 50000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "DELETE /api/propostas/:id removes a proposal (and its items, by ON DELETE CASCADE) only when status is RASCUNHO or CANCELADA, pdfAssinado is false and lancandoAthosEm is null; it answers 200 with { id, excluida: true }."
    - "ENVIADA, FECHADA and LANCANDO proposals, and ANY proposal with pdfAssinado = true (even CANCELADA), are refused by the BACKEND with 409 EXCLUSAO_NAO_PERMITIDA and stay in the database; hiding the button in the UI is cosmetic, not the protection."
    - "A proposal with an Athos launch in progress (lancandoAthosEm set) is refused with 409 LANCAMENTO_EM_ANDAMENTO and stays in the database."
    - "The deletion is conditional on the state that was read (status, pdfAssinado false, lancandoAthosEm null in the deleteMany where); if the proposal changed in between, nothing is deleted and the answer is 409 TRANSICAO_INVALIDA."
    - "The Next proxy forwards DELETE on /api/propostas/<uuid> (and only that shape) using just the internal key (exigeAdmin false); DELETE on config, produtos, uuid/status, uuid/pdf and any other shape is still refused with 404."
    - "On /propostas each row whose status is RASCUNHO or CANCELADA and pdfAssinado is not true shows an Excluir button next to Abrir; ENVIADA, FECHADA, LANCANDO and signed rows show no button. Clicking asks window.confirm, calls DELETE /api/propostas/{id}, shows the backend mensagem on error and reloads the list on success."
    - "In the narrow card layout (max 576px) Abrir and Excluir sit side by side on the last grid row of the card; a row with only Abrir looks exactly as before."
    - "Deletion is local only: nothing is deleted in the Athos and the stored PDF object in the bucket is left as is (no storage delete API exists)."
  artifacts:
    - path: "apps/backend/src/modules/propostas/propostas.service.ts"
      provides: "PropostasService.excluir(id) with STATUS_EXCLUIVEL and the conditional deleteMany"
      contains: "async excluir(id: string)"
    - path: "apps/backend/src/modules/propostas/propostas.errors.ts"
      provides: "EXCLUSAO_NAO_PERMITIDA in the PropostaCodigo union"
      contains: "EXCLUSAO_NAO_PERMITIDA"
    - path: "apps/backend/src/modules/propostas/propostas.controller.ts"
      provides: "@Delete(':id') route, internal key only, THROTTLE_SENSITIVE"
      contains: "excluir"
    - path: "apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts"
      provides: "deleteMany on the in-memory proposta that also removes the items (mirrors ON DELETE CASCADE)"
      contains: "deleteMany"
    - path: "apps/backend/src/modules/propostas/propostas.excluir.test.ts"
      provides: "service-level tests of the deletion rules"
      contains: "PropostasService.excluir"
    - path: "apps/backend/src/modules/propostas/propostas.excluir.http.test.ts"
      provides: "HTTP-level tests of DELETE /api/propostas/:id (200, 409, 400, 401, 404)"
      contains: "DELETE :id"
    - path: "apps/frontend/src/lib/propostas-rotas.ts"
      provides: "rotaPropostaPermitida accepts DELETE on a lone uuid"
      contains: "DELETE"
    - path: "apps/frontend/scripts/checar-propostas-rotas.mjs"
      provides: "executable proof that DELETE on a lone uuid is accepted and still non-admin"
    - path: "apps/frontend/src/app/propostas/page.tsx"
      provides: "Excluir button, confirm, DELETE call, error message and list reload"
      contains: "method: \"DELETE\""
    - path: "apps/frontend/src/app/propostas/lista.module.css"
      provides: "danger style of the button and the side-by-side layout in the narrow card"
      contains: "button.excluir"
  key_links:
    - from: "apps/frontend/src/app/propostas/page.tsx"
      to: "apps/frontend/src/lib/propostas-rotas.ts"
      via: "fetch DELETE /api/propostas/{id} must pass rotaPropostaPermitida (one uuid segment, method DELETE)"
      pattern: "DELETE"
    - from: "apps/backend/src/modules/propostas/propostas.controller.ts"
      to: "apps/backend/src/modules/propostas/propostas.service.ts"
      via: "PropostasService.excluir(id)"
      pattern: "excluir"
    - from: "apps/backend/src/modules/propostas/propostas.service.ts"
      to: "apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts"
      via: "this.prisma.proposta.deleteMany (the fake removes the items too, like the real FK cascade of migration 20261128130000)"
      pattern: "deleteMany"
---

<objective>
Add an "Excluir" (delete) button to the proposals list page (/propostas) with the backend rule that makes it safe: only RASCUNHO or CANCELADA proposals, with pdfAssinado false and no Athos launch in progress (lancandoAthosEm null), can be deleted. ENVIADA, FECHADA, LANCANDO and any digitally signed PDF can never be deleted, and that is enforced by the backend, not only by hiding the button.

Purpose: the user cleans up abandoned drafts and cancelled proposals from the list without risking issued (sent, closed, signed) proposals.

Output: backend service method + route + error code + tests (service and HTTP), Next proxy allowlist for DELETE on a lone uuid (+ its executable checker), and the Excluir button on the list page with a danger style that still works in the narrow card layout.

Tracer note: the whole plan is one thin vertical slice (delete one proposal from the list button down to the database), so no separate type="tracer" task exists. A tracer touching proxy + backend + UI would exceed the 5-files-per-task limit, so the slice is ordered backend first (the rules live there, and each task carries a real automated check): Task 1 proves the rules at the service, Task 2 proves the HTTP route and opens the proxy, Task 3 exposes the button.

Scope guards: deletion is LOCAL ONLY (no Athos call, no bucket call; the stored PDF object is left as is). Do not touch the detail page (apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx); the user asked only for the list. Do not stage or commit the unrelated local modifications already in the working tree (apps/frontend/next-env.d.ts, .claude/settings.local.json, .planning/config.json, .planning/state.json, .planning/phases/**, memory/**): stage only the files listed in each task, and do not push.

Language: backend error messages are Portuguese WITHOUT accents (like the existing ones); UI strings are Brazilian Portuguese WITH accents.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@CLAUDE.md
@apps/backend/src/modules/propostas/propostas.service.ts
@apps/backend/src/modules/propostas/propostas.controller.ts
@apps/backend/src/modules/propostas/propostas.errors.ts
@apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
@apps/frontend/src/lib/propostas-rotas.ts
@apps/frontend/scripts/checar-propostas-rotas.mjs
@apps/frontend/src/app/propostas/page.tsx
@apps/frontend/src/app/propostas/lista.module.css

Facts already established (do not re-derive): branch feat/propostas-excluir is based on origin/main; PropostaItem has ON DELETE CASCADE to Proposta (migration 20261128130000); no other table references Proposta by FK (duplicadaDeId is a plain text column, never dereferenced by the app, so a dangling value after deleting a source proposal is harmless); the Next route apps/frontend/src/app/api/propostas/[[...path]]/route.ts already exports DELETE (it forwards with an empty body) and needs no change; `Delete`, `Param`, `ParseUUIDPipe`, `Throttle` and `THROTTLE_SENSITIVE` are already imported by the controller; the frontend type PropostaResumo already has `status` and `pdfAssinado`.

Baseline at HEAD (before any edit): `npm --prefix apps/backend run test -- src/modules/propostas` = 20 suites passed, 4 skipped, 745 tests passed (about 85 s); both tsc commands below exit 0; `node apps/frontend/scripts/checar-propostas-rotas.mjs` passes.

## Reference design (already reviewed; copy these, do not redesign)

### R1. Service: constant and method (apps/backend/src/modules/propostas/propostas.service.ts)

Constant, placed right after the existing TRANSICAO_PARA_CANCELADA constant:

```ts
/** So rascunho e cancelada podem ser excluidas; enviada, fechada, lancando e qualquer PDF assinado nunca. */
export const STATUS_EXCLUIVEL: readonly string[] = ["RASCUNHO", "CANCELADA"];
```

Method, placed right after `atualizarStatus` and before the "Cabecalho (edicao), listagem e apoio" divider comment:

```ts
  /**
   * Exclui a proposta (e os itens, por cascade). Permitido so em RASCUNHO ou CANCELADA, sem PDF assinado e sem
   * lancamento no Athos em andamento. Enviada e fechada nunca. A exclusao e condicionada ao estado lido
   * (`deleteMany`) para nao correr com gerar, cancelar ou lancar. E so local: nada e apagado no Athos.
   */
  async excluir(id: string): Promise<{ id: string; excluida: true }> {
    const proposta = await this.carregar(id);
    if (!STATUS_EXCLUIVEL.includes(proposta.status)) {
      throw new PropostaError(
        "EXCLUSAO_NAO_PERMITIDA",
        "So e possivel excluir propostas em rascunho ou canceladas. Propostas enviadas e fechadas nao podem ser excluidas.",
        409,
      );
    }
    if (proposta.pdfAssinado === true) {
      throw new PropostaError("EXCLUSAO_NAO_PERMITIDA", "Propostas com PDF assinado nao podem ser excluidas.", 409);
    }
    if (proposta.lancandoAthosEm !== null && proposta.lancandoAthosEm !== undefined) {
      throw new PropostaError(
        "LANCAMENTO_EM_ANDAMENTO",
        "Ha um lancamento no Athos em andamento para esta proposta. Aguarde terminar antes de excluir.",
        409,
      );
    }

    const resultado = await this.prisma.proposta.deleteMany({
      where: { id, status: proposta.status, pdfAssinado: false, lancandoAthosEm: null },
    });
    if (resultado.count !== 1) {
      throw new PropostaError("TRANSICAO_INVALIDA", "A proposta mudou durante a operacao. Atualize a pagina e tente novamente.", 409);
    }
    return { id, excluida: true };
  }
```

### R2. In-memory Prisma: deleteMany (apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts)

Add as the last member of the `proposta` object, right after `updateMany`. It uses the module-level `casa` matcher and the closure arrays `propostas` and `itens` that already exist in the fixture:

```ts
    /** Exclusao condicional; os itens saem junto (ON DELETE CASCADE no banco real). */
    deleteMany: async ({ where }: { where?: Reg } = {}) => {
      const alvos = propostas.filter((p) => casa(p, where));
      for (const alvo of alvos) {
        propostas.splice(propostas.indexOf(alvo), 1);
        for (let i = itens.length - 1; i >= 0; i--) if (itens[i].propostaId === alvo.id) itens.splice(i, 1);
      }
      return { count: alvos.length };
    },
```

Also update the header doc line `- proposta: create, findUnique, findMany, count, update, updateMany;` so it ends with `updateMany, deleteMany;`.

### R3. Controller route (apps/backend/src/modules/propostas/propostas.controller.ts)

Placed right after the `atualizarCabecalho` method (the `@Patch(":id")` one) and before `@Post(":id/itens")`. No `@AdminOnly()`: the route is open with the internal key only, exactly like PATCH :id/status.

```ts
  @Delete(":id")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({
    summary: "Excluir a proposta (so RASCUNHO ou CANCELADA e sem PDF assinado; enviada e fechada nunca). So local.",
  })
  async excluir(@Param("id", new ParseUUIDPipe()) id: string): Promise<{ id: string; excluida: true }> {
    return this.propostasService.excluir(id);
  }
```

### R4. Service test (create apps/backend/src/modules/propostas/propostas.excluir.test.ts)

```ts
/**
 * Exclusao de proposta: so RASCUNHO ou CANCELADA, sem PDF assinado e sem lancamento no Athos em andamento.
 * Enviada, fechada e lancando nunca. Prisma em memoria: nenhum acesso a banco real.
 */
import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { PropostaError } from "./propostas.errors";
import { PropostasService } from "./propostas.service";

function criarContexto() {
  const prisma = criarPrismaPropostaFake();
  const service = new PropostasService(prisma as any, {} as any, {} as any, {} as any);
  return { prisma, service };
}

async function semear(prisma: ReturnType<typeof criarPrismaPropostaFake>, dados: Record<string, unknown>): Promise<string> {
  const criada: any = await prisma.proposta.create({
    data: {
      ...dados,
      itens: {
        create: [
          { sequencia: 1, nome: "Item A", quantidade: "1", precoBase: "10", precoUnitario: "10", totalLinha: "10" },
          { sequencia: 2, nome: "Item B", quantidade: "2", precoBase: "5", precoUnitario: "5", totalLinha: "10" },
        ],
      },
    },
  });
  return criada.id;
}

async function codigoDoErro(promessa: Promise<unknown>): Promise<string> {
  try {
    await promessa;
  } catch (e) {
    expect(e).toBeInstanceOf(PropostaError);
    return (e as PropostaError).codigo;
  }
  throw new Error("era esperado erro");
}

describe("PropostasService.excluir", () => {
  it.each(["RASCUNHO", "CANCELADA"])("exclui proposta %s sem PDF assinado, com os itens", async (status) => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status });

    await expect(service.excluir(id)).resolves.toEqual({ id, excluida: true });
    expect(await prisma.proposta.findUnique({ where: { id } })).toBeNull();
    expect(await prisma.propostaItem.findMany({ where: { propostaId: id } })).toHaveLength(0);
  });

  it.each(["ENVIADA", "FECHADA", "LANCANDO"])("recusa excluir proposta %s", async (status) => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status });

    expect(await codigoDoErro(service.excluir(id))).toBe("EXCLUSAO_NAO_PERMITIDA");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("recusa excluir proposta com PDF assinado mesmo cancelada", async () => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status: "CANCELADA", pdfAssinado: true });

    expect(await codigoDoErro(service.excluir(id))).toBe("EXCLUSAO_NAO_PERMITIDA");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("recusa excluir com lancamento no Athos em andamento", async () => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status: "CANCELADA", lancandoAthosEm: new Date() });

    expect(await codigoDoErro(service.excluir(id))).toBe("LANCAMENTO_EM_ANDAMENTO");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("nao exclui se o status mudou entre a leitura e a exclusao", async () => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status: "RASCUNHO" });
    const original = prisma.proposta.deleteMany;
    prisma.proposta.deleteMany = async (args: any) => {
      await prisma.proposta.updateMany({ where: { id }, data: { status: "ENVIADA" } });
      return original(args);
    };

    expect(await codigoDoErro(service.excluir(id))).toBe("TRANSICAO_INVALIDA");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("proposta inexistente devolve PROPOSTA_NAO_ENCONTRADA", async () => {
    const { service } = criarContexto();
    expect(await codigoDoErro(service.excluir("00000000-0000-4000-8000-000000000000"))).toBe("PROPOSTA_NAO_ENCONTRADA");
  });
});
```

### R5. HTTP test (create apps/backend/src/modules/propostas/propostas.excluir.http.test.ts)

Same harness as the existing apps/backend/src/modules/propostas/propostas.http.test.ts (real InternalAuthGuard as APP_GUARD, global prefix "api", ValidationPipe, listen on port 0), but with ONE shared in-memory Prisma that the test also reads directly:

```ts
/**
 * DELETE /api/propostas/:id por HTTP: chave interna (InternalAuthGuard real), ParseUUIDPipe, corpo de erro
 * { statusCode, codigo, mensagem } e exclusao efetiva. Prisma em memoria e Athos/PDF simulados: nenhum acesso real.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { AthosService } from "../integrations/athos/athos.service";
import { AthosOrcamentoService } from "../integrations/athos/athos-orcamento.service";
import { PdfTemplatesService } from "../pdf-templates/pdf-templates.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { PropostasController } from "./propostas.controller";
import { PropostasPdfService } from "./propostas-pdf.service";
import { PropostasService } from "./propostas.service";

const CHAVE_INTERNA = "chave-interna-teste-excluir";
const CHAVE_ADMIN = "chave-admin-teste-excluir";
const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";

describe("PropostasController (HTTP): DELETE :id", () => {
  let app: INestApplication;
  let base = "";
  const prisma = criarPrismaPropostaFake();
  const envAnterior: Record<string, string | undefined> = {};

  async function excluir(caminhoId: string, chave: string | null = CHAVE_INTERNA) {
    const headers: Record<string, string> = {};
    if (chave) headers["x-internal-api-key"] = chave;
    const res = await fetch(`${base}/api/propostas/${caminhoId}`, { method: "DELETE", headers });
    const json = (await res.json()) as Record<string, any>;
    return { status: res.status, json };
  }

  async function semear(dados: Record<string, unknown>): Promise<string> {
    const criada: any = await prisma.proposta.create({ data: dados });
    return criada.id;
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    const modulo = await Test.createTestingModule({
      controllers: [PropostasController],
      providers: [
        PropostasService,
        { provide: PrismaService, useValue: prisma },
        { provide: AthosOrcamentoService, useValue: {} },
        { provide: AthosService, useValue: {} },
        { provide: PropostasPdfService, useValue: {} },
        { provide: PdfTemplatesService, useValue: {} },
        { provide: ConfigService, useValue: { get: (k: string) => process.env[k] } },
        { provide: APP_GUARD, useClass: InternalAuthGuard },
      ],
    }).compile();
    app = modulo.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0, "127.0.0.1");
    base = (await app.getUrl()).replace("[::1]", "127.0.0.1");
  });

  afterAll(async () => {
    if (app) await app.close();
    for (const [k, v] of Object.entries(envAnterior)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it.each(["RASCUNHO", "CANCELADA"])("exclui %s: 200 { id, excluida: true } e a proposta some", async (status) => {
    const id = await semear({ status });
    const r = await excluir(id);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ id, excluida: true });
    expect(await prisma.proposta.findUnique({ where: { id } })).toBeNull();
  });

  it.each(["ENVIADA", "FECHADA", "LANCANDO"])("recusa %s: 409 EXCLUSAO_NAO_PERMITIDA e a proposta fica", async (status) => {
    const id = await semear({ status });
    const r = await excluir(id);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("EXCLUSAO_NAO_PERMITIDA");
    expect(typeof r.json.mensagem).toBe("string");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("recusa cancelada com PDF assinado: 409 EXCLUSAO_NAO_PERMITIDA e a proposta fica", async () => {
    const id = await semear({ status: "CANCELADA", pdfAssinado: true });
    const r = await excluir(id);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("EXCLUSAO_NAO_PERMITIDA");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("recusa com lancamento no Athos em andamento: 409 LANCAMENTO_EM_ANDAMENTO e a proposta fica", async () => {
    const id = await semear({ status: "CANCELADA", lancandoAthosEm: new Date() });
    const r = await excluir(id);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("LANCAMENTO_EM_ANDAMENTO");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("id fora do formato UUID: 400 pelo ParseUUIDPipe", async () => {
    const r = await excluir("nao-e-um-uuid");
    expect(r.status).toBe(400);
  });

  it("sem a chave interna: 401 e a proposta fica", async () => {
    const id = await semear({ status: "RASCUNHO" });
    const r = await excluir(id, null);
    expect(r.status).toBe(401);
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("proposta inexistente: 404 PROPOSTA_NAO_ENCONTRADA", async () => {
    const r = await excluir(UUID_INEXISTENTE);
    expect(r.status).toBe(404);
    expect(r.json.codigo).toBe("PROPOSTA_NAO_ENCONTRADA");
  });
});
```

### R6. List page (apps/frontend/src/app/propostas/page.tsx)

Module-level, next to the other constants and helpers (also add `type PropostaResumo` to the existing import from "./_shared/tipos"):

```tsx
const STATUS_EXCLUIVEL: readonly PropostaStatus[] = ["RASCUNHO", "CANCELADA"];

// Espelha a regra do backend so para esconder o botao; quem protege de verdade e o servidor.
function podeExcluir(p: PropostaResumo): boolean {
  return STATUS_EXCLUIVEL.includes(p.status) && p.pdfAssinado !== true;
}
```

Inside `ListaDePropostas`, after the existing `useEffect` that calls `carregar` (so `carregar` is already defined):

```tsx
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [erroExcluir, setErroExcluir] = useState<string | null>(null);

  // Trocar filtro, busca ou pagina descarta a mensagem de erro da exclusao anterior.
  useEffect(() => {
    setErroExcluir(null);
  }, [status, busca, pagina]);

  async function excluir(p: PropostaResumo) {
    if (excluindoId) return;
    const rotulo = p.numeroExibicao ?? "rascunho";
    const avisoAthos = p.idorcamentoAthos != null ? ` O orçamento nº ${p.idorcamentoAthos} continua no Athos.` : "";
    if (!window.confirm(`Excluir a proposta ${rotulo}? Esta ação não pode ser desfeita.${avisoAthos}`)) return;
    setExcluindoId(p.id);
    setErroExcluir(null);
    try {
      const res = await fetch(`/api/propostas/${p.id}`, { method: "DELETE" });
      if (!res.ok) {
        const dados: unknown = await res.json().catch(() => null);
        setErroExcluir(mensagemDoErro(dados, "Não foi possível excluir a proposta."));
        // A linha pode estar velha (status mudou em outra aba): recarrega para o botao sumir.
        if (res.status === 409 || res.status === 404) void carregar();
        return;
      }
      // Excluiu a unica linha de uma pagina que nao e a primeira: volta uma pagina (o effect recarrega).
      if (lista && lista.itens.length === 1 && pagina > 1) setPagina(pagina - 1);
      else await carregar();
    } catch {
      setErroExcluir("Não foi possível excluir a proposta.");
    } finally {
      setExcluindoId(null);
    }
  }
```

Error banner, as the FIRST child of `<div className="pa-card-body pa-card-body-flush">` (before the loading/erro/empty/table chain):

```tsx
        {erroExcluir ? (
          <div className="text-danger small px-3 py-2" role="alert">
            {erroExcluir}
          </div>
        ) : null}
```

Last cell of each row (inside the existing `<td className={`text-end ${estilos.abrir}`}>`, after the existing Abrir anchor, which stays untouched):

```tsx
                      {podeExcluir(p) ? (
                        <button
                          type="button"
                          className={`pa-link-btn ${estilos.excluir}`}
                          disabled={excluindoId !== null}
                          aria-label={`Excluir proposta ${p.numeroExibicao ?? "rascunho"}`}
                          onClick={() => void excluir(p)}
                        >
                          {excluindoId === p.id ? "Excluindo..." : "Excluir"}
                        </button>
                      ) : null}
```

### R7. CSS (apps/frontend/src/app/propostas/lista.module.css)

Top level, before the existing media block. The global `.pa-link-btn` (admin-shell.tsx) has specificity (0,1,0) and a `:hover` of (0,2,0); the selectors below are more specific so load order does not matter:

```css
/* Botao "Excluir" ao lado de "Abrir": mesma forma do .pa-link-btn global, em vermelho (acao destrutiva). */
button.excluir {
  margin-left: 0.5rem;
  background: transparent;
  border-color: var(--pa-danger-text, #c2282d);
  color: var(--pa-danger-text, #c2282d);
  cursor: pointer;
}
button.excluir:hover:not(:disabled) {
  background: var(--pa-danger-text, #c2282d);
  border-color: var(--pa-danger-text, #c2282d);
  color: #fff;
}
button.excluir:disabled,
button.excluir:disabled:hover {
  background: transparent;
  color: var(--pa-danger-text, #c2282d);
  opacity: 0.6;
  cursor: not-allowed;
}
```

Inside the existing `@media (max-width: 576px)` block, change the two existing `td.abrir` rules and add one. The cell becomes a flex row (gap 8px); the Abrir anchor keeps its box (flex, centred, neutral border, radius 8px) but `width: 100%` becomes `flex: 1 1 0; min-width: 0;`, so a row with only Abrir still fills the whole width:

```css
  table.cartoes td.abrir { grid-area: abrir; text-align: left !important; display: flex; gap: 8px; }
  table.cartoes td.abrir a {
    display: flex;
    flex: 1 1 0;
    min-width: 0;
    justify-content: center;
    border: 1px solid var(--pa-border, #e3e7ee);
    border-radius: 8px;
  }
  table.cartoes td.abrir button.excluir {
    display: flex;
    flex: 1 1 0;
    min-width: 0;
    justify-content: center;
    margin-left: 0;
    border-radius: 8px;
  }
```
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Backend rule PropostasService.excluir (RASCUNHO or CANCELADA, unsigned, no Athos launch) with tests</name>
  <files>apps/backend/src/modules/propostas/propostas.errors.ts, apps/backend/src/modules/propostas/propostas.service.ts, apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts, apps/backend/src/modules/propostas/propostas.excluir.test.ts</files>
  <read_first>
    - apps/backend/src/modules/propostas/propostas.service.ts (the TRANSICAO_PARA_* constants near line 267, `carregar` near line 515, `atualizarStatus` near line 1694: same conditional-write pattern)
    - apps/backend/src/modules/propostas/propostas.errors.ts
    - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts (the `casa` matcher, the `proposta` object, the `itens` array)
  </read_first>
  <behavior>
    - RASCUNHO and CANCELADA (pdfAssinado false, lancandoAthosEm null): resolves to { id, excluida: true }; the proposta row and its items are gone.
    - ENVIADA, FECHADA, LANCANDO: PropostaError EXCLUSAO_NAO_PERMITIDA (409); the row stays.
    - CANCELADA with pdfAssinado true: EXCLUSAO_NAO_PERMITIDA; the row stays.
    - lancandoAthosEm set: LANCAMENTO_EM_ANDAMENTO (409); the row stays.
    - Status changes between the read and the delete: TRANSICAO_INVALIDA (409), the row stays (the delete is conditional on the state read).
    - Unknown id: PROPOSTA_NAO_ENCONTRADA.
  </behavior>
  <action>
    Per the locked rule of the request (only RASCUNHO or CANCELADA, unsigned, no Athos launch in progress; LANCANDO, ENVIADA and FECHADA never), RED then GREEN:

    1. RED. Create apps/backend/src/modules/propostas/propostas.excluir.test.ts with exactly the content of reference R4. Run it and confirm it fails (the service has no `excluir` and the fake has no `deleteMany` yet; a ts-jest type error counts as RED).
    2. In propostas.errors.ts add the code `"EXCLUSAO_NAO_PERMITIDA"` to the PropostaCodigo union, immediately after `"TRANSICAO_INVALIDA"`.
    3. In propostas.service.ts add the constant STATUS_EXCLUIVEL right after TRANSICAO_PARA_CANCELADA and the method `excluir(id)` right after `atualizarStatus`, both exactly as in reference R1. The method must stay on this order: load via the private `carregar` (404 when absent), refuse a status outside STATUS_EXCLUIVEL, refuse pdfAssinado true (both EXCLUSAO_NAO_PERMITIDA, 409), refuse lancandoAthosEm set (LANCAMENTO_EM_ANDAMENTO, 409), then `prisma.proposta.deleteMany` whose where repeats the state that was read (id, the read status, pdfAssinado false, lancandoAthosEm null) and a count other than 1 raising TRANSICAO_INVALIDA (409). Use `deleteMany` and never `delete`: only deleteMany lets the where clause carry the conditions, which makes the check atomic against gerar, cancelar and lancar. Do not call the Athos, the PDF service or any storage API: the deletion is local only and the stored PDF object is intentionally left as is. Backend messages stay Portuguese without accents (no arrows, no emojis).
    4. In prisma-proposta.fake.ts add `deleteMany` to the `proposta` object exactly as in reference R2 (it must remove the matching items too, mirroring the real ON DELETE CASCADE) and update the header doc line that lists the supported proposta methods.
    5. GREEN. Run the verify command; all tests in the new file pass and tsc is clean. Do not weaken or skip any test to get green; if a test fails, fix the implementation. If (and only if) the fake or the harness differs from what R4 assumes, adjust the test setup minimally, never the rules being asserted.
    6. Stage and commit only the four files above (message prefix `feat(propostas):`); do not push.
  </action>
  <verify>
    <automated>npm --prefix apps/backend run test -- src/modules/propostas/propostas.excluir.test.ts && npm --prefix apps/backend exec -- tsc --noEmit -p apps/backend/tsconfig.json</automated>
  </verify>
  <done>The new service test file passes (RASCUNHO and CANCELADA are deleted together with their items; ENVIADA, FECHADA, LANCANDO, signed and Athos-launching proposals are refused with the right code and kept; a status change in the middle yields TRANSICAO_INVALIDA; unknown id yields PROPOSTA_NAO_ENCONTRADA) and the backend type-check is clean.</done>
</task>

<task type="auto">
  <name>Task 2: DELETE /propostas/:id route and Next proxy allowlist for DELETE on a lone uuid</name>
  <files>apps/backend/src/modules/propostas/propostas.controller.ts, apps/backend/src/modules/propostas/propostas.excluir.http.test.ts, apps/frontend/src/lib/propostas-rotas.ts, apps/frontend/scripts/checar-propostas-rotas.mjs</files>
  <read_first>
    - apps/backend/src/modules/propostas/propostas.controller.ts (the `atualizarCabecalho` method with `@Patch(":id")`, and the `@Patch(":id/status")` handler as the open-route precedent)
    - apps/backend/src/modules/propostas/propostas.http.test.ts (lines 1-100: the HTTP harness to mirror)
    - apps/frontend/src/lib/propostas-rotas.ts (the `n === 1` branch of `rotaPropostaPermitida`)
    - apps/frontend/scripts/checar-propostas-rotas.mjs (the `aceitos`, `recusados` and `naoExigemAdmin` lists)
  </read_first>
  <action>
    Expose the Task 1 rule over HTTP and let the browser reach it through the Next proxy.

    Backend:
    1. In propostas.controller.ts add the handler `excluir` exactly as in reference R3: `@Delete(":id")`, `@Throttle({ default: THROTTLE_SENSITIVE })`, an `@ApiOperation` summary, `ParseUUIDPipe` on the id, delegating to `this.propostasService.excluir(id)`. Place it right after `atualizarCabecalho` and before `@Post(":id/itens")`. Do NOT add `@AdminOnly()`: like PATCH :id/status the route is open with only the internal key (InternalAuthGuard stays global). No new import is needed.
    2. Create apps/backend/src/modules/propostas/propostas.excluir.http.test.ts with exactly the content of reference R5. It proves over real HTTP: 200 with { id, excluida: true } for RASCUNHO and CANCELADA, 409 EXCLUSAO_NAO_PERMITIDA for ENVIADA, FECHADA, LANCANDO and signed, 409 LANCAMENTO_EM_ANDAMENTO, 400 for a non-uuid id, 401 without the internal key, 404 PROPOSTA_NAO_ENCONTRADA.

    Frontend proxy (a pure module run directly by Node, so keep it import-free):
    3. In propostas-rotas.ts, in the `n === 1` branch change the lone-uuid rule so it also returns true for method DELETE (GET, PATCH and DELETE), add one short comment above it explaining that DELETE on a uuid is the proposal exclusion, open with the internal key only (the backend refuses everything except unsigned RASCUNHO or CANCELADA), and add a line to the header doc comment noting this quick task (261130-fur). The `config` rule (GET and PATCH only) and every other branch stay exactly as they are; do not touch `exigeAdmin` (DELETE on a uuid must not require admin) or the Next route file (it already exports DELETE).
    4. In checar-propostas-rotas.mjs: (a) add `["DELETE", [U1]]` to the `aceitos` list right after `["PATCH", [U1]]`; (b) remove the first entry of the `recusados` list (the one that currently asserts DELETE on a lone uuid is refused) and add, in its place, refused entries `["DELETE em uuid/status", "DELETE", [U1, "status"]]` and `["DELETE em uuid/itens", "DELETE", [U1, "itens"]]` (item removal uses a further item-uuid segment, so these two must stay refused); (c) add `["DELETE", [U1]]` to the `naoExigemAdmin` list; (d) add one `caso` after the existing "decidirAcessoProxy GET [uuid] resulta em /propostas/<uuid>" case that, for temSessao false and for true, asserts `decidirAcessoProxy({ temSessao, metodo: "DELETE", segmentos: [U1], search: "" })` deep-equals `{ ok: true, caminho: "/propostas/" + U1, exigeAdmin: false }` (use the same template-literal style as the neighbouring cases).
    5. Run the verify command, then stage and commit only the four files above (message prefix `feat(propostas):`); do not push.
  </action>
  <verify>
    <automated>npm --prefix apps/backend run test -- src/modules/propostas/propostas.excluir && node apps/frontend/scripts/checar-propostas-rotas.mjs && npm --prefix apps/backend exec -- tsc --noEmit -p apps/backend/tsconfig.json</automated>
  </verify>
  <done>Both new backend test files pass (HTTP: 200, 409 x2 codes, 400, 401, 404 with a real guard and pipe); the route checker prints its final "concluida" line with DELETE on a lone uuid accepted, non-admin, and DELETE on config/produtos/uuid/status/uuid/itens still refused; backend tsc is clean.</done>
</task>

<task type="auto">
  <name>Task 3: Excluir button on the proposals list page (confirm, error message, reload, narrow-card layout)</name>
  <files>apps/frontend/src/app/propostas/page.tsx, apps/frontend/src/app/propostas/lista.module.css</files>
  <read_first>
    - apps/frontend/src/app/propostas/page.tsx (`ListaDePropostas`: `carregar`, the row `td` with `estilos.abrir`, `mensagemDoErro`)
    - apps/frontend/src/app/propostas/lista.module.css (the 576px card media block, grid area "abrir")
    - apps/frontend/src/components/admin-shell/admin-shell.tsx (lines 444-453: the global `.pa-link-btn` and its hover, to override without a specificity fight)
  </read_first>
  <action>
    Add the user-visible button; the backend rule from Tasks 1-2 is the real protection, the UI only hides the button where deletion can never succeed.

    page.tsx:
    1. Import the `PropostaResumo` type from "./_shared/tipos" (add it to the existing import list) and add the module-level `STATUS_EXCLUIVEL` and `podeExcluir(p)` exactly as in reference R6: a row is deletable in the UI only when status is RASCUNHO or CANCELADA and `pdfAssinado !== true` (ENVIADA, FECHADA, LANCANDO and signed rows get no button).
    2. Inside `ListaDePropostas`, after the existing `useEffect` that calls `carregar`, add the `excluindoId` and `erroExcluir` state, the effect that clears the error when status, busca or pagina change, and the `excluir(p)` handler exactly as in R6. Required behavior: `window.confirm` with the Portuguese text (mentioning that the Athos quote stays when `idorcamentoAthos` is set) before any request; the request is `fetch(`/api/propostas/${p.id}`, { method: "DELETE" })`, written with the literal `method: "DELETE"`; on a non-ok answer show the backend `mensagem` through the existing `mensagemDoErro` with the fallback "Não foi possível excluir a proposta." and, for 409 and 404, also call `carregar()` so a stale row loses its button; on success reload via `carregar()`, except when the deleted row was the only one of a page greater than 1, in which case go back one page with `setPagina(pagina - 1)` so the user never lands on an empty page while earlier pages still have rows; always clear `excluindoId` in `finally`.
    3. Render the error banner (class `text-danger small px-3 py-2`, `role="alert"`) as the first child of the `pa-card-body pa-card-body-flush` div, and the button inside the existing last `td` (class `estilos.abrir`) right after the untouched Abrir anchor, exactly as in R6: `type="button"`, classes `pa-link-btn` plus `estilos.excluir`, `disabled` while any deletion is in flight, an aria-label "Excluir proposta <numeroExibicao ou rascunho>", label "Excluir" (or "Excluindo..." for the row being deleted), rendered only when `podeExcluir(p)` is true.

    lista.module.css:
    4. Add the top-level `button.excluir` rules (red outline, red fill on hover, dimmed when disabled) and, inside the existing 576px media block, replace the two existing `td.abrir` rules with the flex-row version plus the new `button.excluir` rule, exactly as in R7. Use the element-qualified selector `button.excluir` (not a bare class) so it out-ranks the global `.pa-link-btn` regardless of stylesheet order. Nothing else in the file changes, and a card with only the Abrir link must still render it full width.

    Constraints: UI strings in Portuguese with accents; no new dependency; do not touch the detail page, the Next route handler or any backend file. Then stage and commit only the two files above (message prefix `feat(propostas):`); do not push.
  </action>
  <verify>
    <automated>npm --prefix apps/frontend exec -- tsc --noEmit -p apps/frontend/tsconfig.json && grep -c 'method: "DELETE"' apps/frontend/src/app/propostas/page.tsx && grep -c 'button.excluir' apps/frontend/src/app/propostas/lista.module.css</automated>
    <!-- grep gate baselines: page.tsx 'method: "DELETE"' [HEAD=0 EXPECT>=1]; lista.module.css 'button.excluir' [HEAD=0 EXPECT>=1] -->
  </verify>
  <done>Frontend type-check is clean; the list page calls DELETE /api/propostas/{id} behind a window.confirm, shows the backend mensagem on error, reloads the list (or steps back one page) on success, and renders Excluir only for unsigned RASCUNHO or CANCELADA rows, styled as a red outline button that sits beside Abrir in the table and side by side with it in the narrow card.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| browser -> Next proxy (/api/propostas/[[...path]]) | untrusted method and path cross here; only the explicit allowlist in propostas-rotas.ts is forwarded |
| Next proxy -> backend (internal key) | server-to-server call carrying the internal key; the backend re-validates everything |
| backend service -> PostgreSQL (Prisma) | the deletion removes a proposal and its items; irreversible |

## STRIDE Threat Register

Threat IDs are unique within this quick task (continue from T-261130-fur-05 if more are added). `T-261130-fur-SC` is the reserved package-supply-chain row.

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-261130-fur-01 | Tampering / Elevation of privilege | PropostasService.excluir (DELETE /propostas/:id) | high | mitigate | The BACKEND enforces STATUS_EXCLUIVEL, pdfAssinado and lancandoAthosEm checks; hiding the button is cosmetic. Service and HTTP tests prove ENVIADA, FECHADA, LANCANDO, signed and Athos-launching proposals are refused (409) and kept. |
| T-261130-fur-02 | Tampering (race) | read-then-delete window versus gerar, cancelar and lancar | medium | mitigate | The delete is a deleteMany whose where repeats the state that was read (status, pdfAssinado false, lancandoAthosEm null); count other than 1 yields 409 TRANSICAO_INVALIDA and nothing is deleted. Covered by the status-swap test. |
| T-261130-fur-03 | Spoofing / Denial of service | DELETE route and Next proxy allowlist | medium | mitigate | InternalAuthGuard stays global (401 test); ParseUUIDPipe rejects malformed ids (400 test); @Throttle(THROTTLE_SENSITIVE); the proxy allowlist accepts DELETE only on a lone uuid and the checker proves other DELETE shapes (config, produtos, uuid/status, uuid/itens) stay 404. The route is open with the internal key only, the same trust level as PATCH :id/status and PATCH :id (a holder of the key can already cancel or edit drafts). |
| T-261130-fur-04 | Repudiation | no audit trail of deletions | low | accept | Only unsent drafts and cancelled proposals can be deleted, locally; the module has no audit log for cancel or edit either. The UI asks for confirmation. |
| T-261130-fur-05 | Tampering (data loss) | deleting a CANCELADA proposal that was launched in Athos | low | accept | Cancelling already left the Athos quote open by design; deleting only removes the local record. The confirm text states that the Athos quote stays. The stored PDF object is left in the bucket (no delete API exists); the orphan is accepted. |
| T-261130-fur-SC | Tampering | npm/pip/cargo installs | low | accept | This plan installs no packages and adds no dependency, so the package-legitimacy gate has nothing to check. |
</threat_model>

<verification>
Run from the repository root, after the three tasks:

1. `npm --prefix apps/backend run test -- src/modules/propostas` (baseline 20 suites passed / 4 skipped / 745 tests, about 85 s; now it must also include the two new suites, with zero failures).
2. `node apps/frontend/scripts/checar-propostas-rotas.mjs` ends with "Checagem das rotas de propostas concluida." and no failed case.
3. `npm --prefix apps/backend exec -- tsc --noEmit -p apps/backend/tsconfig.json` and `npm --prefix apps/frontend exec -- tsc --noEmit -p apps/frontend/tsconfig.json` both exit 0.
4. `git status --short` shows only the ten files listed in `files_modified` as new commits' content; the unrelated pre-existing local modifications are untouched and nothing was pushed.
</verification>

<success_criteria>
- A user can delete a RASCUNHO or CANCELADA unsigned proposal from /propostas with one confirmed click, and the row disappears.
- ENVIADA, FECHADA, LANCANDO, signed PDF, and in-progress Athos launch can NEVER be deleted, proven by backend tests at service and HTTP level (not just by a hidden button).
- The deletion is conditional on the state read, local only (nothing in Athos or storage), and removes the proposal's items.
- The proxy forwards DELETE only on a lone proposal uuid, without requiring admin.
- Narrow screens still show a tidy card with Abrir and Excluir side by side.
</success_criteria>

<output>
Create `.planning/quick/261130-fur-botao-excluir-na-lista-de-propostas-so-r/261130-fur-SUMMARY.md` when done
</output>
