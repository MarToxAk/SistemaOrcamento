"""Catalogo de todas as rotas do sistema e a consulta generica, que so executa a classe leitura."""
import datetime
import json
import math
import os
import re
from typing import Annotated
from urllib.parse import quote

from mcp.server.fastmcp import FastMCP
from pydantic import Field

from ferramentas import registrar
from lojas import Api, ErroApi, LojaParam, limpar

ARQUIVO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "catalogo", "operacoes.json")
CLASSES = {"leitura": "consulta, executada por consultar", "escrita": "altera dados",
           "sensivel": "dinheiro, documento fiscal, mensagem a terceiros, exclusão ou lote", "bloqueada": "nunca é chamada por aqui"}
LIMITE_RESPOSTA = 60_000
Operacao = Annotated[str, Field(description="Operação exatamente como aparece em listar_operacoes, por exemplo: GET athos/produtos/:idproduto")]


class ConsultaRecusada(Exception):
    """Nada foi enviado a loja."""


def _inteiro(v):
    if isinstance(v, str) and re.fullmatch(r"[0-9]{1,15}", v):
        v = int(v)
    return v if isinstance(v, int) and not isinstance(v, bool) else None


def _texto(v, formato=r"[^\x00-\x1f\x7f]+"):
    return v if isinstance(v, str) and v.strip() and re.fullmatch(formato, v) else None


def _data(v):
    try:
        return datetime.date.fromisoformat(v).isoformat() if _texto(v, r"[0-9]{4}-[0-9]{2}-[0-9]{2}") else None
    except ValueError:
        return None


def _lista_inteiros(v):
    return v if isinstance(v, list) and v and all(isinstance(x, int) and not isinstance(x, bool) and x > 0 for x in v) else None


# Cada tipo devolve o valor aceito ou None
TIPOS = {
    "inteiro": _inteiro,
    "numero": lambda v: v if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else None,
    "texto": _texto,
    "data": _data,
    "uuid": lambda v: _texto(v, r"[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"),
    "digitos": lambda v: _texto(str(v) if _inteiro(v) is not None else v, r"[0-9]{1,15}"),
    "identificador": lambda v: _texto(v, r"[A-Za-z0-9_-]{1,64}"),
    "lista_inteiros": _lista_inteiros,
    "lista": lambda v: v if isinstance(v, list) and v and all(isinstance(x, dict) for x in v) else None,
    "objeto": lambda v: v if isinstance(v, dict) and v else None,
}


def validar(p: dict, valor):
    v = TIPOS[p["tipo"]](valor)
    certo = (v is not None
             and not (p.get("valores") and v not in p["valores"])
             and not (p.get("formato") and not re.fullmatch(p["formato"], v, re.ASCII))
             and not ("minimo" in p and v < p["minimo"])
             and not ("maximo" in p and v > p["maximo"])
             and not (isinstance(v, str) and len(v) > p.get("tamanho", 200))
             and not (isinstance(v, list) and len(v) > p.get("maximo_itens", 200)))
    if not certo:
        raise ConsultaRecusada(f"valor inválido em {p['nome']} ({p['tipo']}): {p.get('descricao', '')}. Nada foi consultado.")
    return v


