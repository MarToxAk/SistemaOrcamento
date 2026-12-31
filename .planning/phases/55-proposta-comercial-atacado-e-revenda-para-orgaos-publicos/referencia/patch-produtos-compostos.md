# Patch de correção: custo dos produtos compostos (Athos)

Data: 2026-12-31. Para a sessão que executa a tarefa `261231-eto` no SistemaOrcamento.
Escrito sobre o commit `94e0b245` e testado também no `e0b09fde`, branch `worktree-agent-aaf08a207d1d58d14`.

> **Os custos e preços deste documento são inventados** (o repositório é público). As regras e contagens são as observadas.

## 1. O que corrigir

O plano parte de "a soma dos itens é sempre o custo de **uma unidade**; `valorcustocaixa = soma × quantidadecaixa`".
**Essa regra veio de uma anotação errada do documento de referência (§7.3 e §7.5).** Com `quantidadecaixa` > 1 existem dois casos:

| Base | Significado | Conta | Exemplo |
|---|---|---|---|
| `caixa` | a soma é o custo da caixa inteira (uma folha que rende N peças) | `caixa = soma`; `unidade = soma / N` | 29420: soma 1,480; N = 4; unidade 0,370 |
| `unidade` | a soma é o custo de uma unidade (um pacote de papel) | `caixa = soma × N`; `unidade = soma` | 29213: soma 31,200; N = 3; caixa 93,600 |

O cadastro não tem campo que diga qual é o caso. O patch **deduz pelo custo gravado antes da mudança** e, se não der para deduzir, não grava e pede a base ao operador.

**Efeito sem o patch:** os 9 compostos de base `caixa` aparecem como divergentes, e confirmar o valor da prévia multiplicaria o custo por N
(29420 iria de 0,370 para 1,480 por unidade).

## 2. Situação dos compostos ativos com quantidadecaixa > 1

| Situação | Qtd. | Produtos |
|---|---|---|
| Base `caixa` | 9 | 1316, 29160, 29161, 29174, 29303, 29417, 29420, 29421, 29423 |
| Base `unidade` | 14 | 6237, 20930, 26248, 27852, 27928, 28253, 28304, 28678, 28774, 28980, 29213, 29216, 29661, 29663 |
| Não dá para deduzir | 10 | 20938, 28526, 28528, 28676, 29031, 29214, 29222, 29418, 29422, 29836 |

- 28526 e 29214 parecem pacotes (`unidade`), mas o custo gravado difere da soma (7,250 × 7,260 e 33,400 × 32,400).
- 29836 está incoerente: `valorcustocaixa` = `valorcustounitario` = 12,700 com 5 por caixa.
- **1316 está certo**: 54,500 / 500 = 0,109. A observação anterior de "quantidade suspeita" estava errada.

## 3. Patch

Altera `athos-composto-custo.util.ts` e acrescenta um arquivo de testes. Salvar o bloco como `compostos.patch` e aplicar na raiz do repositório:

```bash
git apply --check compostos.patch && git apply compostos.patch
```

Se o arquivo já tiver mudado depois do commit base e o `--check` falhar, aplicar as mudanças à mão, mantendo os testes.

