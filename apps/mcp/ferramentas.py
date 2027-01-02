"""As 18 ferramentas do dia a dia, nas duas lojas. Toda gravacao passa por escrita.py."""
import functools
from collections.abc import Callable
from typing import Annotated

import anyio
from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations
from pydantic import Field

from autenticacao import usuario_atual
from escrita import Escritas
from lojas import Api, LojaParam

Confirmacao = Annotated[str, Field(description="Deixe vazio para receber a prévia, que só lê. Para gravar, envie o código da "
                                               "prévia depois que a pessoa concordar, com os mesmos argumentos.")]
AUTOR = "Assistente (MCP)"
CAMPOS_PRODUTO = ("idproduto", "descricaoproduto", "statusproduto", "valorvenda1", "valorcustounitario",
                  "margemvenda1", "estoqueloja", "codigobarra1", "codigobarra2")
PAGINA = 200
MAX_PAGINAS = 100


def registrar(mcp: FastMCP, funcao: Callable, *, grava: bool = False) -> None:
    """Registra a funcao: so roda com usuario autenticado e fora do laco de eventos (as chamadas bloqueiam)."""

    @functools.wraps(funcao)
    async def executar(**args):
        usuario_atual()
        return await anyio.to_thread.run_sync(functools.partial(funcao, **args))

    mcp.add_tool(executar, annotations=ToolAnnotations(
        readOnlyHint=not grava, destructiveHint=grava, idempotentHint=not grava, openWorldHint=False))


def dados(x):
    return x.get("data", x) if isinstance(x, dict) else x


def itens(x) -> list:
    return x if isinstance(x, list) else x.get("items") or x.get("data") or []


def registrar_todas(mcp: FastMCP, api: Api, escritas: Escritas) -> None:
    produtos(mcp, api, escritas)
    contas(mcp, api, escritas)
    orcamentos(mcp, api, escritas)


