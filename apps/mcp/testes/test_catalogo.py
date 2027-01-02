"""Tarefa 3: catalogo, consulta generica e conferencia de IBS/CBS. Dados inventados."""
import json
import re
import unittest
import uuid

import httpx

import catalogo
from apoio import Caso, Falha

CAT = catalogo.Catalogo()
OPS = CAT.operacoes
LEITURAS = {k: o for k, o in OPS.items() if o["classe"] == "leitura"}
CONFERENCIA = "POST athos/produtos/conferencia-ibscbs"
IBSCBS = {"data": "2030-01-10", "tpDoc": "55", "cAtivSN": "1", "cclasstribibscbs": "000001", "baseCalculo": "10.00",
          "aliquotasEfetivas": {"anexoI": {"pIBSSN": "0.1", "pCBSSN": "0.9"}}}
EXEMPLO = {"inteiro": 7, "numero": 1.5, "texto": "abc", "data": "2030-01-10", "uuid": str(uuid.UUID(int=5)), "digitos": "77",
           "identificador": "ABC-123", "lista_inteiros": [1, 2], "lista": [{"idnota": 1}], "objeto": {"a": 1}}
FORMATOS = {r"\d{1,2}": "1", r"\d{6}": "000001", r"\d{8}": "12345678", r"\d{1,13}(\.\d{1,2})?": "10.00",
            r"\d{1,15}": "123", r"[Ff]\d{2,3}": "F01"}


def exemplo(p):
    return p["valores"][0] if p.get("valores") else FORMATOS[p["formato"]] if p.get("formato") else EXEMPLO[p["tipo"]]


class Arquivo(unittest.TestCase):
    def test_contagem_por_classe(self):
        contagem = {c: sum(o["classe"] == c for o in OPS.values()) for c in catalogo.CLASSES}
        # 18 rotas bloqueadas, uma delas com dois enderecos
        self.assertEqual(contagem, {"leitura": 96, "escrita": 57, "sensivel": 42, "bloqueada": 19})

    def test_parametros_bem_descritos(self):
        for k, o in LEITURAS.items():
            for p in o["parametros"]:
                with self.subTest(f"{k} {p['nome']}"):
                    self.assertIn(p["em"], ("caminho", "consulta", "corpo"))
                    self.assertIn(p["tipo"], EXEMPLO)
                    self.assertTrue(p["descricao"])
                    if k.startswith("GET"):
                        self.assertNotEqual(p["em"], "corpo")

    def test_conferencia_sem_valor_padrao(self):
        ps = {p["nome"]: p for p in OPS[CONFERENCIA]["parametros"]}
        for nome in ("cAtivSN", "aliquotasEfetivas"):
            self.assertTrue(ps[nome]["obrigatorio"])
        for p in ps.values():
            self.assertNotIn("padrao", p)
        texto = OPS[CONFERENCIA]["instrucoes"]
        for trecho in ("nunca obrigatória", "503", "não conferido", "NCM"):
            self.assertIn(trecho, texto)


