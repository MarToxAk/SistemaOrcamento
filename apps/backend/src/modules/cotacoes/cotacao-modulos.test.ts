/**
 * Registro dos modulos reservados da Fase 61 (plano 61-17): cada plano posterior preenche so o seu modulo, e o
 * grafo nao pode formar ciclo atraves de CotacoesModule.
 */
import "reflect-metadata";

import { AppModule } from "../app.module";

// O decorator de AppModule roda ConfigModule.forRoot({ validate }) ao importar; o teste so le metadata e nao
// precisa das variaveis de ambiente de producao.
jest.mock("../common/env-validation", () => ({ validateEnv: (config: Record<string, unknown>) => config }));
import { CotacaoEnvioModule } from "./cotacao-envio.module";
import { CotacaoLinkModule } from "./cotacao-link.module";
import { CotacaoPedidoModule } from "./cotacao-pedido.module";
import { CotacaoPrecosModule } from "./cotacao-precos.module";
import { CotacoesModule } from "./cotacoes.module";

const RESERVADOS = [CotacaoLinkModule, CotacaoPedidoModule, CotacaoPrecosModule, CotacaoEnvioModule];

function meta(chave: string, alvo: object): unknown[] {
  return (Reflect.getMetadata(chave, alvo) as unknown[] | undefined) ?? [];
}

describe("modulos reservados da cotacao (61-17)", () => {
  it.each(RESERVADOS.map((m) => [m.name, m] as const))("%s e um modulo Nest registrado (reservado; os planos 61-08, 61-10, 61-12, 61-13 e 61-19 o preenchem)", (_nome, modulo) => {
    // @Module aplicado: a classe carrega a metadata de modulo (as chaves existem, mesmo vazias). Nao exige modulo
    // vazio: cada plano posterior preenche o seu.
    expect(Reflect.getMetadataKeys(modulo)).toEqual(expect.arrayContaining(["imports", "controllers", "providers"]));
  });

  it("AppModule importa CotacoesModule e os quatro modulos reservados", () => {
    const imports = meta("imports", AppModule);
    for (const m of [CotacoesModule, ...RESERVADOS]) {
      expect(imports).toContain(m);
    }
  });

  it("CotacoesModule nao importa nenhum modulo reservado (sem ciclo)", () => {
    const imports = meta("imports", CotacoesModule);
    for (const m of RESERVADOS) {
      expect(imports).not.toContain(m);
    }
  });
});
