import { classificarSituacaoNotaTitulo, EntradaSituacaoNota } from "./cobranca-notas-situacao.util";

const base: EntradaSituacaoNota = {
  valor: 100,
  statusconta: "AVC",
  lotenfse: false,
  nfeAtivas: 0,
  nfeCanceladas: 0,
  temNfseLocal: false,
};

describe("classificarSituacaoNotaTitulo (Fase 59, D-08/D-10/D-11)", () => {
  const casos: Array<[string, Partial<EntradaSituacaoNota>, string, boolean]> = [
    ["valor negativo e isento", { valor: -10 }, "isento", false],
    ["valor negativo vence lotenfse", { valor: -10, lotenfse: true }, "isento", false],
    ["valor negativo vence nota ativa", { valor: -10, nfeAtivas: 1 }, "isento", false],
    ["CAN e isento", { statusconta: "CAN" }, "isento", false],
    ["can minusculo e isento", { statusconta: "can" }, "isento", false],
    ["CAN com espacos e isento", { statusconta: " CAN " }, "isento", false],
    ["CAN com nota ativa continua isento", { statusconta: "CAN", nfeAtivas: 1 }, "isento", false],
    ["AVC sem nada e sem_nota", { statusconta: "AVC" }, "sem_nota", true],
    ["VEN sem nada e sem_nota", { statusconta: "VEN" }, "sem_nota", true],
    ["REC sem nada e sem_nota", { statusconta: "REC" }, "sem_nota", true],
    ["status nulo sem nada e sem_nota", { statusconta: null }, "sem_nota", true],
    ["valor 0 sem nada e sem_nota", { valor: 0 }, "sem_nota", true],
    ["valor nulo conta como 0 e e sem_nota", { valor: null }, "sem_nota", true],
    ["lotenfse e com_nota", { lotenfse: true }, "com_nota", false],
    ["nota ativa e com_nota", { nfeAtivas: 1 }, "com_nota", false],
    ["NFS-e local e com_nota", { temNfseLocal: true }, "com_nota", false],
    ["NFS-e local com 2 canceladas e com_nota", { temNfseLocal: true, nfeCanceladas: 2 }, "com_nota", false],
    ["so canceladas e nfe_cancelada", { nfeCanceladas: 2 }, "nfe_cancelada", true],
    ["ativa mais cancelada e com_nota", { nfeAtivas: 1, nfeCanceladas: 1 }, "com_nota", false],
    ["tudo zerado e sem_nota", {}, "sem_nota", true],
  ];

  it.each(casos)("%s", (_nome, parcial, situacao, semNota) => {
    expect(classificarSituacaoNotaTitulo({ ...base, ...parcial })).toEqual({ situacao, semNota });
  });
});