```diff
diff --git a/apps/backend/src/modules/integrations/athos/athos-composto-base.util.test.ts b/apps/backend/src/modules/integrations/athos/athos-composto-base.util.test.ts
new file mode 100644
index 0000000..10a9d7b
--- /dev/null
+++ b/apps/backend/src/modules/integrations/athos/athos-composto-base.util.test.ts
@@ -0,0 +1,126 @@
+import {
+  BaseSoma,
+  caixaParaNovaQuantidade,
+  detectarBase,
+  LinhaComposicao,
+  LinhaProdutoComposto,
+  planejarRecalculo,
+} from "./athos-composto-custo.util";
+
+const produto = (
+  idproduto: number,
+  caixa: number,
+  quantidade = 1,
+  extra: Partial<LinhaProdutoComposto> = {},
+): LinhaProdutoComposto => ({
+  idproduto,
+  valorcustocaixa: caixa.toFixed(3),
+  quantidadecaixa: quantidade.toFixed(3),
+  valorcustounitario: (caixa / quantidade).toFixed(3),
+  custorealcaixa: caixa.toFixed(3),
+  custorealunitario: (caixa / quantidade).toFixed(3),
+  ...extra,
+});
+const linha = (master: number, detail: number, quantidade: number): LinhaComposicao => ({
+  idprodutocomposto: master * 100000 + detail,
+  idprodutomaster: master,
+  idprodutodetail: detail,
+  quantidade: quantidade.toFixed(3),
+});
+const planejar = (
+  origem: number,
+  custoNovo: number,
+  produtos: LinhaProdutoComposto[],
+  composicao: LinhaComposicao[],
+  opcoes: { confirmados?: number[]; bases?: [number, BaseSoma][] } = {},
+) => {
+  const mapa = new Map(produtos.map((p) => [p.idproduto, p]));
+  return planejarRecalculo({
+    idprodutoOrigem: origem,
+    avaliarOrigem: false,
+    composicaoAntes: composicao,
+    composicaoDepois: composicao,
+    produtos: mapa,
+    custoOrigemAnterior: Number(mapa.get(origem)!.custorealunitario),
+    custoOrigemNovo: custoNovo,
+    confirmados: new Set(opcoes.confirmados ?? []),
+    bases: new Map(opcoes.bases ?? []),
+  });
+};
+
+describe("base da soma dos componentes (quantidadecaixa > 1)", () => {
+  // 29420: 4 panfletos por folha; a soma 1.480 e o custo da folha
+  const panfleto = [produto(63, 0.22), produto(28126, 0.6), produto(29420, 1.48, 4, { valorvenda1: "1.600" })];
+  const composicaoPanfleto = [linha(29420, 63, 4), linha(29420, 28126, 1)];
+  // 29213: pacote de 100 folhas; a soma 31.200 e o custo de um pacote
+  const pacote = [produto(29823, 0.312), produto(29213, 93.6, 3, { valorvenda1: "75.500" })];
+  const composicaoPacote = [linha(29213, 29823, 100)];
+
+  it("base caixa: a soma vira o custo da caixa, sem multiplicar", () => {
+    const { entradas, escritas } = planejar(63, 0.25, panfleto, composicaoPanfleto);
+    expect(entradas[0]).toMatchObject({ status: "atualizar", base: "caixa", custoNovo: 1.6 });
+    expect(escritas[0].colunas).toMatchObject({
+      valorcustocaixa: 1.6,
+      valorcustounitario: 0.4,
+      custorealunitario: 0.4,
+      margemvenda1: 300,
+    });
+    expect(Object.keys(escritas[0].colunas).some((c) => c.startsWith("valorvenda"))).toBe(false);
+  });
+
+  it("base unidade: a soma e multiplicada pela quantidade", () => {
+    const { entradas, escritas } = planejar(29823, 0.33, pacote, composicaoPacote);
+    expect(entradas[0]).toMatchObject({ status: "atualizar", base: "unidade", custoNovo: 99 });
+    expect(escritas[0].colunas).toMatchObject({ valorcustounitario: 33, custorealunitario: 33 });
+  });
+
+  it("base desconhecida: mostra os dois valores e nao grava, nem confirmado", () => {
+    // 29214: gravado 33.400 por pacote, soma 32.400
+    const produtos = [produto(29613, 0.324), produto(29214, 167, 5)];
+    const composicao = [linha(29214, 29613, 100)];
+    const semBase = planejar(29613, 0.34, produtos, composicao, { confirmados: [29214] });
+    expect(semBase.escritas).toEqual([]);
+    expect(semBase.entradas[0]).toMatchObject({
+      status: "divergente",
+      divergente: true,
+      base: null,
+      custoNovo: null,
+      custoNovoPorBase: { unidade: 170, caixa: 34 },
+    });
+
+    const comBase = planejar(29613, 0.34, produtos, composicao, {
+      confirmados: [29214],
+      bases: [[29214, "unidade"]],
+    });
+    expect(comBase.escritas[0].colunas).toMatchObject({ valorcustocaixa: 170, custorealunitario: 34 });
+  });
+
+  it("base informada sem confirmacao nao grava um divergente", () => {
+    const plano = planejar(29613, 0.34, [produto(29613, 0.324), produto(29214, 167, 5)], [linha(29214, 29613, 100)], {
+      bases: [[29214, "unidade"]],
+    });
+    expect(plano.entradas[0]).toMatchObject({ status: "divergente", custoNovo: 170 });
+    expect(plano.escritas).toEqual([]);
+  });
+
+  it("linha incoerente (caixa igual ao unitario com quantidade 5) nao deduz base", () => {
+    const linha29836 = produto(29836, 12.7, 5, { valorcustounitario: "12.700", custorealunitario: "12.700" });
+    expect(detectarBase(linha29836, 12.7)).toBeNull();
+  });
+
+  it("propaga o custo unitario da base caixa para o composto de cima", () => {
+    const produtos = [...panfleto, produto(900, 0.74)];
+    const { escritas } = planejar(63, 0.25, produtos, [...composicaoPanfleto, linha(900, 29420, 2)]);
+    expect(escritas.map((e) => [e.idproduto, e.colunas.valorcustocaixa])).toEqual([[29420, 1.6], [900, 0.8]]);
+  });
+
+  it("mudar so a quantidade: base caixa mantem a caixa, base unidade reescala", () => {
+    const de = (lista: LinhaProdutoComposto[]) => new Map(lista.map((p) => [p.idproduto, p]));
+    expect(
+      caixaParaNovaQuantidade({ idproduto: 29420, quantidadeNova: 8, composicao: composicaoPanfleto, produtos: de(panfleto) }),
+    ).toBeNull();
+    expect(
+      caixaParaNovaQuantidade({ idproduto: 29213, quantidadeNova: 6, composicao: composicaoPacote, produtos: de(pacote) }),
+    ).toBe(187.2);
+  });
+});
\ No newline at end of file
diff --git a/apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts b/apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts
index 1449fc8..0c54bb7 100644
--- a/apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts
+++ b/apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts
@@ -1,9 +1,12 @@
 /**
  * Planejamento do recalculo de custo dos produtos compostos do Athos (puro: sem NestJS, pg ou I/O).
  *
- *   somaNova        = soma de quantidade x custo real unitario de cada componente
- *                     (custo de UMA unidade do composto, nunca da caixa)
- *   valorcustocaixa = somaNova x quantidadecaixa
+ *   somaNova = soma de quantidade x custo real unitario de cada componente
+ *
+ * Com quantidadecaixa > 1 a soma tem dois sentidos no cadastro, e o banco nao diz qual:
+ *   base "unidade": valorcustocaixa = somaNova x quantidadecaixa   (pacote de papel, ex.: 29213)
+ *   base "caixa":   valorcustocaixa = somaNova                     (folha que rende N, ex.: 29420)
+ * A base e deduzida do custo gravado antes da mudanca; sem deducao, o operador informa.
  *
  * Os demais custos e as margens saem de derivarCustosEdicao. Preco de venda nunca muda.
  */
@@ -40,6 +43,9 @@ export type StatusRecalculo = "atualizar" | "sem_mudanca" | "divergente" | "inco
 
 export type MotivoIncompleto = "item_sem_custo" | "fora_do_limite";
 
+/** O que a soma dos componentes representa: uma unidade do composto ou a caixa inteira. */
+export type BaseSoma = "unidade" | "caixa";
+
 export type ItemComposicao = {
   idproduto: number | null;
   descricao: string | null;
@@ -64,7 +70,11 @@ export type EntradaPlano = {
   divergente: boolean;
   quantidadecaixa: number;
   custoAtual: number | null;
+  /** Null quando a base nao foi deduzida nem informada: ver custoNovoPorBase. */
   custoNovo: number | null;
+  base: BaseSoma | null;
+  /** Custo da caixa em cada base, para o operador escolher; null sem soma. */
+  custoNovoPorBase: Record<BaseSoma, number> | null;
   diferenca: number | null;
   custoUnitarioAtual: number | null;
   custoUnitarioNovo: number | null;
@@ -92,6 +102,8 @@ export type EntradaRecalculo = EscopoRecalculo & {
   custoOrigemAnterior?: number | null;
   custoOrigemNovo?: number | null;
   confirmados?: Set<number>;
+  /** Base informada pelo operador; prevalece sobre a deduzida. */
+  bases?: Map<number, BaseSoma>;
 };
 
 /** Folga do custo gravado em relacao a soma: uma unidade da 3a casa. */
@@ -217,12 +229,30 @@ function somarComponentes(
   };
 }
 
-/** Custo gravado da caixa que nao bate com a soma dos componentes. */
-function estaDivergente(produto: LinhaProdutoComposto, soma: number | null): boolean {
-  const gravado = numero(produto.valorcustocaixa);
-  if (soma === null || gravado === null) return true;
-  const unidade = gravado / quantidadeEfetiva(produto.quantidadecaixa);
-  return Math.abs(unidade - soma) > TOLERANCIA_DIVERGENCIA + EPSILON;
+/**
+ * Base que explica o custo gravado a partir da soma dos componentes.
+ * Null quando nenhuma explica (divergente), quando as duas explicam ou quando a propria
+ * linha e incoerente (valorcustounitario diferente de valorcustocaixa / quantidadecaixa).
+ */
+export function detectarBase(produto: LinhaProdutoComposto, soma: number | null): BaseSoma | null {
+  const caixa = numero(produto.valorcustocaixa);
+  if (soma === null || caixa === null) return null;
+  const quantidade = quantidadeEfetiva(produto.quantidadecaixa);
+  const iguais = (x: number, y: number): boolean =>
+    Math.abs(x - y) <= TOLERANCIA_DIVERGENCIA + EPSILON;
+
+  const porUnidade = iguais(caixa / quantidade, soma);
+  if (quantidade === 1) return porUnidade ? "unidade" : null;
+
+  const unitario = numero(produto.valorcustounitario);
+  if (unitario !== null && !iguais(caixa / quantidade, unitario)) return null;
+  const porCaixa = iguais(caixa, soma);
+  if (porUnidade === porCaixa) return null;
+  return porCaixa ? "caixa" : "unidade";
+}
+
+function custoDaCaixa(soma: number, quantidade: number, base: BaseSoma): number {
+  return arredondar(base === "caixa" ? soma : soma * quantidade, CASAS_CUSTO);
 }
 
 /** Colunas a gravar para o novo custo da caixa; null quando nao cabem em numeric(9,3). */
@@ -244,6 +274,7 @@ function colunasDoCusto(
 /**
  * Novo custo da caixa quando so a quantidade por caixa muda em um composto consistente.
  * Null para produto sem composicao, divergente, incompleto ou em ciclo: o custo fica como esta.
+ * Tambem null na base "caixa": a soma ja e o custo da caixa e so o unitario muda.
  */
 export function caixaParaNovaQuantidade(entrada: {
   idproduto: number;
@@ -258,7 +289,7 @@ export function caixaParaNovaQuantidade(entrada: {
   if (!linhas || !produto || alcancaASiMesmo(mapa, idproduto)) return null;
 
   const { soma } = somarComponentes(linhas, produtos, (id) => custoUnitarioItem(produtos.get(id)));
-  if (soma === null || estaDivergente(produto, soma)) return null;
+  if (soma === null || detectarBase(produto, soma) !== "unidade") return null;
 
   return paraColuna(soma * quantidadeEfetiva(quantidadeNova), CASAS_CUSTO);
 }
@@ -318,10 +349,14 @@ export function planejarRecalculo(entrada: EntradaRecalculo): PlanoRecalculo {
 
     const quantidade = quantidadeEfetiva(produto.quantidadecaixa);
     const custoAtual = numero(produto.valorcustocaixa);
+    const baseDeduzida = ciclo ? null : detectarBase(produto, anterior);
+    const base = ciclo
+      ? null
+      : (entrada.bases?.get(id) ?? baseDeduzida ?? (quantidade === 1 ? "unidade" : null));
     const custoNovo =
-      ciclo || novo.soma === null ? null : arredondar(novo.soma * quantidade, CASAS_CUSTO);
+      base === null || novo.soma === null ? null : custoDaCaixa(novo.soma, quantidade, base);
     const colunas = custoNovo === null ? null : colunasDoCusto(produto, custoNovo);
-    const divergente = ciclo ? false : estaDivergente(produto, anterior);
+    const divergente = !ciclo && baseDeduzida === null;
 
     let status: StatusRecalculo;
     let motivo: MotivoIncompleto | undefined;
@@ -330,10 +365,10 @@ export function planejarRecalculo(entrada: EntradaRecalculo): PlanoRecalculo {
     } else if (novo.soma === null) {
       status = "incompleto";
       motivo = "item_sem_custo";
-    } else if (colunas === null) {
+    } else if (base !== null && colunas === null) {
       status = "incompleto";
       motivo = "fora_do_limite";
-    } else if (confirmados.has(id)) {
+    } else if (base !== null && confirmados.has(id)) {
       status = "atualizar";
     } else if (anterior !== null && Math.abs(novo.soma - anterior) <= EPSILON) {
       status = "sem_mudanca";
@@ -355,6 +390,14 @@ export function planejarRecalculo(entrada: EntradaRecalculo): PlanoRecalculo {
       quantidadecaixa: quantidade,
       custoAtual,
       custoNovo: custoExibido,
+      base,
+      custoNovoPorBase:
+        ciclo || novo.soma === null
+          ? null
+          : {
+              unidade: custoDaCaixa(novo.soma, quantidade, "unidade"),
+              caixa: custoDaCaixa(novo.soma, quantidade, "caixa"),
+            },
       diferenca:
         custoExibido === null || custoAtual === null
           ? null
```