class Catalogo:
    def __init__(self, arquivo: str = ARQUIVO):
        with open(arquivo, encoding="utf-8") as f:
            d = json.load(f)
        self.areas = {a["codigo"]: a for a in d["areas"]}
        self.operacoes = {o["operacao"]: o for o in d["operacoes"]}

    def achar(self, operacao: str) -> dict:
        if operacao not in self.operacoes:
            raise ConsultaRecusada("operação desconhecida: copie o nome exato de listar_operacoes. Nada foi consultado.")
        return self.operacoes[operacao]

    def montar(self, o: dict, valores: dict) -> tuple[str, dict, dict]:
        """Rota, consulta e corpo, so com parametros declarados e valores conferidos."""
        declarados = {p["nome"]: p for p in o["parametros"]}
        if sobra := [str(n)[:40] for n in valores if n not in declarados]:
            raise ConsultaRecusada(f"parâmetro desconhecido: {', '.join(sobra)}. Aceitos: {', '.join(declarados) or 'nenhum'}. Nada foi consultado.")
        partes = {"caminho": {}, "consulta": {}, "corpo": {}}
        for nome, p in declarados.items():
            if nome in valores:
                partes[p["em"]][nome] = validar(p, valores[nome])
            elif p["obrigatorio"]:
                raise ConsultaRecusada(f"falta {nome}: {p.get('descricao', '')}. Nada foi consultado.")
        metodo, modelo = o["operacao"].split(" ", 1)
        for nome, v in partes["caminho"].items():
            # Alem do tipo: nenhum valor de caminho leva barra, ponto, %, ? ou #
            if not re.fullmatch(r"[A-Za-z0-9_-]+", str(v)):
                raise ConsultaRecusada(f"valor inválido em {nome}. Nada foi consultado.")
        rota = re.sub(r":(\w+)", lambda m: quote(str(partes["caminho"][m[1]]), safe=""), modelo)
        if partes["caminho"]:
            casam = [k for k in self.operacoes if k.split(" ", 1)[0] == metodo and self._casa(k.split(" ", 1)[1], rota)]
            if casam != [o["operacao"]]:
                raise ConsultaRecusada("os valores levariam a outra operação. Nada foi consultado.")
        return rota, partes["consulta"], partes["corpo"]

    @staticmethod
    def _casa(modelo: str, rota: str) -> bool:
        a, b = modelo.split("/"), rota.split("/")
        return len(a) == len(b) and all(x == y or x.startswith(":") for x, y in zip(a, b))


def _json(r):
    try:
        return r.json()
    except ValueError:
        return None


def _rota_inexistente(r) -> bool:
    corpo = _json(r) if r.status_code == 404 else None
    return isinstance(corpo, dict) and str(corpo.get("message", "")).startswith(f"Cannot {r.request.method} ")


def _arquivo(r) -> dict:
    nome = re.search(r'filename="?([^";]+)', r.headers.get("content-disposition", ""))
    return {"nome": re.split(r"[\\/]", nome[1])[-1][:120] if nome else None,
            "tipo": r.headers.get("content-type", "").split(";")[0], "tamanho_bytes": len(r.content)}