def produtos(mcp: FastMCP, api: Api, escritas: Escritas) -> None:
    def produto(loja, codigo):
        return dados(api.json(loja, "GET", f"athos/produtos/{codigo}"))

    def nome(loja, codigo):
        return f"produto {codigo}: {produto(loja, codigo).get('descricaoproduto')}"

    def buscar_produtos(loja: LojaParam, descricao: str, pagina: int = 1) -> dict:
        """Busca produtos pelo nome (30 por página): preço, custo, estoque e códigos de barras."""
        d = api.json(loja, "GET", "athos/produtos", params={"descricao": descricao, "take": 30, "page": pagina})
        return api.marcar(loja, {"total": d.get("total"),
                                 "itens": [{k: p.get(k) for k in CAMPOS_PRODUTO} for p in d.get("items", [])]})

    def ver_produto(loja: LojaParam, codigo: int) -> dict:
        """Todos os campos de um produto, com a composição (o que ele baixa do estoque)."""
        return api.marcar(loja, {**produto(loja, codigo),
                                 "composicao": api.json(loja, "GET", f"athos/produtos/{codigo}/composicao")})

    def listar_cadastros_auxiliares(loja: LojaParam, tipo: str) -> dict:
        """Lista departamentos, grupos ou marcas (ids e nomes). tipo: departamentos, grupos ou marcas."""
        if tipo not in ("departamentos", "grupos", "marcas"):
            raise ValueError("tipo: departamentos, grupos ou marcas")
        return api.marcar(loja, api.json(loja, "GET", f"athos/produtos/lookup/{tipo}"))

    def criar_produto(loja: LojaParam, campos: dict, confirmacao: Confirmacao = "") -> dict:
        """Cadastra um produto (campos do Athos; obrigatório descricaoproduto; valores como número).
        A prévia mostra produtos de nome parecido: confira para não duplicar.
        Recomendado, sem ser obrigatório: conferir a classificação de IBS/CBS antes de gravar cclasstribibscbs.
        Só o resultado conferido vale como conferido; sem resposta, diga que não foi conferido."""
        if not campos.get("descricaoproduto"):
            raise ValueError("falta descricaoproduto")

        def ler():
            achados = api.json(loja, "GET", "athos/produtos", params={"descricao": campos["descricaoproduto"], "take": 5, "page": 1})
            return (f"produto novo: {campos['descricaoproduto']}",
                    {"parecidos": [{k: p.get(k) for k in CAMPOS_PRODUTO[:4]} for p in itens(achados)]})
        return escritas.executar(
            loja, "criar_produto", {"campos": campos}, ler=ler, confirmacao=confirmacao, depois=lambda _: campos,
            gravar=lambda: dados(api.json(loja, "POST", "athos/produtos", corpo=campos)),
            resultado=lambda _, novo: novo)

    def alterar_produto(loja: LojaParam, codigo: int, campos: dict, confirmacao: Confirmacao = "") -> dict:
        """Altera só os campos informados de um produto (preço, custo, estoque, nome, código de barras...).
        Mudar preço ou custo pode recalcular margens, custos e produtos compostos que usam este; isso depende da versão
        do sistema em cada loja, então confira o resultado com ver_produto. O preço de venda nunca muda sozinho.
        Recomendado, sem ser obrigatório: conferir a classificação de IBS/CBS antes de gravar cclasstribibscbs.
        Só o resultado conferido vale como conferido; sem resposta, diga que não foi conferido."""
        if not campos:
            raise ValueError("informe ao menos um campo")

        def ler():
            atual = produto(loja, codigo)
            return f"produto {codigo}: {atual.get('descricaoproduto')}", {k: atual.get(k) for k in campos}
        return escritas.executar(
            loja, "alterar_produto", {"codigo": codigo, "campos": campos}, ler=ler, confirmacao=confirmacao,
            depois=lambda _: campos,
            gravar=lambda: api.json(loja, "PATCH", f"athos/produtos/{codigo}", corpo=campos),
            resultado=lambda antes, _: {"codigo": codigo, "antes": antes, "depois": ler()[1]})

    def ativar_ou_inativar_produto(loja: LojaParam, codigo: int, ativo: bool, confirmacao: Confirmacao = "") -> dict:
        """Ativa (true) ou inativa (false) um produto."""
        def ler():
            atual = produto(loja, codigo)
            return f"produto {codigo}: {atual.get('descricaoproduto')}", {"ativo": atual.get("statusproduto")}
        return escritas.executar(
            loja, "ativar_ou_inativar_produto", {"codigo": codigo, "ativo": ativo}, ler=ler, confirmacao=confirmacao,
            depois=lambda _: {"ativo": ativo},
            gravar=lambda: api.json(loja, "PATCH", f"athos/produtos/{codigo}/status", corpo={"ativo": ativo}),
            resultado=lambda *_: {"codigo": codigo, **ler()[1]})

    def alterar_composicao(loja: LojaParam, codigo: int, componente: int, acao: str, quantidade: float = 1,
                           confirmacao: Confirmacao = "") -> dict:
        """Composição de um produto. acao: adicionar, mudar_quantidade ou remover.
        O custo do produto pode ser recalculado, conforme a versão do sistema na loja: confira com ver_produto."""
        if acao not in ("adicionar", "mudar_quantidade", "remover"):
            raise ValueError("acao: adicionar, mudar_quantidade ou remover")
        if acao != "remover" and not quantidade > 0:
            raise ValueError("quantidade precisa ser maior que zero")
        base = f"athos/produtos/{codigo}/composicao"
        q = str(int(quantidade)) if quantidade == int(quantidade) else str(quantidade)

        def gravar():
            if acao == "adicionar":
                return api.json(loja, "POST", base, corpo={"idprodutodetail": componente, "quantidade": q})
            if acao == "mudar_quantidade":
                return api.json(loja, "PATCH", f"{base}/{componente}", corpo={"quantidade": q})
            return api.json(loja, "DELETE", f"{base}/{componente}")
        return escritas.executar(
            loja, "alterar_composicao", {"codigo": codigo, "componente": componente, "acao": acao, "quantidade": quantidade},
            ler=lambda: (f"{nome(loja, codigo)}; componente {nome(loja, componente)}", api.json(loja, "GET", base)),
            confirmacao=confirmacao,
            depois=lambda _: {"acao": acao, "componente": componente, **({} if acao == "remover" else {"quantidade": quantidade})},
            gravar=gravar, resultado=lambda *_: {"resultado": api.json(loja, "GET", base)})

    for f in (buscar_produtos, ver_produto, listar_cadastros_auxiliares):
        registrar(mcp, f)
    for f in (criar_produto, alterar_produto, ativar_ou_inativar_produto, alterar_composicao):
        registrar(mcp, f, grava=True)