class Consulta(Caso):
    def responder(self, p):
        return httpx.Response(200, json={"ok": True})

    async def consultar(self, operacao, parametros=None, loja="box"):
        return await self.chamar("consultar", loja=loja, operacao=operacao, parametros=parametros or {})

    async def test_ferramentas_de_leitura(self):
        t = await self.listar()
        for nome in ("listar_areas", "listar_operacoes", "ver_instrucoes", "consultar"):
            self.assertTrue(t[nome]["annotations"]["readOnlyHint"])
            self.assertIn("loja", t[nome]["inputSchema"]["required"])
        self.assertEqual(len(t), 22)

    async def test_navegacao(self):
        r = await self.chamar("listar_areas", loja="box")
        self.assertEqual((len(r["areas"]), r["loja_nome"]), (15, "Box Teste"))
        r = await self.chamar("listar_operacoes", loja="box", area="06")
        self.assertEqual(len(r["operacoes"]), 25)
        self.assertIsInstance(await self.chamar("listar_operacoes", loja="box", area="99"), Falha)
        r = await self.chamar("ver_instrucoes", loja="box", operacao="POST cobranca/boleto")
        self.assertEqual((r["classe"], r["executavel_por_consultar"]), ("sensivel", False))
        self.assertTrue(r["motivo"] and r["instrucoes"] and r["instrucoes_da_area"])
        self.assertIsInstance(await self.chamar("ver_instrucoes", loja="box", operacao="GET nao/existe"), Falha)
        self.assertEqual(self.pedidos, [])

    async def test_toda_leitura_chega_na_rota_certa(self):
        for k, o in LEITURAS.items():
            with self.subTest(k):
                self.pedidos.clear()
                r = await self.consultar(k, {p["nome"]: exemplo(p) for p in o["parametros"]})
                self.assertNotIsInstance(r, Falha, r)
                [p] = self.pedidos
                metodo, modelo = k.split(" ")
                self.assertEqual(p.method, metodo)
                self.assertRegex(p.url.raw_path.decode().split("?")[0], "^/api/" + re.sub(r":\w+", "[^/]+", modelo) + "$")
                self.assertEqual(p.headers["x-internal-api-key"], "interna-box")
                for cab, marca in (("x-admin-api-key", "admin"), ("x-api-token", "token_athos"), ("x-calculadora-api-key", "chave_calculadora")):
                    self.assertEqual(cab in p.headers, o[marca], cab)
                enviados = set(p.url.params) | set(json.loads(p.content) if p.content else {})
                self.assertEqual(enviados, {x["nome"] for x in o["parametros"] if x["em"] != "caminho"})

    async def test_nada_alem_de_leitura(self):
        for k, o in OPS.items():
            if o["classe"] != "leitura":
                with self.subTest(k):
                    r = await self.consultar(k, {n: "1" for n in re.findall(r":(\w+)", k)})
                    self.assertIsInstance(r, Falha)
        for k in ("GET nao/existe", "", "get quotes", "GET quotes/abc", "GET /quotes", "GET quotes?take=1", "DELETE quotes",
                  "POST quotes\n", "GET athos/produtos/../../quotes/1"):
            with self.subTest(k):
                self.assertIsInstance(await self.consultar(k), Falha)
        self.assertEqual(self.pedidos, [])

    async def test_valores_de_caminho_recusados(self):
        ruins = ["1/2", "..", "1..2", "1?x=1", "1#a", "1%2F2", "%2e%2e", "1\\2", "", " ", "1 ", "a\n", ".", "１２", None, True, 1.5, [1], {"a": 1}]
        casos = [("GET athos/produtos/:idproduto", "idproduto", [*ruins, "abc", -1, 0, 2**40]),
                 ("GET quotes/athos/:numero", "numero", [*ruins, "payment-status", -1]),
                 ("GET pesquisa/admin/cupons/:codigo", "codigo", ruins),
                 ("GET quotes/:quoteId/nfse/pdf", "quoteId", ruins),
                 ("GET cotacoes/:id", "id", [*ruins, "busca", 7])]
        for k, nome, valores in casos:
            for v in valores:
                with self.subTest(f"{k} {v!r}"):
                    self.assertIsInstance(await self.consultar(k, {nome: v}), Falha)
        self.assertEqual(self.pedidos, [])

    async def test_parametros_recusados(self):
        for k, ps in (("GET athos/produtos", {"inventado": 1}), ("GET athos/produtos", {"take": "muitos"}), ("GET athos/produtos", {"take": 5000}),
                      ("GET athos/produtos", {"descricao": {"$ne": 1}}), ("GET athos/produtos", {"descricao": "a\u0000b"}),
                      ("GET athos/produtos/:idproduto", {}), ("GET athos/produtos/:idproduto", {"idproduto": 1, "loja": "papelaria"}),
                      ("GET athos/contas-pagar", {"dataInicio": "10/01/2030"}), ("GET athos/contas-pagar", {"dataInicio": "2030-13-01"}),
                      ("GET athos/contas-pagar", {"statusconta": "XXX"}), ("GET cobranca/nfe/danfe", {}),
                      ("POST cobranca/notas-entrada/zip", {"ids": []}), ("POST cobranca/notas-entrada/zip", {"ids": list(range(1, 60))}),
                      ("POST cobranca/notas-entrada/zip", {"ids": ["1", True]})):
            with self.subTest(f"{k} {ps}"):
                self.assertIsInstance(await self.consultar(k, ps), Falha)
        self.assertEqual(self.pedidos, [])

    async def test_consulta_codificada(self):
        await self.consultar("GET athos/produtos", {"descricao": "a&take=9#x/../?y=ç"})
        [p] = self.pedidos
        self.assertEqual(p.url.path, "/api/athos/produtos")
        self.assertEqual(dict(p.url.params), {"descricao": "a&take=9#x/../?y=ç"})

    async def test_modelo_ambiguo_e_recusado(self):
        cat = catalogo.Catalogo()
        cat.operacoes = {o["operacao"]: o for o in (
            {"operacao": "GET x/:id", "classe": "leitura", "parametros": [{"nome": "id", "em": "caminho", "tipo": "identificador", "obrigatorio": True}]},
            {"operacao": "GET x/apagar", "classe": "sensivel"})}
        self.assertEqual(cat.montar(cat.operacoes["GET x/:id"], {"id": "a1"})[0], "x/a1")
        with self.assertRaises(catalogo.ConsultaRecusada):
            cat.montar(cat.operacoes["GET x/:id"], {"id": "apagar"})

    async def test_arquivo_devolve_so_nome_tipo_e_tamanho(self):
        self.responder = lambda p: httpx.Response(200, content=b"%PDF-segredo", headers={
            "content-type": "application/pdf", "content-disposition": 'attachment; filename="../../NFSe-12.pdf"'})
        r = await self.consultar("GET cobranca/nfse/:id/pdf", {"id": 12})
        self.assertEqual(r["arquivo"], {"nome": "NFSe-12.pdf", "tipo": "application/pdf", "tamanho_bytes": 12})
        self.assertNotIn("segredo", json.dumps(r))

    async def test_resposta_grande_e_cortada_com_aviso(self):
        self.responder = lambda p: httpx.Response(200, json=[{"n": "x" * 1000}] * 500)
        r = await self.consultar("GET quotes")
        self.assertTrue(r["cortado"])
        self.assertIn("incompleta", r["aviso"])
        self.assertLess(len(json.dumps(r)), catalogo.LIMITE_RESPOSTA * 1.3)

    async def test_operacao_ausente_na_loja(self):
        self.responder = lambda p: httpx.Response(404, json={"message": f"Cannot {p.method} {p.url.path}", "error": "Not Found", "statusCode": 404})
        r = await self.consultar("GET cotacoes")
        self.assertFalse(r["disponivel"])
        self.assertIn("Box Teste", r["aviso"])
        self.responder = lambda p: httpx.Response(404, json={"message": "Produto 7 nao encontrado no Athos", "statusCode": 404})
        self.assertIn("nao encontrado", await self.consultar("GET athos/produtos/:idproduto", {"idproduto": 7}))