def registrar_catalogo(mcp: FastMCP, api: Api, cat: Catalogo) -> None:
    def conferir_ibscbs(loja: str, metodo: str, rota: str, corpo: dict) -> dict:
        """So um 200 com resultado conferido vale; qualquer outra coisa e nao conferido."""
        def nao(motivo, **extra):
            return {"conferido": False, **extra, "aviso": f"Não conferido: {motivo}. A conferência é opcional: a pessoa pode gravar "
                                                          "sem ela, sabendo que não foi conferido."}
        if not api.lojas[loja].chave_calculadora:
            return nao("a chave da calculadora não está configurada para esta loja")
        try:
            r = api.pedir(loja, metodo, rota, corpo=corpo, chaves=("calculadora",), repetir_429=False)
        except ErroApi:
            return nao("o sistema da loja não respondeu")
        resposta = _json(r)
        if r.status_code == 200 and isinstance(resposta, dict) and resposta.get("resultado") == "conferido":
            return {"conferido": True, "resposta": resposta,
                    "aviso": "Vale só para os campos em camposConferidos. Não comprova o NCM nem que a classificação serve para o produto."}
        if r.status_code == 422 and isinstance(resposta, dict):
            return nao("a calculadora respondeu sem confirmar; veja resposta", resposta=resposta)
        if _rota_inexistente(r):
            return nao("esta loja ainda não tem a conferência")
        motivos = {400: f"dados incompletos ou fora do formato ({limpar(r.text)})", 401: "chave da calculadora recusada",
                   429: "muitos pedidos seguidos; tente de novo em um minuto", 503: "calculadora indisponível"}
        return nao(motivos.get(r.status_code, "resposta inesperada do sistema da loja"))

    def listar_areas(loja: LojaParam) -> dict:
        """Lista as áreas do sistema e o que há em cada uma. Comece por aqui quando nenhuma outra ferramenta servir."""
        contar = [o["area"] for o in cat.operacoes.values()]
        return api.marcar(loja, {"areas": [{"area": c, "titulo": a["titulo"], "operacoes": contar.count(c)} for c, a in cat.areas.items()],
                                 "classes": CLASSES})

    def listar_operacoes(loja: LojaParam, area: str) -> dict:
        """Lista as operações de uma área (código de listar_areas, por exemplo 06), com a classe de risco de cada uma.
        Uma loja pode estar em versão diferente e não ter todas."""
        if area not in cat.areas:
            raise ConsultaRecusada(f"área desconhecida. Use um destes códigos: {', '.join(cat.areas)}")
        return api.marcar(loja, {"area": area, "titulo": cat.areas[area]["titulo"], "instrucoes_da_area": cat.areas[area]["instrucoes"],
                                 "operacoes": [{k: o[k] for k in ("operacao", "classe", "resumo")}
                                               for o in cat.operacoes.values() if o["area"] == area]})

    def ver_instrucoes(loja: LojaParam, operacao: Operacao) -> dict:
        """Mostra as instruções de uma operação: para que serve, efeitos, cuidados e parâmetros. Leia antes de consultar."""
        o = cat.achar(operacao)
        leitura = o["classe"] == "leitura"
        return api.marcar(loja, {
            **{k: o[k] for k in ("operacao", "classe", "resumo", "efeitos", "motivo", "instrucoes", "parametros", "arquivo") if k in o},
            "executavel_por_consultar": leitura, "instrucoes_da_area": cat.areas[o["area"]]["instrucoes"]})

    def consultar(loja: LojaParam, operacao: Operacao, parametros: dict | None = None) -> dict:
        """Executa uma operação de leitura do catálogo. Só a classe leitura roda; as outras são recusadas.
        Veja os parâmetros em ver_instrucoes. Operações de arquivo devolvem só nome, tipo e tamanho."""
        o = cat.achar(operacao)
        if o["classe"] != "leitura":
            raise ConsultaRecusada(f"{operacao} é da classe {o['classe']} ({CLASSES[o['classe']]}) e não é executada por consultar. Nada foi enviado.")
        rota, consulta, corpo = cat.montar(o, parametros or {})
        metodo = operacao.split(" ", 1)[0]
        if o["chave_calculadora"]:
            return api.marcar(loja, conferir_ibscbs(loja, metodo, rota, corpo))
        chaves = [c for c, marca in (("admin", "admin"), ("athos", "token_athos")) if o[marca]]
        r = api.pedir(loja, metodo, rota, params=consulta, corpo=corpo if metodo != "GET" else None, chaves=chaves)
        if _rota_inexistente(r):
            return api.marcar(loja, {"disponivel": False, "aviso": f"Esta operação não está disponível nesta loja ({api.lojas[loja].nome}): "
                                                                   "o sistema dela está em uma versão sem esse recurso."})
        if r.status_code not in (200, 201):
            raise api.erro(loja, r)
        if o["arquivo"] or (r.content and "json" not in r.headers.get("content-type", "")):
            return api.marcar(loja, {"arquivo": _arquivo(r)})
        dados = _json(r)
        texto = json.dumps(dados, ensure_ascii=False)
        if len(texto) > LIMITE_RESPOSTA:
            return api.marcar(loja, {"cortado": True, "dados_parciais": texto[:LIMITE_RESPOSTA],
                                     "aviso": f"Resposta incompleta: mostrados {LIMITE_RESPOSTA} de {len(texto)} caracteres. Use filtros ou "
                                              "páginas menores e não tire totais daqui."})
        return api.marcar(loja, {"dados": dados})

    for f in (listar_areas, listar_operacoes, ver_instrucoes, consultar):
        registrar(mcp, f)
