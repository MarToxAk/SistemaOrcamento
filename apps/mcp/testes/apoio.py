"""Apoio dos testes: servidor real em processo, tokens assinados aqui e lojas simuladas. Dados inventados."""
import json
import logging
import os
import tempfile
import time
import unittest

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

import autenticacao
import servidor

logging.disable(logging.INFO)

EMISSOR = "https://login.exemplo.test/"
PUBLICO = "https://mcp.exemplo.test/mcp"
ANA, BIA = "usuario-ana", "usuario-bia"


def ambiente(**extra):
    env = {"MCP_ENDERECO_PUBLICO": PUBLICO, "MCP_EMISSOR": EMISSOR, "MCP_JWKS_URL": "https://login.exemplo.test/jwks",
           "MCP_USUARIOS_PERMITIDOS": f"{ANA}, {BIA}"}
    for sigla, nome in (("PAPELARIA", "Papelaria Teste"), ("BOX", "Box Teste")):
        s = sigla.lower()
        env |= {f"MCP_{sigla}_NOME": nome, f"MCP_{sigla}_URL": f"https://{s}.exemplo.test/api",
                f"MCP_{sigla}_CHAVE_INTERNA": f"interna-{s}", f"MCP_{sigla}_TOKEN_ATHOS": f"athos-{s}",
                f"MCP_{sigla}_CHAVE_ADMIN": f"admin-{s}", f"MCP_{sigla}_CHAVE_CALCULADORA": f"calc-{s}"}
    return env | extra


CHAVE = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OUTRA_CHAVE = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class ChavesLocais(jwt.PyJWKClient):
    """Conjunto de chaves local no lugar da busca na rede."""

    def fetch_data(self):
        jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(CHAVE.public_key()))
        return {"keys": [{**jwk, "kid": "k1", "use": "sig", "alg": "RS256"}]}


def token(usuario=ANA, chave=CHAVE, alg="RS256", **mudar):
    agora = int(time.time())
    corpo = {"iss": EMISSOR, "aud": PUBLICO, "sub": usuario, "iat": agora, "exp": agora + 300, "azp": "cliente-teste"}
    corpo = {k: v for k, v in (corpo | mudar).items() if v is not None}
    return jwt.encode(corpo, chave, algorithm=alg, headers={"kid": "k1"})


class Relogio:
    def __init__(self):
        self.agora = 1000.0

    def __call__(self):
        return self.agora


class Caso(unittest.IsolatedAsyncioTestCase):
    """Cada teste define self.responder(pedido) -> httpx.Response; self.pedidos guarda tudo que saiu."""

    env_extra: dict = {}

    def setUp(self):
        self.pasta = tempfile.TemporaryDirectory()
        self.addCleanup(self.pasta.cleanup)
        self.registro = os.path.join(self.pasta.name, "alteracoes.jsonl")
        self.montar()

    def montar(self, **extra):
        self.pedidos = []
        self.esperas = []
        self.relogio = Relogio()
        env = ambiente(**({"MCP_REGISTRO": self.registro} | self.env_extra | extra))
        self.mcp = servidor.criar_servidor(
            env, transporte=httpx.MockTransport(self._loja), chaves=ChavesLocais(env["MCP_JWKS_URL"]),
            relogio=self.relogio, dormir=self.esperas.append)
        self.app = self.mcp.streamable_http_app()

    def _loja(self, pedido):
        self.pedidos.append(pedido)
        return self.responder(pedido)

    def responder(self, pedido):
        raise AssertionError(f"chamada nao esperada: {pedido.method} {pedido.url}")

    async def rpc(self, metodo, params=None, credencial="padrao", **cabecalhos):
        if credencial == "padrao":
            credencial = token()
        h = {"accept": "application/json, text/event-stream", "content-type": "application/json", **cabecalhos}
        if credencial:
            h["authorization"] = f"Bearer {credencial}"
        if self.mcp._session_manager is None or self.mcp._session_manager._has_started:
            self.mcp._session_manager = None
            self.app = self.mcp.streamable_http_app()
        async with self.mcp.session_manager.run():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(self.app), base_url="https://mcp.exemplo.test") as c:
                return await c.post("/mcp", headers=h, json={"jsonrpc": "2.0", "id": 1, "method": metodo, "params": params or {}})

    async def listar(self):
        return {t["name"]: t for t in (await self.rpc("tools/list")).json()["result"]["tools"]}

    async def chamar(self, ferramenta, credencial="padrao", **args):
        r = await self.rpc("tools/call", {"name": ferramenta, "arguments": args}, credencial)
        self.assertEqual(r.status_code, 200, r.text)
        res = r.json()["result"]
        texto = res["content"][0]["text"] if res["content"] else ""
        if res.get("isError"):
            return Falha(texto)
        return json.loads(texto)

    async def confirmar(self, ferramenta, **args):
        previa = await self.chamar(ferramenta, **args)
        self.assertNotIsInstance(previa, Falha, previa)
        return previa, await self.chamar(ferramenta, **args, confirmacao=previa["confirmacao"])

    def enviados(self, *metodos):
        return [p for p in self.pedidos if p.method in metodos]

    def linhas(self):
        if not os.path.exists(self.registro):
            return []
        with open(self.registro, encoding="utf-8") as f:
            return [json.loads(linha) for linha in f]


class Falha(str):
    """Resposta de ferramenta com isError."""