def contas(mcp: FastMCP, api: Api, escritas: Escritas) -> None:
    def buscar(loja, status, inicio, fim):
        return api.json(loja, "GET", "athos/contas-pagar", chaves=("athos",),
                        params={"statusconta": status, "dataInicio": inicio, "dataFinal": fim})

    def conta(loja, idconta):
        """Procura a conta nas listas (a API nao tem consulta por id)."""
        for s in ("AVC", "VEN", "PAG", "ABE", "CAN"):
            for c in itens(buscar(loja, s, "2020-01-01", "2035-12-31")):
                if c.get("idcontapagar") == idconta:
                    return c
        raise ValueError("conta não encontrada nesta loja")

    def contas_a_pagar(loja: LojaParam, data_inicio: str, data_final: str, status: str = "AVC") -> dict:
        """Contas a pagar entre datas (AAAA-MM-DD). status: AVC a vencer, VEN vencidas, PAG pagas, CAN canceladas.
        Vencidas ficam em VEN. O filtro de data do Athos falha às vezes: confira datavencimento."""
        return api.marcar(loja, buscar(loja, status, data_inicio, data_final))

    def criar_conta_a_pagar(loja: LojaParam, campos: dict, confirmacao: Confirmacao = "") -> dict:
        """Lança uma conta a pagar. Obrigatórios: descricaoconta, datavencimento (AAAA-MM-DD), valorconta.
        A prévia mostra contas de mesmo vencimento e valor: confira para não duplicar.
        Não use setas, emojis nem símbolos especiais em observacao: dão erro no Athos."""
        falta = [k for k in ("descricaoconta", "datavencimento", "valorconta") if not campos.get(k)]
        if falta:
            raise ValueError(f"faltam: {', '.join(falta)}")
        data, valor = str(campos["datavencimento"])[:10], float(campos["valorconta"])

        def ler():
            iguais = [c for s in ("AVC", "VEN", "PAG") for c in itens(buscar(loja, s, data, data))
                      if str(c.get("datavencimento"))[:10] == data and float(c.get("valorconta") or 0) == valor]
            return (f"conta nova: {campos['descricaoconta']}",
                    {"parecidas": [{k: c.get(k) for k in ("idcontapagar", "descricaoconta", "datavencimento", "valorconta", "statusconta")}
                                   for c in iguais]})
        return escritas.executar(
            loja, "criar_conta_a_pagar", {"campos": campos}, ler=ler, confirmacao=confirmacao, depois=lambda _: campos,
            gravar=lambda: api.json(loja, "POST", "athos/contas-pagar", corpo=campos, chaves=("athos",)),
            resultado=lambda _, nova: nova)

    def alterar_conta_a_pagar(loja: LojaParam, idconta: int, campos: dict, confirmacao: Confirmacao = "") -> dict:
        """Altera uma conta a pagar. Dar baixa: statusconta PAG, datapagamento, valorpago e idfuncionario (obrigatório).
        Na baixa, não envie datavencimento. Isso só registra no Athos, não faz pagamento no banco.
        Não use setas, emojis nem símbolos especiais em observacao: dão erro no Athos."""
        if not campos:
            raise ValueError("informe ao menos um campo")
        if str(campos.get("statusconta", "")).strip().upper() == "PAG":
            if not campos.get("idfuncionario"):
                raise ValueError("para dar baixa (PAG), informe idfuncionario")
            if "datavencimento" in campos:
                raise ValueError("não altere datavencimento na mesma chamada da baixa (PAG)")

        def ler():
            atual = conta(loja, idconta)
            return f"conta {idconta}: {atual.get('descricaoconta')}", atual
        return escritas.executar(
            loja, "alterar_conta_a_pagar", {"idconta": idconta, "campos": campos}, ler=ler, confirmacao=confirmacao,
            depois=lambda _: campos,
            gravar=lambda: api.json(loja, "PATCH", f"athos/contas-pagar/{idconta}", corpo=campos, chaves=("athos",)),
            resultado=lambda _, nova: nova)

    def listar_bancos(loja: LojaParam) -> dict:
        """Bancos e livros de registro do Athos (idlivroregistro usado na baixa de contas)."""
        return api.marcar(loja, api.json(loja, "GET", "athos/livros-registro", chaves=("athos",)))

    def buscar_clientes(loja: LojaParam, nome: str = "", documento: str = "") -> dict:
        """Procura clientes no Athos por nome ou CPF/CNPJ."""
        p = {k: v for k, v in (("nome", nome), ("documento", documento)) if v}
        if not p:
            raise ValueError("informe nome ou documento")
        return api.marcar(loja, api.json(loja, "GET", "athos/clientes", params=p, chaves=("athos",)))

    for f in (contas_a_pagar, listar_bancos, buscar_clientes):
        registrar(mcp, f)
    for f in (criar_conta_a_pagar, alterar_conta_a_pagar):
        registrar(mcp, f, grava=True)


