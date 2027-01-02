"""Tarefa 1: autenticacao, separacao das lojas e alteracao confirmada, de ponta a ponta."""
import json
import os
import time
import unittest

import httpx

import lojas
from apoio import ANA, BIA, OUTRA_CHAVE, PUBLICO, Caso, Falha, ambiente, token


class ComProduto(Caso):
    def setUp(self):
        super().setUp()
        self.produto = {"idproduto": 10, "descricaoproduto": "Caderno Inventado", "valorvenda1": "5.00"}
        self.ao_gravar = None

    def responder(self, p):
        if p.method == "PATCH":
            if self.ao_gravar:
                return self.ao_gravar(p)
            self.produto |= json.loads(p.content)
            return httpx.Response(200, json={"idproduto": 10})
        if p.url.path == "/api/athos/produtos":
            return httpx.Response(200, json={"total": 1, "items": [self.produto]})
        return httpx.Response(200, json=self.produto)


class Autenticacao(ComProduto):
    async def recusa(self, credencial):
        for metodo, params in (("tools/list", {}), ("initialize", {}),
                               ("tools/call", {"name": "buscar_produtos", "arguments": {"loja": "box", "descricao": "x"}})):
            r = await self.rpc(metodo, params, credencial)
            self.assertEqual(r.status_code, 401, metodo)
        self.assertEqual(self.pedidos, [])
        return r

    async def test_sem_token_aponta_os_metadados(self):
        r = await self.recusa(None)
        self.assertIn("/.well-known/oauth-protected-resource/mcp", r.headers["www-authenticate"])

    async def test_tokens_invalidos(self):
        import jwt
        sem_assinatura = jwt.encode({"iss": "https://login.exemplo.test/", "aud": PUBLICO, "sub": ANA,
                                     "exp": int(time.time()) + 300}, None, algorithm="none", headers={"kid": "k1"})
        for nome, t in {
            "lixo": "abc", "assinatura": token(chave=OUTRA_CHAVE), "sem assinatura": sem_assinatura,
            "hmac": token(chave="s" * 64, alg="HS256"),
            "emissor": token(iss="https://outro.exemplo.test/"), "sem emissor": token(iss=None),
            "publico": token(aud="https://outro.exemplo.test/mcp"), "sem publico": token(aud=None),
            "vencido": token(exp=int(time.time()) - 1), "sem validade": token(exp=None),
            "sem usuario": token(sub=None), "usuario fora da lista": token("usuario-estranho"),
        }.items():
            with self.subTest(nome):
                await self.recusa(t)

    async def test_lista_vazia_recusa_todos(self):
        self.montar(MCP_USUARIOS_PERMITIDOS=" , ")
        await self.recusa(token())
        await self.recusa(token(""))

    async def test_usuario_por_email_exige_verificado(self):
        self.montar(MCP_CLAIM_USUARIO="email", MCP_USUARIOS_PERMITIDOS="ana@exemplo.test")
        await self.recusa(token())
        await self.recusa(token(email="ana@exemplo.test"))
        r = await self.rpc("tools/list", credencial=token(email="Ana@exemplo.test", email_verified=True))
        self.assertEqual(r.status_code, 200)

    async def test_escopo_exigido(self):
        self.montar(MCP_ESCOPOS="lojas")
        self.assertEqual((await self.rpc("tools/list")).status_code, 403)
        self.assertEqual((await self.rpc("tools/list", credencial=token(scope="openid lojas"))).status_code, 200)

    async def test_metadados_publicos(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(self.app), base_url="https://mcp.exemplo.test") as c:
            r = await c.get("/.well-known/oauth-protected-resource/mcp")
        self.assertEqual(r.json()["resource"], PUBLICO)
        self.assertEqual(r.json()["authorization_servers"], ["https://login.exemplo.test/"])


class Configuracao(unittest.TestCase):
    def test_faltando_configuracao_nao_inicia(self):
        for sigla in ("PAPELARIA", "BOX"):
            for campo in ("NOME", "URL", "CHAVE_INTERNA", "TOKEN_ATHOS", "CHAVE_ADMIN"):
                with self.subTest(f"{sigla} {campo}"), self.assertRaises(lojas.ErroConfiguracao) as e:
                    lojas.carregar(ambiente(**{f"MCP_{sigla}_{campo}": " "}))
                self.assertIn(f"MCP_{sigla}_{campo}", str(e.exception))

    def test_endereco_precisa_ser_https_e_diferente(self):
        for url in ("http://box.exemplo.test/api", "https://papelaria.exemplo.test/api/", "https://u:s@box.exemplo.test/api",
                    "https://box.exemplo.test/api?x=1", "box.exemplo.test"):
            with self.subTest(url), self.assertRaises(lojas.ErroConfiguracao):
                lojas.carregar(ambiente(MCP_BOX_URL=url))

    def test_chaves_nao_aparecem_na_representacao(self):
        self.assertNotIn("interna-box", repr(lojas.carregar(ambiente())))


