"""As duas lojas: endereco e chaves so do ambiente, e a unica funcao que fala com a API de cada uma."""
import dataclasses
import re
import time
from collections.abc import Mapping
from typing import Annotated, Literal
from urllib.parse import urlsplit

import httpx
from pydantic import Field

CODIGOS = ("papelaria", "box")
LojaParam = Annotated[Literal["papelaria", "box"],
                      Field(description="Loja em que a operação acontece: papelaria ou box. Nunca suponha: se a pessoa não disse, pergunte.")]

TENTATIVAS_429 = 8
ESPERA_429 = 8
CABECALHOS = {"athos": ("x-api-token", "token_athos"), "admin": ("x-admin-api-key", "chave_admin"),
              "calculadora": ("x-calculadora-api-key", "chave_calculadora")}


class ErroConfiguracao(Exception):
    """Configuracao ausente ou errada: o servidor nao inicia."""


class ErroApi(Exception):
    """A loja nao atendeu. status None = sem resposta (nao se sabe o que aconteceu do outro lado)."""

    def __init__(self, mensagem: str, status: int | None = None):
        super().__init__(mensagem)
        self.status = status


def exigir(env: Mapping[str, str], nome: str) -> str:
    valor = env.get(nome, "").strip().strip('"').strip()
    if not valor:
        raise ErroConfiguracao(f"falta a variavel {nome}")
    return valor


def exigir_https(env: Mapping[str, str], nome: str) -> str:
    valor = exigir(env, nome)
    u = urlsplit(valor)
    if u.scheme != "https" or not u.hostname or u.username or u.password or u.query or u.fragment:
        raise ErroConfiguracao(f"{nome} precisa ser um endereco https simples, sem usuario, senha ou parametros")
    return valor


@dataclasses.dataclass(frozen=True)
class Loja:
    codigo: str
    nome: str
    url: str = dataclasses.field(repr=False)
    chave_interna: str = dataclasses.field(repr=False)
    token_athos: str = dataclasses.field(repr=False)
    chave_admin: str = dataclasses.field(repr=False)
    chave_calculadora: str = dataclasses.field(repr=False)


def carregar(env: Mapping[str, str]) -> dict[str, Loja]:
    lojas = {}
    for codigo in CODIGOS:
        p = f"MCP_{codigo.upper()}_"
        chaves = {c: exigir(env, p + c.upper()) for c in ("chave_interna", "token_athos", "chave_admin")}
        chaves["chave_calculadora"] = env.get(p + "CHAVE_CALCULADORA", "").strip().strip('"').strip()
        for campo, valor in chaves.items():
            if not (valor.isascii() and valor.isprintable()):
                raise ErroConfiguracao(f"{p}{campo.upper()} tem caracteres invalidos")
        lojas[codigo] = Loja(codigo, exigir(env, p + "NOME"), exigir_https(env, p + "URL").rstrip("/"), **chaves)
    if len({loja.url.lower() for loja in lojas.values()}) != len(lojas):
        raise ErroConfiguracao("as duas lojas estao com o mesmo endereco")
    return lojas


def limpar(texto: str, limite: int = 300) -> str:
    """Texto de erro curto e sem enderecos."""
    texto = re.sub(r"\w+://[^\s\"']+|\\\\[^\s\"']+|\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b", "[endereco]", texto)
    return texto[:limite]


class Api:
    def __init__(self, lojas: dict[str, Loja], transporte: httpx.BaseTransport | None = None, dormir=time.sleep):
        self.lojas = lojas
        self._dormir = dormir
        self._http = httpx.Client(transport=transporte, timeout=40, follow_redirects=False, trust_env=False)

    def pedir(self, loja: str, metodo: str, rota: str, *, params=None, corpo=None, chaves=(), repetir_429=True) -> httpx.Response:
        """Uma chamada, so com as chaves que a rota usa. So 429 se repete: nele nada foi processado."""
        alvo = self.lojas[loja]
        cabecalhos = {"x-internal-api-key": alvo.chave_interna}
        for chave in chaves:
            nome, campo = CABECALHOS[chave]
            cabecalhos[nome] = getattr(alvo, campo)
        for tentativa in range(TENTATIVAS_429 if repetir_429 else 1):
            if tentativa:
                self._dormir(ESPERA_429)
            try:
                r = self._http.request(metodo, f"{alvo.url}/{rota}", params=params, json=corpo, headers=cabecalhos)
            except httpx.HTTPError as e:
                raise ErroApi(f"{alvo.nome}: sem resposta do sistema da loja ({type(e).__name__})") from None
            if r.status_code != 429:
                break
        return r

    def json(self, loja: str, metodo: str, rota: str, **kw):
        r = self.pedir(loja, metodo, rota, **kw)
        if r.status_code not in (200, 201):
            raise self.erro(loja, r)
        try:
            return r.json() if r.content else {}
        except ValueError:
            return {"texto": limpar(r.text)}

    def erro(self, loja: str, r: httpx.Response) -> ErroApi:
        return ErroApi(f"{self.lojas[loja].nome}: o sistema respondeu HTTP {r.status_code}: {limpar(r.text)}", r.status_code)

    def marcar(self, loja: str, resultado) -> dict:
        """Todo resultado diz de qual loja veio (por ultimo, para nada do conteudo sobrepor)."""
        corpo = resultado if isinstance(resultado, dict) else {"resultado": resultado}
        return {**corpo, "loja": loja, "loja_nome": self.lojas[loja].nome}