## 4. Ajustes no restante da tarefa (ainda sem código neste patch)

1. **Prévia:** devolver `base` e `custoNovoPorBase`. Aceitar a base escolhida em `confirmar`: `[{ idproduto, base? }]`.
2. **Confirmação:** `confirmacoes: [{ idproduto, custoNovo, base? }]`, com `base` igual a `"unidade"` ou `"caixa"`, repassada em `bases`.
   - Entrada com `base: null` e nenhuma base enviada: **422**, sem gravar.
   - `custoNovo` diferente do calculado para a base escolhida: **409**, como já previsto.
3. **Regras 8, 9 e 12 do plano:** trocar "soma × q" pela base. Na base `caixa`, mudar só `quantidadecaixa` mantém o custo da caixa e muda o unitário.
4. **Teste no clone:** `kitB` (10 por caixa) recebe o primeiro item sem base dedutível; confirmar com `base: "unidade"` para chegar a 60.
5. **Texto do domínio no plano e comentários:** remover "nunca da caixa".
6. **Decidir:** produto com `quantidadecaixa` 1 que passa a N é tratado como `unidade` (reescala a caixa). Para uma folha que passa a render N peças, isso estaria errado.

## 5. Não mudar

- Preço de venda nunca é alterado pelo recálculo; só a margem.
- Composto divergente só é gravado com confirmação.
- Mudança e recálculo ficam na mesma transação.
- Nenhum teste de escrita no banco de produção.

## 6. O que este patch não resolve: a tela do Athos

Alteração feita pela tela do Athos não passa pelo SistemaOrcamento. O comando do Athos grava `valorcustounitario = valor / quantidadecaixa`,
ou seja, parece tratar **todo** composto como base `caixa`. Se for assim, gravar o custo novo de uma folha avulsa deixaria o pacote com custo e preço
divididos por N. No 29213, o custo cairia de 31,20 para cerca de 10,40. **É dedução pelo comando capturado; não foi testado com N > 1.**

## 7. Verificação feita

- Verificação de tipos (`tsc`): sem erros.
- Testes `athos-composto` e `athos-produto` no commit `e0b09fde`: 6 arquivos, 180 testes, todos passaram (7 são deste patch).
- Simulação só de leitura (números trocados): subir o item 63 de 0,220 para 0,242 leva o 29420 de 1,480 para 1,568 por caixa;
  subir o 29823 de 0,312 para 0,343 leva o 29213 de 93,600 para 102,900.
- Não feito: testes do restante do backend, teste no clone, endpoints da seção 4 e publicação.