def orcamentos(mcp: FastMCP, api: Api, escritas: Escritas) -> None:
    def paginas(loja, status=""):
        """Orcamentos pela lista. Nunca por GET quotes/:id, que muda status e pode avisar o cliente."""
        pulo, total = 0, 1
        while pulo < min(total, PAGINA * MAX_PAGINAS):
            d = api.json(loja, "GET", "quotes", params={"take": PAGINA, "skip": pulo, **({"status": status} if status else {})})
            total = d["total"]
            pulo += PAGINA
            yield from d["data"]

    def do_sistema(loja, numero):
        for q in paginas(loja):
            if str((q.get("body") or {}).get("idorcamento")) == str(numero):
                return q
        raise ValueError("orçamento não encontrado no Sistema de Orçamento desta loja")

    def ver_orcamento(loja: LojaParam, numero: int) -> dict:
        """Itens, valores e situação de um orçamento do Athos (balcão) pelo número."""
        return api.marcar(loja, api.json(loja, "GET", f"athos/orcamentos/{numero}"))

    def listar_orcamentos(loja: LojaParam, status: str = "", so_com_carimbo: bool = False, entregues_sem_venda: bool = False,
                          limite: int = 50) -> dict:
        """Orçamentos do Sistema de Orçamento. status: PENDENTE, APROVADO, ENVIADO, PAGAMENTO_PARCIAL,
        EM_PRODUCAO, PRONTO_PARA_ENTREGA, ENTREGUE, CANCELADO ou vazio (todos)."""
        saida = []
        for q in paginas(loja, "ENTREGUE" if entregues_sem_venda else status):
            b = q.get("body") or {}
            carimbos = b.get("carimbos") or {}
            if so_com_carimbo and not carimbos.get("quantidade_total"):
                continue
            if entregues_sem_venda and q.get("saleExternalId"):
                continue
            saida.append({"numero": b.get("idorcamento"), "cliente": (b.get("cliente") or {}).get("nome"),
                          "status": q.get("statusLabel"), "data": str(b.get("dataorcamento"))[:10],
                          "valor": (b.get("totais") or {}).get("valor"),
                          **({"carimbos": carimbos.get("itens")} if so_com_carimbo else {})})
        saida.sort(key=lambda x: x["data"], reverse=True)
        return api.marcar(loja, {"quantidade": len(saida), "soma": round(sum(x["valor"] or 0 for x in saida), 2),
                                 "mais_recentes": saida[:limite]})

    def mudar_status_orcamento(loja: LojaParam, numero: int, novo_status: str, confirmacao: Confirmacao = "") -> dict:
        """Muda o status no Sistema de Orçamento, SEM mandar mensagem ao cliente. novo_status: PENDENTE, APROVADO,
        ENVIADO, PAGAMENTO_PARCIAL, EM_PRODUCAO, PRONTO_PARA_ENTREGA, ENTREGUE ou CANCELADO."""
        achado = {}

        def ler():
            q = do_sistema(loja, numero)
            achado["id"] = q.get("id") or q["body"].get("id")
            cliente = ((q.get("body") or {}).get("cliente") or {}).get("nome")
            return f"orçamento {numero}: {cliente}", {"status": q.get("statusKey")}
        return escritas.executar(
            loja, "mudar_status_orcamento", {"numero": numero, "novo_status": novo_status}, ler=ler, confirmacao=confirmacao,
            depois=lambda _: {"status": novo_status},
            gravar=lambda: api.json(loja, "PATCH", f"quotes/{achado['id']}/status", corpo={
                "newStatus": novo_status, "changedBy": AUTOR, "notificarCliente": False}),
            resultado=lambda *_: {"numero": numero, "status": do_sistema(loja, numero).get("statusLabel")})

    def criar_orcamento(loja: LojaParam, cliente: dict, itens: list[dict], observacoes: str = "", condicao_pagamento: str = "",
                        validade: str = "", confirmacao: Confirmacao = "") -> dict:
        """Cria um orçamento novo (status PENDENTE; não envia nada ao cliente). cliente: {nome, ...}.
        Cada item: {produto: {idproduto, descricaoproduto}, quantidadeitem, valoritem, valordesconto?}.
        Nunca informe idorcamento: com um número existente, o sistema apagaria os itens do orçamento antigo."""
        if not itens:
            raise ValueError("informe ao menos um item")
        if any("idorcamento" in d for d in (cliente, *itens)):
            raise ValueError("não informe idorcamento: esta ferramenta só cria orçamento novo")
        corpo = {"cliente": cliente, "itens": itens, "status": "PENDENTE", "vendedorNome": AUTOR,
                 **{k: v for k, v in (("observacoes", observacoes), ("condicaoPagamento", condicao_pagamento),
                                      ("validade", validade)) if v}}
        return escritas.executar(
            loja, "criar_orcamento", corpo, ler=lambda: (f"orçamento novo para {cliente.get('nome')}", None),
            confirmacao=confirmacao, depois=lambda _: corpo,
            gravar=lambda: api.json(loja, "POST", "quotes", corpo=corpo), resultado=lambda _, novo: novo)

    def correcoes(loja, **filtro):
        return api.json(loja, "GET", "athos/orcamento-correcoes", params=filtro, chaves=("admin",))

    def listar_correcoes_orcamento(loja: LojaParam) -> dict:
        """Correções manuais de itens de orçamento."""
        return api.marcar(loja, correcoes(loja))

    def registrar_correcao_orcamento(loja: LojaParam, id_orcamento: str, id_item: str, valor_item: float, valor_desconto: float,
                                     valor_final: float, motivo: str = "", confirmacao: Confirmacao = "") -> dict:
        """Registra correção manual de valor de um item. Não altera o Athos: vale só dentro do Sistema de Orçamento."""
        corpo = {"idOrcamento": id_orcamento, "idItemOrcamento": id_item, "valorItem": valor_item,
                 "valorDesconto": valor_desconto, "valorFinalItem": valor_final, "motivo": motivo, "criadoPor": AUTOR}
        return escritas.executar(
            loja, "registrar_correcao_orcamento", corpo, confirmacao=confirmacao,
            ler=lambda: (f"orçamento {id_orcamento}, item {id_item}", {"correcoes_do_orcamento": correcoes(loja, idOrcamento=id_orcamento)}),
            depois=lambda _: corpo,
            gravar=lambda: api.json(loja, "POST", "athos/orcamento-correcoes", corpo=corpo, chaves=("admin",)),
            resultado=lambda _, nova: nova)

    for f in (ver_orcamento, listar_orcamentos, listar_correcoes_orcamento):
        registrar(mcp, f)
    for f in (mudar_status_orcamento, criar_orcamento, registrar_correcao_orcamento):
        registrar(mcp, f, grava=True)