class IbsCbs(Caso):
    async def conferir(self, loja="box", **mudar):
        ps = {k: v for k, v in (IBSCBS | mudar).items() if v is not None}
        return await self.chamar("consultar", loja=loja, operacao=CONFERENCIA, parametros=ps)

    def nao_conferido(self, r):
        self.assertIs(r["conferido"], False)
        self.assertIn("não conferido", r["aviso"].lower())
        self.assertNotIn("aprovad", json.dumps(r, ensure_ascii=False).lower())

    async def test_200_e_422_como_vieram(self):
        corpo = {"resultado": "conferido", "camposConferidos": ["cclasstribibscbs"], "ncmConferido": False}
        self.responder = lambda p: httpx.Response(200, json=corpo)
        r = await self.conferir()
        self.assertEqual((r["conferido"], r["resposta"], r["loja"]), (True, corpo, "box"))
        [p] = self.pedidos
        self.assertEqual((p.headers["x-calculadora-api-key"], p.url.host), ("calc-box", "box.exemplo.test"))
        self.assertNotIn("x-admin-api-key", p.headers)
        self.assertEqual(json.loads(p.content), IBSCBS)
        corpo = {"resultado": "reprovado", "erros": [{"codigo": "X"}]}
        self.responder = lambda p: httpx.Response(422, json=corpo)
        r = await self.conferir()
        self.assertEqual(r["resposta"], corpo)
        self.nao_conferido(r)

    async def test_todo_o_resto_e_nao_conferido(self):
        def caiu(p):
            raise httpx.ConnectTimeout("x")
        for nome, f in {
            "503": lambda p: httpx.Response(503, json={"resultado": "nao_conferido"}), "401": lambda p: httpx.Response(401),
            "429": lambda p: httpx.Response(429), "404": lambda p: httpx.Response(404, json={"message": "Cannot POST /api/x"}),
            "500": lambda p: httpx.Response(500, text="x"), "400": lambda p: httpx.Response(400, json={"message": "falta"}),
            "tempo": caiu, "200 vazio": lambda p: httpx.Response(200), "200 sem json": lambda p: httpx.Response(200, text="ok"),
            "200 estranho": lambda p: httpx.Response(200, json={"resultado": "outro"}), "200 lista": lambda p: httpx.Response(200, json=["conferido"]),
            "422 sem json": lambda p: httpx.Response(422, text="x"),
        }.items():
            with self.subTest(nome):
                self.pedidos.clear()
                self.responder = f
                self.nao_conferido(await self.conferir())
                self.assertEqual(len(self.pedidos), 1)

    async def test_sem_chave_nem_chama(self):
        self.montar(MCP_BOX_CHAVE_CALCULADORA="")
        self.nao_conferido(await self.conferir())
        self.assertEqual(self.pedidos, [])

    async def test_atividade_e_aliquotas_sem_padrao(self):
        for campo in ("cAtivSN", "aliquotasEfetivas"):
            r = await self.conferir(**{campo: None})
            self.assertIsInstance(r, Falha)
            self.assertIn(campo, r)
        self.assertEqual(self.pedidos, [])


if __name__ == "__main__":
    unittest.main()
