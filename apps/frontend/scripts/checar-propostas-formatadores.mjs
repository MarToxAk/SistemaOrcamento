// Checagem executavel dos formatadores e das regras de estado de tela da area de propostas (Fase 55, T-55-42).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-propostas-formatadores.mjs
import assert from "node:assert/strict";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const f = await import(new URL("../src/app/propostas/_shared/formatadores.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

// formatarDinheiro
const dinheiro = [
  ["3.85", "R$ 3,85"],
  ["0", "R$ 0,00"],
  ["1234567.89", "R$ 1.234.567,89"],
  ["-3.45", "-R$ 3,45"],
  ["3.456", "R$ 3,46"],
  ["0.005", "R$ 0,01"],
  ["999.999", "R$ 1.000,00"],
  ["-0.001", "R$ 0,00"],
  ["", "—"],
  ["abc", "—"],
  ["1,5", "—"],
  ["1.2.3", "—"],
];
for (const [entrada, esperado] of dinheiro) {
  caso(`formatarDinheiro ${JSON.stringify(entrada)} = ${esperado}`, () => {
    assert.equal(f.formatarDinheiro(entrada), esperado);
  });
}
caso("formatarDinheiro null e undefined = —", () => {
  assert.equal(f.formatarDinheiro(null), "—");
  assert.equal(f.formatarDinheiro(undefined), "—");
});

// formatarPrecoUnitario (2 casas, ou 3 quando o 3o decimal nao e zero)
const precosUnitarios = [
  ["3.456", "R$ 3,456"],
  ["3.500", "R$ 3,50"],
  ["3.85", "R$ 3,85"],
  ["0.125", "R$ 0,125"],
  ["0.000", "R$ 0,00"],
  ["1234.5", "R$ 1.234,50"],
  ["1234567.890", "R$ 1.234.567,89"],
  ["3.4567", "R$ 3,457"],
  ["3.9996", "R$ 4,00"],
  ["-3.456", "-R$ 3,456"],
  ["-0.0004", "R$ 0,00"],
  ["", "—"],
  ["abc", "—"],
];
for (const [entrada, esperado] of precosUnitarios) {
  caso(`formatarPrecoUnitario ${JSON.stringify(entrada)} = ${esperado}`, () => {
    assert.equal(f.formatarPrecoUnitario(entrada), esperado);
  });
}
caso("formatarPrecoUnitario null e undefined = —", () => {
  assert.equal(f.formatarPrecoUnitario(null), "—");
  assert.equal(f.formatarPrecoUnitario(undefined), "—");
});

// lerPrecoFinal (campo do preco final, ate 3 casas)
const precosFinaisValidos = [
  ["3,456", 3.456],
  ["3.456", 3.456],
  [" 0,125 ", 0.125],
  ["12", 12],
];
for (const [entrada, esperado] of precosFinaisValidos) {
  caso(`lerPrecoFinal ${JSON.stringify(entrada)} = ${esperado}`, () => {
    assert.deepEqual(f.lerPrecoFinal(entrada), { valor: esperado });
  });
}
caso("lerPrecoFinal 4 casas recusa e cita 3 casas", () => {
  const r = f.lerPrecoFinal("3,4567");
  assert.ok("erro" in r);
  assert.match(r.erro, /3 casas/);
});
for (const zero of ["0", "0,000"]) {
  caso(`lerPrecoFinal ${JSON.stringify(zero)} recusa: maior que zero`, () => {
    assert.deepEqual(f.lerPrecoFinal(zero), { erro: "O preço final deve ser maior que zero." });
  });
}
for (const invalido of ["", "abc", "-1", "12345678"]) {
  caso(`lerPrecoFinal ${JSON.stringify(invalido)} recusa`, () => {
    assert.ok("erro" in f.lerPrecoFinal(invalido));
  });
}

// formatarQuantidade
const quantidades = [
  ["2.000", "2"],
  ["1.500", "1,5"],
  ["0.250", "0,25"],
  ["10000.000", "10.000"],
  ["0.000", "0"],
  ["", "—"],
  ["x", "—"],
];
for (const [entrada, esperado] of quantidades) {
  caso(`formatarQuantidade ${JSON.stringify(entrada)} = ${esperado}`, () => {
    assert.equal(f.formatarQuantidade(entrada), esperado);
  });
}

// formatarMargem
const margens = [
  ["66.675", "66,7%"],
  ["350.000", "350,0%"],
  ["246.000", "246,0%"],
  ["-3.333", "-3,3%"],
  ["-3.448", "-3,4%"],
  ["0.000", "0,0%"],
  ["-0.04", "0,0%"],
  ["99.95", "100,0%"],
  [null, "—"],
  ["invalido", "—"],
  ["", "—"],
];
for (const [entrada, esperado] of margens) {
  caso(`formatarMargem ${JSON.stringify(entrada)} = ${esperado}`, () => {
    assert.equal(f.formatarMargem(entrada), esperado);
  });
}

// temCusto (D-12 revisado): so decimal maior que zero
for (const [entrada, esperado] of [
  ["15.600", true],
  ["0.001", true],
  [null, false],
  [undefined, false],
  ["", false],
  ["0", false],
  ["0.000", false],
  ["-1.000", false],
  ["abc", false],
]) {
  caso(`temCusto ${JSON.stringify(entrada)} = ${esperado}`, () => assert.equal(f.temCusto(entrada), esperado));
}

// tiposDeAjuste (D-31): MARGEM so com custo, ordem fixa; PERCENTUAL nunca e oferecido (Fase 56)
caso("tiposDeAjuste com custo inclui MARGEM por ultimo, em ordem fixa", () => {
  assert.deepEqual(f.tiposDeAjuste("15.600"), ["NENHUM", "VALOR", "MARGEM"]);
});
caso("tiposDeAjuste sem custo nao oferece MARGEM", () => {
  for (const custo of [null, undefined, "", "0", "0.000", "-1.000", "x"]) {
    assert.deepEqual(f.tiposDeAjuste(custo), ["NENHUM", "VALOR"]);
  }
});

caso("tiposDeAjuste nunca oferece PERCENTUAL", () => {
  for (const custo of ["15.600", null, undefined, "", "0.000"]) {
    assert.equal(f.tiposDeAjuste(custo).includes("PERCENTUAL"), false);
  }
});

// rotuloAjuste: os mesmos rotulos do seletor, mais o rotulo somente leitura do legado
caso("rotuloAjuste devolve os rotulos do seletor", () => {
  assert.equal(f.rotuloAjuste("NENHUM"), "Nenhum");
  assert.equal(f.rotuloAjuste("PERCENTUAL"), "Percentual % (legado)");
  assert.equal(f.rotuloAjuste("VALOR"), "Preço final R$");
  assert.equal(f.rotuloAjuste("MARGEM"), "Margem %");
});
caso("rotuloAjuste desconhecido volta como veio", () => {
  assert.equal(f.rotuloAjuste("OUTRO"), "OUTRO");
});

// rotuloStatus e classeStatus
const status = [
  ["RASCUNHO", "Rascunho", "bg-secondary"],
  ["LANCANDO", "Lançando", "bg-warning text-dark"],
  ["ENVIADA", "Enviada", "bg-primary"],
  ["FECHADA", "Fechada", "bg-success"],
  ["CANCELADA", "Cancelada", "bg-danger"],
];
for (const [s, rotulo, classe] of status) {
  caso(`rotuloStatus ${s}`, () => assert.equal(f.rotuloStatus(s), rotulo));
  caso(`classeStatus ${s}`, () => assert.equal(f.classeStatus(s), classe));
}
caso("rotuloStatus desconhecido devolve o texto recebido", () => {
  assert.equal(f.rotuloStatus("OUTRO"), "OUTRO");
  assert.equal(f.rotuloStatus("constructor"), "constructor");
});
caso("classeStatus desconhecido e neutra", () => {
  assert.equal(f.classeStatus("OUTRO"), "bg-light text-dark border");
  assert.notEqual(f.classeStatus("OUTRO"), f.classeStatus("CANCELADA"));
});

// mensagemDeErro
caso("mensagemDeErro prefere mensagem", () => {
  assert.equal(f.mensagemDeErro({ mensagem: "m", error: "e" }, "p"), "m");
});
caso("mensagemDeErro usa error quando nao ha mensagem", () => {
  assert.equal(f.mensagemDeErro({ error: "e" }, "p"), "e");
});
caso("mensagemDeErro cai no padrao para nulo, texto e sem campos", () => {
  assert.equal(f.mensagemDeErro(null, "p"), "p");
  assert.equal(f.mensagemDeErro(undefined, "p"), "p");
  assert.equal(f.mensagemDeErro("texto", "p"), "p");
  assert.equal(f.mensagemDeErro({}, "p"), "p");
  assert.equal(f.mensagemDeErro({ mensagem: "" }, "p"), "p");
  assert.equal(f.mensagemDeErro({ mensagem: 42 }, "p"), "p");
});

// podeEditar (D-08): so RASCUNHO exato
caso("podeEditar aceita RASCUNHO", () => assert.equal(f.podeEditar("RASCUNHO"), true));
for (const s of ["LANCANDO", "ENVIADA", "FECHADA", "CANCELADA", "rascunho", "Rascunho", " RASCUNHO", "", null, undefined]) {
  caso(`podeEditar recusa ${JSON.stringify(s)}`, () => assert.equal(f.podeEditar(s), false));
}

// linhaEstado (D-13): so traduz a flag do servidor
caso("linhaEstado flag verdadeira destaca", () => {
  assert.deepEqual(f.linhaEstado({ abaixoDoCusto: true }), { classe: "table-danger", alerta: "Preço abaixo do custo" });
});
caso("linhaEstado flag falsa nao destaca", () => {
  assert.deepEqual(f.linhaEstado({ abaixoDoCusto: false }), { classe: "", alerta: null });
});
caso("linhaEstado flag nula nao destaca", () => {
  assert.deepEqual(f.linhaEstado({ abaixoDoCusto: null }), { classe: "", alerta: null });
});
caso("linhaEstado flag ausente nao destaca", () => {
  assert.deepEqual(f.linhaEstado({}), { classe: "", alerta: null });
});
caso("linhaEstado preco igual ao custo (margem 0, flag falsa) nao destaca", () => {
  const item = { abaixoDoCusto: false, precoUnitario: "2.00", custoUnitario: "2.00", margemPercentual: "0.000" };
  assert.deepEqual(f.linhaEstado(item), { classe: "", alerta: null });
});
caso("linhaEstado nao recalcula: preco menor que custo com flag falsa nao destaca", () => {
  const item = { abaixoDoCusto: false, precoUnitario: "1.00", custoUnitario: "2.00", margemPercentual: "-100.000" };
  assert.deepEqual(f.linhaEstado(item), { classe: "", alerta: null });
});
caso("linhaEstado semPreco destaca como aviso", () => {
  assert.deepEqual(f.linhaEstado({ semPreco: true }), {
    classe: "table-warning",
    alerta: "Sem preço: informe o preço final ou aplique a margem",
  });
  assert.deepEqual(f.linhaEstado({ semPreco: true, abaixoDoCusto: false }), {
    classe: "table-warning",
    alerta: "Sem preço: informe o preço final ou aplique a margem",
  });
});
caso("linhaEstado abaixoDoCusto tem prioridade sobre semPreco", () => {
  assert.deepEqual(f.linhaEstado({ abaixoDoCusto: true, semPreco: true }), {
    classe: "table-danger",
    alerta: "Preço abaixo do custo",
  });
});
caso("linhaEstado sem as duas flags nao destaca", () => {
  assert.deepEqual(f.linhaEstado({ abaixoDoCusto: false, semPreco: false }), { classe: "", alerta: null });
  assert.deepEqual(f.linhaEstado({ semPreco: null }), { classe: "", alerta: null });
});
caso("linhaEstado nunca devolve indicador de bloqueio", () => {
  const r = f.linhaEstado({ abaixoDoCusto: true });
  assert.deepEqual(Object.keys(r).sort(), ["alerta", "classe"]);
});

// ehItemAvulso e codigoItem (Fase 56)
caso("ehItemAvulso: flag verdadeira ou idproduto nulo", () => {
  assert.equal(f.ehItemAvulso({ avulso: true, idproduto: null }), true);
  assert.equal(f.ehItemAvulso({ idproduto: null }), true);
  assert.equal(f.ehItemAvulso({ avulso: true, idproduto: 7 }), true);
});
caso("ehItemAvulso: item do Athos nao e avulso", () => {
  assert.equal(f.ehItemAvulso({ avulso: false, idproduto: 7 }), false);
  assert.equal(f.ehItemAvulso({ idproduto: 7 }), false);
  assert.equal(f.ehItemAvulso({ avulso: null, idproduto: 0 }), false);
});
caso("codigoItem: avulso mostra o travessao e item do Athos mostra o codigo", () => {
  assert.equal(f.codigoItem({ idproduto: null }), "—");
  assert.equal(f.codigoItem({ avulso: true, idproduto: null }), "—");
  assert.equal(f.codigoItem({ avulso: true, idproduto: 9 }), "—");
  assert.equal(f.codigoItem({ avulso: false, idproduto: 1234 }), "1234");
  assert.equal(f.codigoItem({ idproduto: 5 }), "5");
});

// resumoPulados: aviso dos itens sem custo que "Aplicar margem em todos" nao tocou
caso("resumoPulados lista vazia ou invalida = texto vazio", () => {
  assert.equal(f.resumoPulados([]), "");
  assert.equal(f.resumoPulados(null), "");
  assert.equal(f.resumoPulados(undefined), "");
  assert.equal(f.resumoPulados("texto"), "");
  assert.equal(f.resumoPulados({}), "");
  assert.equal(f.resumoPulados([null, 3, {}, { sequencia: "2", nome: "x" }, { sequencia: 2 }]), "");
});
caso("resumoPulados um item", () => {
  assert.equal(
    f.resumoPulados([{ id: "a", sequencia: 2, nome: "Caneta azul" }]),
    "1 item pulado por falta de custo: linha 2 (Caneta azul)",
  );
});
caso("resumoPulados varios itens", () => {
  assert.equal(
    f.resumoPulados([
      { id: "a", sequencia: 2, nome: "Caneta" },
      { id: "b", sequencia: 5, nome: "Papel A4" },
    ]),
    "2 itens pulados por falta de custo: linha 2 (Caneta), linha 5 (Papel A4)",
  );
});
caso("resumoPulados ignora entrada invalida no meio da lista", () => {
  assert.equal(
    f.resumoPulados([null, { id: "a", sequencia: 3, nome: "Cola" }]),
    "1 item pulado por falta de custo: linha 3 (Cola)",
  );
});
caso("resumoPulados devolve texto, nunca HTML interpretado (nome e preservado como veio)", () => {
  assert.equal(
    f.resumoPulados([{ id: "a", sequencia: 1, nome: "<b>x</b>" }]),
    "1 item pulado por falta de custo: linha 1 (<b>x</b>)",
  );
});

// lerNumeroOrcamento (quick 261211-eo9): numero do orcamento do Athos digitado
caso("lerNumeroOrcamento aceita numeros validos (com espacos aparados)", () => {
  assert.deepEqual(f.lerNumeroOrcamento("123"), { numero: 123 });
  assert.deepEqual(f.lerNumeroOrcamento(" 456 "), { numero: 456 });
  assert.deepEqual(f.lerNumeroOrcamento("1"), { numero: 1 });
  assert.deepEqual(f.lerNumeroOrcamento("2147483647"), { numero: 2147483647 });
});
caso("lerNumeroOrcamento vazio pede o numero", () => {
  assert.deepEqual(f.lerNumeroOrcamento(""), { erro: "Informe o número do orçamento do Athos." });
  assert.deepEqual(f.lerNumeroOrcamento("   "), { erro: "Informe o número do orçamento do Athos." });
});
for (const entrada of ["abc", "12,5", "12.5", "0", "00", "007", "2147483648", "99999999999", "-3", "1e3", "12 3"]) {
  caso(`lerNumeroOrcamento recusa ${JSON.stringify(entrada)}`, () => {
    assert.deepEqual(f.lerNumeroOrcamento(entrada), { erro: "Use somente números, de 1 a 2147483647 (ex.: 12345)." });
  });
}

// resumoImportacaoOrcamento (quick 261211-eo9): linhas do resumo apos importar
caso("resumoImportacaoOrcamento so a contagem (plural e singular)", () => {
  assert.deepEqual(
    f.resumoImportacaoOrcamento({ idorcamento: 123, itensImportados: 2, avulsos: [], clienteDefinido: false, orcamentoCancelado: false }),
    ["2 itens importados do orçamento nº 123."],
  );
  assert.deepEqual(
    f.resumoImportacaoOrcamento({ idorcamento: 9, itensImportados: 1, avulsos: [], clienteDefinido: false, orcamentoCancelado: false }),
    ["1 item importado do orçamento nº 9."],
  );
});
caso("resumoImportacaoOrcamento avulsos agrupados por motivo", () => {
  const linhas = f.resumoImportacaoOrcamento({
    idorcamento: 5,
    itensImportados: 4,
    avulsos: [
      { sequenciaOrcamento: 2, nome: "Caneta", motivo: "PRODUTO_INDISPONIVEL" },
      { sequenciaOrcamento: 5, nome: "Papel", motivo: "PRODUTO_INDISPONIVEL" },
      { sequenciaOrcamento: 3, nome: "Fita", motivo: "QUANTIDADE_FRACIONADA" },
    ],
    clienteDefinido: false,
    orcamentoCancelado: false,
  });
  assert.deepEqual(linhas, [
    "4 itens importados do orçamento nº 5.",
    "2 itens entraram como item avulso porque o produto está inativo ou fora do cadastro do Athos: linha 2 (Caneta), linha 5 (Papel)",
    "1 item entrou como item avulso porque o produto não aceita a quantidade fracionada do orçamento: linha 3 (Fita)",
  ]);
});
caso("resumoImportacaoOrcamento cliente definido e orcamento cancelado", () => {
  assert.deepEqual(
    f.resumoImportacaoOrcamento({ idorcamento: 7, itensImportados: 1, avulsos: [], clienteDefinido: true, orcamentoCancelado: true }),
    [
      "1 item importado do orçamento nº 7.",
      "Cliente do orçamento definido na proposta.",
      "Atenção: este orçamento está cancelado no Athos.",
    ],
  );
});
caso("resumoImportacaoOrcamento entrada malformada devolve lista vazia", () => {
  for (const entrada of [null, undefined, "x", 3, [], {}, { idorcamento: 1 }, { itensImportados: 1 }, { idorcamento: "1", itensImportados: "2" }]) {
    assert.deepEqual(f.resumoImportacaoOrcamento(entrada), []);
  }
});
caso("resumoImportacaoOrcamento ignora avulsos malformados e preserva o nome como texto", () => {
  const linhas = f.resumoImportacaoOrcamento({
    idorcamento: 1,
    itensImportados: 2,
    avulsos: [null, 3, { sequenciaOrcamento: "1", nome: "x" }, { sequenciaOrcamento: 4, nome: "<b>x</b>", motivo: "PRODUTO_INDISPONIVEL" }],
  });
  assert.equal(linhas.length, 2);
  assert.ok(linhas[1].endsWith("linha 4 (<b>x</b>)"));
});

// podeGerar (D-07): ciencia + assinante preenchido + nenhuma chamada pendente
caso("podeGerar com ciencia, assinante e sem chamada pendente habilita", () => {
  assert.equal(f.podeGerar({ ciencia: true, assinanteNome: "Maria", pendente: false }), true);
});
caso("podeGerar sem ciencia nao habilita", () => {
  assert.equal(f.podeGerar({ ciencia: false, assinanteNome: "Maria", pendente: false }), false);
});
caso("podeGerar com assinante vazio nao habilita", () => {
  assert.equal(f.podeGerar({ ciencia: true, assinanteNome: "", pendente: false }), false);
});
caso("podeGerar com assinante so de espacos nao habilita", () => {
  assert.equal(f.podeGerar({ ciencia: true, assinanteNome: "   ", pendente: false }), false);
});
caso("podeGerar com chamada pendente nao habilita", () => {
  assert.equal(f.podeGerar({ ciencia: true, assinanteNome: "Maria", pendente: true }), false);
});
caso("podeGerar com assinante nao textual nao habilita", () => {
  assert.equal(f.podeGerar({ ciencia: true, assinanteNome: undefined, pendente: false }), false);
});

// numeroDaProposta: numero proprio, legado do Athos ou nulo
caso("numeroDaProposta usa o numero proprio quando preenchido", () => {
  assert.equal(f.numeroDaProposta({ numeroExibicao: "P-0001", idorcamentoAthos: null }), "P-0001");
  assert.equal(f.numeroDaProposta({ numeroExibicao: "P-0002", idorcamentoAthos: 777 }), "P-0002");
});
caso("numeroDaProposta legado cai no numero do Athos como texto", () => {
  assert.equal(f.numeroDaProposta({ numeroExibicao: null, idorcamentoAthos: 777 }), "777");
  assert.equal(f.numeroDaProposta({ numeroExibicao: "  ", idorcamentoAthos: 777 }), "777");
});
caso("numeroDaProposta sem nenhum numero = null", () => {
  assert.equal(f.numeroDaProposta({ numeroExibicao: null, idorcamentoAthos: null }), null);
  assert.equal(f.numeroDaProposta({}), null);
});

// nomeClienteProposta: o digitado vence o do Athos
caso("nomeClienteProposta: o cliente digitado vence o do Athos", () => {
  assert.equal(
    f.nomeClienteProposta({ cliente: { razaoSocial: "Athos SA" }, clienteOverride: { razaoSocial: "Digitado Ltda" } }),
    "Digitado Ltda",
  );
});
caso("nomeClienteProposta: razao social do Athos, depois nome fantasia", () => {
  assert.equal(f.nomeClienteProposta({ cliente: { razaoSocial: "Athos SA", nomeFantasia: "Fantasia" }, clienteOverride: null }), "Athos SA");
  assert.equal(f.nomeClienteProposta({ cliente: { razaoSocial: null, nomeFantasia: "Fantasia" }, clienteOverride: null }), "Fantasia");
});
caso("nomeClienteProposta: vazio, espacos e ausente = null", () => {
  assert.equal(f.nomeClienteProposta({ cliente: null, clienteOverride: null }), null);
  assert.equal(f.nomeClienteProposta({ cliente: { razaoSocial: "  ", nomeFantasia: "" }, clienteOverride: { razaoSocial: "   " } }), null);
  assert.equal(f.nomeClienteProposta({ cliente: { razaoSocial: "Athos SA" }, clienteOverride: { razaoSocial: "   " } }), "Athos SA");
  assert.equal(f.nomeClienteProposta({}), null);
});

// bloqueiosParaGerar: o que falta para gerar, na ordem do servidor
const BLOQ_CLIENTE = "Informe o cliente da proposta (do Athos ou digitado).";
const BLOQ_ITENS = "Adicione pelo menos um item.";
caso("bloqueiosParaGerar sem cliente", () => {
  assert.deepEqual(f.bloqueiosParaGerar({ itens: [{ sequencia: 1, semPreco: false }], clienteNome: null }), [BLOQ_CLIENTE]);
  assert.deepEqual(f.bloqueiosParaGerar({ itens: [{ sequencia: 1, semPreco: false }], clienteNome: "   " }), [BLOQ_CLIENTE]);
});
caso("bloqueiosParaGerar sem itens", () => {
  assert.deepEqual(f.bloqueiosParaGerar({ itens: [], clienteNome: "Maria" }), [BLOQ_ITENS]);
});
caso("bloqueiosParaGerar lista as sequencias das linhas sem preco", () => {
  assert.deepEqual(
    f.bloqueiosParaGerar({
      itens: [
        { sequencia: 1, semPreco: false },
        { sequencia: 2, semPreco: true },
        { sequencia: 5, semPreco: true },
      ],
      clienteNome: "Maria",
    }),
    ["Itens sem preço: linhas 2, 5. Informe o preço final ou aplique a margem."],
  );
  assert.deepEqual(f.bloqueiosParaGerar({ itens: [{ sequencia: 3, semPreco: true }], clienteNome: "Maria" }), [
    "Itens sem preço: linha 3. Informe o preço final ou aplique a margem.",
  ]);
});
caso("bloqueiosParaGerar varios juntos na ordem cliente, itens, sem preco", () => {
  assert.deepEqual(f.bloqueiosParaGerar({ itens: [], clienteNome: null }), [BLOQ_CLIENTE, BLOQ_ITENS]);
  assert.deepEqual(
    f.bloqueiosParaGerar({ itens: [{ sequencia: 1, semPreco: true }], clienteNome: undefined }),
    [BLOQ_CLIENTE, "Itens sem preço: linha 1. Informe o preço final ou aplique a margem."],
  );
});
caso("bloqueiosParaGerar nenhum quando ha cliente, itens e todos com preco", () => {
  assert.deepEqual(f.bloqueiosParaGerar({ itens: [{ sequencia: 1, semPreco: false }, { sequencia: 2 }], clienteNome: "Maria" }), []);
});

// acoesDisponiveis: a acao one-way "gerar" so existe em RASCUNHO
caso("acoesDisponiveis RASCUNHO", () => {
  assert.deepEqual(f.acoesDisponiveis("RASCUNHO", false), ["previa", "gerar", "cancelar"]);
  assert.deepEqual(f.acoesDisponiveis("RASCUNHO", true), ["previa", "gerar", "cancelar"]);
});
caso("acoesDisponiveis LANCANDO", () => {
  assert.deepEqual(f.acoesDisponiveis("LANCANDO", false), ["recuperar"]);
  assert.deepEqual(f.acoesDisponiveis("LANCANDO", true), ["recuperar"]);
});
caso("acoesDisponiveis ENVIADA com PDF", () => {
  assert.deepEqual(f.acoesDisponiveis("ENVIADA", true), ["pdf", "duplicar", "fechar", "cancelar"]);
});
caso("acoesDisponiveis ENVIADA sem PDF omite pdf", () => {
  assert.deepEqual(f.acoesDisponiveis("ENVIADA", false), ["duplicar", "fechar", "cancelar"]);
});
for (const s of ["FECHADA", "CANCELADA"]) {
  caso(`acoesDisponiveis ${s} com PDF`, () => assert.deepEqual(f.acoesDisponiveis(s, true), ["pdf", "duplicar"]));
  caso(`acoesDisponiveis ${s} sem PDF omite pdf`, () => assert.deepEqual(f.acoesDisponiveis(s, false), ["duplicar"]));
}
for (const s of ["OUTRO", "", null, undefined, "rascunho", "Rascunho", " RASCUNHO"]) {
  caso(`acoesDisponiveis status desconhecido ${JSON.stringify(s)} = lista vazia`, () => {
    assert.deepEqual(f.acoesDisponiveis(s, true), []);
    assert.deepEqual(f.acoesDisponiveis(s, false), []);
  });
}
// acoesDisponiveis com opcoes (lancamento opcional no Athos) e podeLancar
caso("acoesDisponiveis ENVIADA sem opcoes continua sem lancar", () => {
  assert.deepEqual(f.acoesDisponiveis("ENVIADA", true), ["pdf", "duplicar", "fechar", "cancelar"]);
});
caso("acoesDisponiveis ENVIADA ainda nao lancada oferece lancar depois do pdf", () => {
  assert.deepEqual(f.acoesDisponiveis("ENVIADA", true, { jaLancada: false }), ["pdf", "lancar", "duplicar", "fechar", "cancelar"]);
  assert.deepEqual(f.acoesDisponiveis("ENVIADA", false, { jaLancada: false }), ["lancar", "duplicar", "fechar", "cancelar"]);
});
caso("acoesDisponiveis proposta emitida oferece pdf mesmo sem arquivo gravado (o servidor regenera)", () => {
  assert.deepEqual(f.acoesDisponiveis("ENVIADA", false, { emitida: true }), ["pdf", "lancar", "duplicar", "fechar", "cancelar"]);
  assert.deepEqual(f.acoesDisponiveis("FECHADA", false, { emitida: true }), ["pdf", "duplicar"]);
  assert.deepEqual(f.acoesDisponiveis("CANCELADA", false, { emitida: true }), ["pdf", "duplicar"]);
  assert.deepEqual(f.acoesDisponiveis("CANCELADA", false, { emitida: false }), ["duplicar"]);
  assert.deepEqual(f.acoesDisponiveis("RASCUNHO", false, { emitida: true }), ["previa", "gerar", "cancelar"]);
});
caso("acoesDisponiveis ENVIADA ja lancada nao oferece lancar", () => {
  assert.deepEqual(f.acoesDisponiveis("ENVIADA", true, { jaLancada: true }), ["pdf", "duplicar", "fechar", "cancelar"]);
});
caso("acoesDisponiveis ENVIADA com reserva presa oferece recuperar", () => {
  assert.deepEqual(
    f.acoesDisponiveis("ENVIADA", true, { jaLancada: false, lancamentoAthosEmAndamento: true }),
    ["pdf", "lancar", "recuperar", "duplicar", "fechar", "cancelar"],
  );
  assert.deepEqual(
    f.acoesDisponiveis("ENVIADA", true, { jaLancada: false, lancamentoAthosEmAndamento: false }).includes("recuperar"),
    false,
  );
});
caso("acoesDisponiveis FECHADA e CANCELADA nunca oferecem lancar", () => {
  for (const s of ["FECHADA", "CANCELADA"]) {
    assert.deepEqual(f.acoesDisponiveis(s, true, { jaLancada: false }), ["pdf", "duplicar"]);
    assert.deepEqual(f.acoesDisponiveis(s, false, { jaLancada: false, lancamentoAthosEmAndamento: true }), ["duplicar"]);
  }
});
caso("acoesDisponiveis status desconhecido com opcoes = lista vazia", () => {
  for (const s of ["enviada", "X", "", null, undefined]) {
    assert.deepEqual(f.acoesDisponiveis(s, true, { jaLancada: false, lancamentoAthosEmAndamento: true }), []);
  }
});
caso("acoesDisponiveis RASCUNHO e LANCANDO nao mudam com opcoes", () => {
  assert.deepEqual(f.acoesDisponiveis("RASCUNHO", true, { jaLancada: false }), ["previa", "gerar", "cancelar"]);
  assert.deepEqual(f.acoesDisponiveis("LANCANDO", false, { lancamentoAthosEmAndamento: true }), ["recuperar"]);
});
caso("podeLancar so com ciencia e sem chamada pendente", () => {
  assert.equal(f.podeLancar({ ciencia: true, pendente: false }), true);
  assert.equal(f.podeLancar({ ciencia: false, pendente: false }), false);
  assert.equal(f.podeLancar({ ciencia: true, pendente: true }), false);
  assert.equal(f.podeLancar({ ciencia: false, pendente: true }), false);
});
caso("acoesDisponiveis: gerar nao esta em nenhum status alem de RASCUNHO", () => {
  for (const s of ["LANCANDO", "ENVIADA", "FECHADA", "CANCELADA", "OUTRO", "", null, undefined, "rascunho"]) {
    for (const pdf of [true, false]) {
      assert.equal(f.acoesDisponiveis(s, pdf).includes("gerar"), false, `gerar em ${JSON.stringify(s)}`);
    }
  }
  assert.equal(f.acoesDisponiveis("RASCUNHO", false).includes("gerar"), true);
});

// lerQuantidadeLote: validacao de campo (virgula ou ponto, 3 casas, 0,001 a 10.000), nao parser de colagem
const quantidadesLote = [
  ["2", 2],
  ["2,5", 2.5],
  ["2.5", 2.5],
  [" 0,001 ", 0.001],
  ["10000", 10000],
  ["1,234", 1.234],
  [2.5, 2.5],
  ["0", null],
  ["0,0005", null],
  ["10000,001", null],
  ["10001", null],
  ["1,2345", null],
  ["-1", null],
  ["1e3", null],
  ["1.000,5", null],
  ["abc", null],
  ["", null],
  [null, null],
  [undefined, null],
  [Number.NaN, null],
  [Infinity, null],
  [1e-7, null],
];
for (const [entrada, esperado] of quantidadesLote) {
  caso(`lerQuantidadeLote ${String(entrada)} = ${esperado}`, () => {
    assert.equal(f.lerQuantidadeLote(entrada), esperado);
  });
}

// montarItensLote: so linhas validas, ordem original, sem campos extras (nada de preco ou custo)
const analisadas = [
  { linha: 1, textoOriginal: "Item;Qtd", ignorada: true },
  { linha: 2, textoOriginal: "Caneta; 10; CX", nome: "Caneta azul", quantidade: 10, unidade: "CX" },
  { linha: 3, textoOriginal: "???", erro: "Quantidade nao encontrada" },
  { linha: 4, textoOriginal: "Papel; 2,5", nome: "Papel A4", quantidade: 2.5 },
  { linha: 5, textoOriginal: "Grampo; 0", nome: "Grampo", quantidade: 0, erro: "Quantidade invalida" },
  { linha: 6, textoOriginal: "Lapis; 3; ", nome: "Lapis", quantidade: 3, unidade: "  ", preco: 9, custoUnitario: 4 },
];
caso("montarItensLote devolve so as linhas validas na ordem original", () => {
  assert.deepEqual(f.montarItensLote(analisadas), [
    { nome: "Caneta azul", quantidade: 10, unidade: "CX" },
    { nome: "Papel A4", quantidade: 2.5 },
    { nome: "Lapis", quantidade: 3 },
  ]);
});
caso("montarItensLote nunca carrega preco, custo nem outros campos", () => {
  for (const item of f.montarItensLote(analisadas)) {
    for (const chave of Object.keys(item)) assert.ok(["nome", "quantidade", "unidade"].includes(chave), chave);
    assert.equal(typeof item.quantidade, "number");
  }
});
caso("montarItensLote ignora linha ignorada, com erro, sem nome ou sem quantidade legivel", () => {
  assert.deepEqual(
    f.montarItensLote([
      { ignorada: true, nome: "X", quantidade: 1 },
      { erro: "ruim", nome: "X", quantidade: 1 },
      { nome: "   ", quantidade: 1 },
      { nome: "Sem qtd" },
      { nome: "Qtd ruim", quantidade: 20000 },
      { nome: "A".repeat(201), quantidade: 1 },
      { nome: "Unidade longa", quantidade: 1, unidade: "ABCDEFGHIJK" },
      null,
    ]),
    [],
  );
});
caso("montarItensLote com entrada que nao e lista devolve lista vazia", () => {
  assert.deepEqual(f.montarItensLote(null), []);
  assert.deepEqual(f.montarItensLote(undefined), []);
  assert.deepEqual(f.montarItensLote("texto"), []);
  assert.deepEqual(f.montarItensLote([]), []);
});

// resumoAnalise
const resumos = [
  [{ validas: 12, invalidas: 2, ignoradas: 1 }, "12 linhas lidas, 1 ignorada, 2 para corrigir"],
  [{ validas: 1, invalidas: 1, ignoradas: 2 }, "1 linha lida, 2 ignoradas, 1 para corrigir"],
  [{ validas: 5, invalidas: 0, ignoradas: 0 }, "5 linhas lidas"],
  [{ validas: 0, invalidas: 3, ignoradas: 0 }, "Nenhuma linha lida, 3 para corrigir"],
  [{ validas: 0, invalidas: 0, ignoradas: 0 }, "Nenhuma linha lida"],
  [{ linhas: [], validas: 2, invalidas: 0, ignoradas: 0 }, "2 linhas lidas"],
  [null, ""],
  [undefined, ""],
  ["texto", ""],
  [{}, ""],
  [{ validas: "2", invalidas: 0, ignoradas: 0 }, ""],
  [{ validas: -1, invalidas: 0, ignoradas: 0 }, ""],
  [{ validas: 1.5, invalidas: 0, ignoradas: 0 }, ""],
];
for (const [entrada, esperado] of resumos) {
  caso(`resumoAnalise ${JSON.stringify(entrada)} = ${JSON.stringify(esperado)}`, () => {
    assert.equal(f.resumoAnalise(entrada), esperado);
  });
}

// Correcao e remocao na previa (Task 2): o operador mexe na linha e ela passa a valer
const analiseServidor = {
  linhas: [
    { linha: 1, textoOriginal: "Item;Qtd", ignorada: true },
    { linha: 2, textoOriginal: "Caneta; 10; CX", nome: "Caneta azul", quantidade: "10", unidade: "CX" },
    { linha: 3, textoOriginal: "???", erro: "Quantidade nao encontrada" },
    { linha: 4, textoOriginal: "Papel; 2,5", nome: "Papel A4", quantidade: "2.5" },
    { linha: 5, textoOriginal: "so texto", nome: "so texto", erro: "Quantidade nao encontrada" },
  ],
  validas: 2,
  invalidas: 2,
  ignoradas: 1,
};
caso("linhasDaAnalise converte a resposta do servidor em linhas editaveis", () => {
  const linhas = f.linhasDaAnalise(analiseServidor);
  assert.equal(linhas.length, 5);
  assert.equal(linhas[1].quantidade, "10");
  assert.equal(linhas[3].quantidade, "2,5");
  assert.equal(linhas[2].nome, "");
  assert.equal(linhas[2].quantidade, "");
  assert.equal(linhas[2].erro, "Quantidade nao encontrada");
  assert.equal(linhas[0].ignorada, true);
  assert.deepEqual(f.linhasDaAnalise(null), []);
  assert.deepEqual(f.linhasDaAnalise({ linhas: "x" }), []);
});
caso("linhasDaAnalise tambem aceita quantidade numerica (compatibilidade)", () => {
  const linhas = f.linhasDaAnalise({ linhas: [{ linha: 1, textoOriginal: "x", nome: "x", quantidade: 2.5 }] });
  assert.equal(linhas[0].quantidade, "2,5");
});
caso("montarItensLote sem correcao omite as linhas com erro e usa o texto das quantidades", () => {
  assert.deepEqual(f.montarItensLote(f.linhasDaAnalise(analiseServidor)), [
    { nome: "Caneta azul", quantidade: 10, unidade: "CX" },
    { nome: "Papel A4", quantidade: 2.5 },
  ]);
});
caso("montarItensLote com linha corrigida (quantidade '2,5' vira 2.5, nome corrigido) inclui a linha na ordem", () => {
  const linhas = f.linhasDaAnalise(analiseServidor);
  linhas[2] = { ...linhas[2], nome: "  Cola bastao ", quantidade: "2,5", unidade: "UN", corrigida: true };
  assert.deepEqual(f.montarItensLote(linhas), [
    { nome: "Caneta azul", quantidade: 10, unidade: "CX" },
    { nome: "Cola bastao", quantidade: 2.5, unidade: "UN" },
    { nome: "Papel A4", quantidade: 2.5 },
  ]);
});
caso("montarItensLote omite linha removida e linha corrigida que ainda esta invalida", () => {
  const linhas = f.linhasDaAnalise(analiseServidor);
  linhas[1] = { ...linhas[1], removida: true };
  linhas[2] = { ...linhas[2], nome: "Cola", quantidade: "abc", corrigida: true };
  linhas[4] = { ...linhas[4], quantidade: "", corrigida: true };
  assert.deepEqual(f.montarItensLote(linhas), [{ nome: "Papel A4", quantidade: 2.5 }]);
});
caso("contarPrevia e resumoAnalise acompanham correcoes e remocoes", () => {
  const linhas = f.linhasDaAnalise(analiseServidor);
  assert.deepEqual(f.contarPrevia(linhas), { validas: 2, invalidas: 2, ignoradas: 1 });
  assert.equal(f.resumoAnalise(f.contarPrevia(linhas)), "2 linhas lidas, 1 ignorada, 2 para corrigir");
  linhas[2] = { ...linhas[2], nome: "Cola", quantidade: "3", corrigida: true };
  assert.equal(f.resumoAnalise(f.contarPrevia(linhas)), "3 linhas lidas, 1 ignorada, 1 para corrigir");
  linhas[4] = { ...linhas[4], removida: true };
  assert.equal(f.resumoAnalise(f.contarPrevia(linhas)), "3 linhas lidas, 1 ignorada");
  assert.deepEqual(f.contarPrevia(null), { validas: 0, invalidas: 0, ignoradas: 0 });
});

// validarTextoColado: protecao antes de chamar o servidor (T-56-33)
caso("validarTextoColado recusa vazio, so espacos, mais de 20.000 caracteres e mais de 200 linhas", () => {
  assert.ok(f.validarTextoColado(""));
  assert.ok(f.validarTextoColado("   \n  "));
  assert.ok(f.validarTextoColado(undefined));
  assert.match(f.validarTextoColado("a".repeat(20001)), /20\.000/);
  assert.match(f.validarTextoColado(Array.from({ length: 201 }, (_, i) => `Item ${i}; 1`).join("\n")), /200 linhas/);
});
caso("validarTextoColado aceita ate 20.000 caracteres e 200 linhas nao vazias", () => {
  assert.equal(f.validarTextoColado("a".repeat(20000)), null);
  const duzentas = Array.from({ length: 200 }, (_, i) => `Item ${i}; 1`).join("\n");
  assert.equal(f.validarTextoColado(duzentas), null);
  assert.equal(f.validarTextoColado(`${duzentas}\n\n   \n`), null);
  assert.equal(f.validarTextoColado("Caneta; 2"), null);
});

// podeConfirmarLote
caso("podeConfirmarLote so com ao menos 1 item e sem chamada pendente", () => {
  assert.equal(f.podeConfirmarLote({ itens: [{ nome: "A", quantidade: 1 }], pendente: false }), true);
  assert.equal(f.podeConfirmarLote({ itens: [], pendente: false }), false);
  assert.equal(f.podeConfirmarLote({ itens: [{ nome: "A", quantidade: 1 }], pendente: true }), false);
  assert.equal(f.podeConfirmarLote({ itens: undefined, pendente: false }), false);
});

// estadoVisualAssinatura (Fase 57, D-10, T-57-20, T-57-22)
caso("estadoVisualAssinatura documento assinado nao mostra informacao mesmo com motivo residual", () => {
  const r = f.estadoVisualAssinatura({
    pdfAssinado: true,
    assinatura: { assinado: true, motivo: "Assinatura desligada.", avisoCertificado: null },
  });
  assert.deepEqual(r, { assinada: true, aviso: null, informacao: null });
});
caso("estadoVisualAssinatura nao assinado mostra o motivo aparado", () => {
  const r = f.estadoVisualAssinatura({
    pdfAssinado: false,
    assinatura: { assinado: false, motivo: "  Emitida antes da assinatura.  ", avisoCertificado: null },
  });
  assert.deepEqual(r, { assinada: false, aviso: null, informacao: "Emitida antes da assinatura." });
});
caso("estadoVisualAssinatura motivo e aviso so de espacos viram null", () => {
  const r = f.estadoVisualAssinatura({
    pdfAssinado: false,
    assinatura: { assinado: false, motivo: "   ", avisoCertificado: " \n " },
  });
  assert.deepEqual(r, { assinada: false, aviso: null, informacao: null });
});
caso("estadoVisualAssinatura aviso aparece com PDF assinado", () => {
  const r = f.estadoVisualAssinatura({
    pdfAssinado: true,
    assinatura: { assinado: true, motivo: null, avisoCertificado: "Certificado A1 vence em 12 dia(s)." },
  });
  assert.equal(r.assinada, true);
  assert.equal(r.aviso, "Certificado A1 vence em 12 dia(s).");
});
caso("estadoVisualAssinatura aviso aparece com PDF nao assinado junto do motivo", () => {
  const r = f.estadoVisualAssinatura({
    pdfAssinado: false,
    assinatura: { assinado: false, motivo: "Assinatura pendente.", avisoCertificado: "Certificado A1 vence em 3 dia(s)." },
  });
  assert.deepEqual(r, {
    assinada: false,
    aviso: "Certificado A1 vence em 3 dia(s).",
    informacao: "Assinatura pendente.",
  });
});
caso("estadoVisualAssinatura pdfAssinado ausente cai em assinatura.assinado", () => {
  assert.equal(f.estadoVisualAssinatura({ assinatura: { assinado: true } }).assinada, true);
  assert.equal(f.estadoVisualAssinatura({ assinatura: { assinado: false } }).assinada, false);
  assert.equal(f.estadoVisualAssinatura({ assinatura: { assinado: "true" } }).assinada, false);
});
caso("estadoVisualAssinatura pdfAssinado explicito vence assinatura.assinado", () => {
  assert.equal(f.estadoVisualAssinatura({ pdfAssinado: false, assinatura: { assinado: true } }).assinada, false);
  assert.equal(f.estadoVisualAssinatura({ pdfAssinado: "true" }).assinada, false);
});
caso("estadoVisualAssinatura entradas invalidas devolvem tudo vazio sem lancar", () => {
  const vazio = { assinada: false, aviso: null, informacao: null };
  assert.deepEqual(f.estadoVisualAssinatura(null), vazio);
  assert.deepEqual(f.estadoVisualAssinatura(undefined), vazio);
  assert.deepEqual(f.estadoVisualAssinatura("assinado"), vazio);
  assert.deepEqual(f.estadoVisualAssinatura({}), vazio);
  assert.deepEqual(
    f.estadoVisualAssinatura({ pdfAssinado: 1, assinatura: { assinado: 1, motivo: 2, avisoCertificado: 3 } }),
    vazio,
  );
  assert.deepEqual(f.estadoVisualAssinatura({ assinatura: "x" }), vazio);
});