class Lojas(ComProduto):
    async def test_toda_ferramenta_exige_loja_sem_padrao(self):
        for nome, t in (await self.listar()).items():
            with self.subTest(nome):
                s = t["inputSchema"]
                self.assertIn("loja", s["required"])
                self.assertEqual(s["properties"]["loja"]["enum"], ["papelaria", "box"])
                self.assertNotIn("default", s["properties"]["loja"])

    async def test_sem_loja_ou_loja_errada_nao_chama_nada(self):
        for args in ({}, {"loja": ""}, {"loja": "outra"}):
            self.assertIsInstance(await self.chamar("buscar_produtos", descricao="x", **args), Falha)
        self.assertEqual(self.pedidos, [])

    async def test_leitura_usa_so_endereco_e_chaves_da_loja(self):
        r = await self.chamar("buscar_produtos", loja="box", descricao="caderno")
        self.assertEqual((r["loja"], r["loja_nome"], r["total"]), ("box", "Box Teste", 1))
        [p] = self.pedidos
        self.assertEqual(p.url.host, "box.exemplo.test")
        self.assertEqual(p.headers["x-internal-api-key"], "interna-box")
        for h in ("x-api-token", "x-admin-api-key", "x-calculadora-api-key", "authorization"):
            self.assertNotIn(h, p.headers)
        self.assertNotIn("papelaria", str(p.headers) + str(p.url))

    async def test_429_repete_e_outros_erros_nao(self):
        respostas = [httpx.Response(429), httpx.Response(200, json={"total": 0, "items": []})]
        self.responder = lambda p: respostas.pop(0)
        await self.chamar("buscar_produtos", loja="box", descricao="x")
        self.assertEqual((len(self.pedidos), len(self.esperas)), (2, 1))
        self.pedidos.clear()
        self.responder = lambda p: httpx.Response(500, text="falha em https://box.exemplo.test/api e 10.1.2.3:5432 " + "z" * 900)
        r = await self.chamar("buscar_produtos", loja="box", descricao="x")
        self.assertEqual(len(self.pedidos), 1)
        self.assertIn("Box Teste", r)
        self.assertNotIn("exemplo.test", r)
        self.assertNotIn("10.1.2.3", r)
        self.assertLess(len(r), 600)


class Escrita(ComProduto):
    ARGS = {"loja": "papelaria", "codigo": 10, "campos": {"valorvenda1": 6}}

    async def previa(self, **mudar):
        return await self.chamar("alterar_produto", **(self.ARGS | mudar))

    async def recusada(self, confirmacao, credencial="padrao", **mudar):
        r = await self.chamar("alterar_produto", credencial, **(self.ARGS | mudar), confirmacao=confirmacao)
        self.assertIsInstance(r, Falha)
        self.assertEqual(self.enviados("PATCH", "POST", "PUT", "DELETE"), [])
        return r

    async def test_anotacoes(self):
        t = await self.listar()
        self.assertTrue(t["buscar_produtos"]["annotations"]["readOnlyHint"])
        self.assertFalse(t["alterar_produto"]["annotations"]["readOnlyHint"])
        self.assertTrue(t["alterar_produto"]["annotations"]["destructiveHint"])

    async def test_previa_so_le(self):
        r = await self.previa()
        self.assertEqual(r["loja_nome"], "Papelaria Teste")
        self.assertEqual((r["antes"], r["depois"]), ({"valorvenda1": "5.00"}, {"valorvenda1": 6}))
        self.assertIn("Caderno Inventado", r["alvo"])
        self.assertGreaterEqual(len(r["confirmacao"]), 16)
        self.assertEqual({p.method for p in self.pedidos}, {"GET"})
        self.assertEqual(self.linhas(), [])

    async def test_com_codigo_registra_antes_e_grava_uma_vez(self):
        codigo = (await self.previa())["confirmacao"]
        vistas = []

        def gravar(p):
            vistas.extend(self.linhas())
            self.produto["valorvenda1"] = "6.00"
            return httpx.Response(200, json={})
        self.ao_gravar = gravar
        r = await self.previa(confirmacao=codigo)
        self.assertEqual((r["loja"], r["antes"], r["depois"]), ("papelaria", {"valorvenda1": "5.00"}, {"valorvenda1": "6.00"}))
        [p] = self.enviados("PATCH")
        self.assertEqual((str(p.url), json.loads(p.content)),
                         ("https://papelaria.exemplo.test/api/athos/produtos/10", {"valorvenda1": 6}))
        [antes] = vistas
        self.assertEqual((antes["usuario"], antes["loja"], antes["operacao"], antes["antes"], antes["enviado"]["campos"]),
                         (ANA, "papelaria", "alterar_produto", {"valorvenda1": "5.00"}, {"valorvenda1": 6}))
        self.assertEqual([x.get("resultado") for x in self.linhas()], [None, "ok"])
        self.assertEqual(self.linhas()[1]["id"], antes["id"])
        conteudo = json.dumps(self.linhas())
        for segredo in ("interna-papelaria", codigo):
            self.assertNotIn(segredo, conteudo)

    async def test_codigo_recusado(self):
        await self.recusada("inventado")
        for nome, mudar, credencial in (
            ("outra loja", {"loja": "box"}, "padrao"), ("outro produto", {"codigo": 11}, "padrao"),
            ("outro valor", {"campos": {"valorvenda1": 7}}, "padrao"), ("outro usuario", {}, token(BIA)),
        ):
            with self.subTest(nome):
                codigo = (await self.previa())["confirmacao"]
                await self.recusada(codigo, credencial, **mudar)
                await self.recusada(codigo)  # uma tentativa errada tambem gasta o codigo

    async def test_codigo_vencido(self):
        codigo = (await self.previa())["confirmacao"]
        self.relogio.agora += 3600
        await self.recusada(codigo)

    async def test_valor_mudou_desde_a_previa(self):
        codigo = (await self.previa())["confirmacao"]
        self.produto["valorvenda1"] = "5.50"
        self.assertIn("mudaram", await self.recusada(codigo))
        self.assertEqual(self.linhas(), [])

    async def test_codigo_usado(self):
        previa, _ = await self.confirmar("alterar_produto", **self.ARGS)
        self.produto["valorvenda1"] = "5.00"  # mesmo com os valores iguais aos da previa
        self.pedidos.clear()
        await self.recusada(previa["confirmacao"])
        self.assertEqual(len(self.linhas()), 2)

    async def test_resultado_desconhecido_nao_repete(self):
        def demorou(p):
            raise httpx.ReadTimeout("demorou em papelaria.exemplo.test")
        for nome, falha in (("tempo", demorou), ("502", lambda p: httpx.Response(502, text="x")),
                            ("redirecionou", lambda p: httpx.Response(302, headers={"location": "https://x.exemplo.test"}))):
            with self.subTest(nome):
                self.pedidos.clear()
                self.ao_gravar = falha
                codigo = (await self.previa())["confirmacao"]
                r = await self.previa(confirmacao=codigo)
                self.assertIsInstance(r, Falha)
                self.assertIn("desconhecido", r)
                self.assertIn("leia", r.lower())
                self.assertNotIn("exemplo.test", r)
                self.assertEqual(len(self.enviados("PATCH")), 1)
                self.assertEqual(self.linhas()[-1]["resultado"], "desconhecido")
                await self.previa(confirmacao=codigo)
                self.assertEqual(len(self.enviados("PATCH")), 1)

    async def test_recusa_da_loja(self):
        self.ao_gravar = lambda p: httpx.Response(400, json={"message": "campo invalido"})
        _, r = await self.confirmar("alterar_produto", **self.ARGS)
        self.assertIn("campo invalido", r)
        self.assertEqual(self.linhas()[-1]["resultado"], "erro")

    async def test_releitura_falhou_nao_esconde_o_sucesso(self):
        codigo = (await self.previa())["confirmacao"]
        original, gravou = self.responder, []

        def responder(p):
            if gravou and p.method == "GET":
                return httpx.Response(500)
            if p.method == "PATCH":
                gravou.append(1)
            return original(p)
        self.responder = responder
        r = await self.previa(confirmacao=codigo)
        self.assertNotIsInstance(r, Falha)
        self.assertIn("foi feita", r["aviso"])

    async def test_sem_registro_nao_grava(self):
        self.montar(MCP_REGISTRO=os.path.join(self.pasta.name, "nao", "existe.jsonl"))
        codigo = (await self.previa())["confirmacao"]
        self.assertIn("registro", await self.recusada(codigo))


if __name__ == "__main__":
    unittest.main()
