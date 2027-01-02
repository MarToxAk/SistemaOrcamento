"""Tarefa 2: as 18 ferramentas de hoje, nas duas lojas. Dados inventados."""
import json
import re
import unittest

import httpx

from apoio import Caso, Falha

# nome -> argumentos depois de loja, na ordem do servidor antigo
LEITURA = {
    "buscar_produtos": ["descricao", "pagina"], "ver_produto": ["codigo"], "listar_cadastros_auxiliares": ["tipo"],
    "ver_orcamento": ["numero"],
    "listar_orcamentos": ["status", "so_com_carimbo", "entregues_sem_venda", "limite"],
    "contas_a_pagar": ["data_inicio", "data_final", "status"], "listar_bancos": [],
    "buscar_clientes": ["nome", "documento"], "listar_correcoes_orcamento": [],
}
ESCRITA = {
    "criar_produto": ["campos"], "alterar_produto": ["codigo", "campos"],
    "ativar_ou_inativar_produto": ["codigo", "ativo"],
    "alterar_composicao": ["codigo", "componente", "acao", "quantidade"],
    "criar_conta_a_pagar": ["campos"], "alterar_conta_a_pagar": ["idconta", "campos"],
    "mudar_status_orcamento": ["numero", "novo_status"],
    "criar_orcamento": ["cliente", "itens", "observacoes", "condicao_pagamento", "validade"],
    "registrar_correcao_orcamento": ["id_orcamento", "id_item", "valor_item", "valor_desconto", "valor_final", "motivo"],
}
CONTA = {"descricaoconta": "Conta inventada", "datavencimento": "2030-01-10", "valorconta": 12.5}
ITENS = [{"produto": {"idproduto": 10, "descricaoproduto": "Caderno"}, "quantidadeitem": 2, "valoritem": 5}]
EXEMPLOS = {
    "buscar_produtos": {"descricao": "caderno"}, "ver_produto": {"codigo": 10},
    "listar_cadastros_auxiliares": {"tipo": "marcas"}, "ver_orcamento": {"numero": 77}, "listar_orcamentos": {},
    "contas_a_pagar": {"data_inicio": "2030-01-01", "data_final": "2030-01-31"}, "listar_bancos": {},
    "buscar_clientes": {"nome": "fulano"}, "listar_correcoes_orcamento": {},
    "criar_produto": {"campos": {"descricaoproduto": "Caderno Novo"}},
    "alterar_produto": {"codigo": 10, "campos": {"valorvenda1": 6}},
    "ativar_ou_inativar_produto": {"codigo": 10, "ativo": False},
    "alterar_composicao": {"codigo": 10, "componente": 11, "acao": "adicionar", "quantidade": 2},
    "criar_conta_a_pagar": {"campos": CONTA}, "alterar_conta_a_pagar": {"idconta": 15, "campos": {"observacao": "nova"}},
    "mudar_status_orcamento": {"numero": 77, "novo_status": "APROVADO"},
    "criar_orcamento": {"cliente": {"nome": "Fulano Inventado"}, "itens": ITENS},
    "registrar_correcao_orcamento": {"id_orcamento": "77", "id_item": "1", "valor_item": 5, "valor_desconto": 0, "valor_final": 5},
}


class Loja(Caso):
    """Loja simulada com o minimo de cada rota."""

    def responder(self, p):
        rota = p.url.path.removeprefix("/api/")
        if p.method != "GET":
            return httpx.Response(201, json={"ok": True, "idproduto": 99})
        if rota == "athos/produtos":
            return httpx.Response(200, json={"total": 0, "items": []})
        if rota in ("athos/produtos/10", "athos/produtos/11"):
            return httpx.Response(200, json={"idproduto": int(rota[-2:]), "descricaoproduto": "Caderno", "statusproduto": True, "valorvenda1": "5"})
        if rota == "athos/contas-pagar":
            achou = p.url.params["statusconta"] == "VEN"
            return httpx.Response(200, json=[{"idcontapagar": 15, **CONTA, "statusconta": "VEN"}] if achou else [])
        if rota == "quotes":
            pulo = int(p.url.params["skip"])
            pagina = [] if pulo == 0 else [{"id": "uuid-77", "statusKey": "PENDENTE", "statusLabel": "Pendente",
                                            "body": {"idorcamento": 77, "dataorcamento": "2030-01-01", "totais": {"valor": 10}}}]
            return httpx.Response(200, json={"total": 201, "data": pagina})
        return httpx.Response(200, json=[])

    def corpos(self):
        return [json.loads(p.content) for p in self.enviados("POST", "PATCH", "PUT")]


class Contrato(Loja):
    async def test_nomes_e_argumentos(self):
        t = await self.listar()
        for nome, args in (LEITURA | ESCRITA).items():
            with self.subTest(nome):
                esperado = ["loja", *args] + (["confirmacao"] if nome in ESCRITA else [])
                self.assertEqual(list(t[nome]["inputSchema"]["properties"]), esperado)
                self.assertEqual(t[nome]["annotations"]["readOnlyHint"], nome in LEITURA)
                self.assertTrue(t[nome]["description"])
        self.assertEqual(len(LEITURA | ESCRITA), 18)

    async def test_cada_uma_nas_duas_lojas(self):
        for loja in ("papelaria", "box"):
            for nome, args in EXEMPLOS.items():
                with self.subTest(f"{loja} {nome}"):
                    self.pedidos.clear()
                    r = await self.chamar(nome, loja=loja, **args)
                    self.assertNotIsInstance(r, Falha, r)
                    self.assertEqual(r["loja"], loja)
                    if nome in ESCRITA:
                        self.assertTrue(r["previa"])
                        r = await self.chamar(nome, loja=loja, **args, confirmacao=r["confirmacao"])
                        self.assertNotIsInstance(r, Falha, r)
                        self.assertEqual(r["loja"], loja)
                    gravacoes = self.enviados("POST", "PATCH", "PUT", "DELETE")
                    self.assertEqual(len(gravacoes), 1 if nome in ESCRITA else 0)
                    for p in self.pedidos:
                        self.assertEqual(p.url.host, f"{loja}.exemplo.test")
                        rota = p.url.path.removeprefix("/api/")
                        # GET quotes/:id e payment-status mudam status e avisam cliente
                        self.assertFalse(p.method == "GET" and re.match(r"quotes/", rota), rota)
                        self.assertEqual("x-admin-api-key" in p.headers, "orcamento-correcoes" in rota)
                        self.assertEqual("x-api-token" in p.headers, rota.split("/")[1] in
                                         ("contas-pagar", "clientes", "livros-registro") if "/" in rota else False)
                        self.assertNotIn("x-calculadora-api-key", p.headers)


class Regras(Loja):
    async def test_status_nunca_avisa_o_cliente(self):
        _, r = await self.confirmar("mudar_status_orcamento", loja="box", numero=77, novo_status="APROVADO")
        [p] = self.enviados("PATCH")
        self.assertEqual(p.url.path, "/api/quotes/uuid-77/status")
        corpo = json.loads(p.content)
        self.assertEqual((corpo["newStatus"], corpo["notificarCliente"]), ("APROVADO", False))

    async def test_orcamento_nunca_leva_numero_existente(self):
        await self.confirmar("criar_orcamento", loja="box", **EXEMPLOS["criar_orcamento"])
        [corpo] = self.corpos()
        self.assertNotIn("idorcamento", corpo)
        self.assertEqual(corpo["status"], "PENDENTE")
        for args in ({"cliente": {"nome": "x", "idorcamento": 77}, "itens": ITENS},
                     {"cliente": {"nome": "x"}, "itens": [{**ITENS[0], "idorcamento": 77}]},
                     {"cliente": {"nome": "x"}, "itens": []}):
            self.assertIsInstance(await self.chamar("criar_orcamento", loja="box", **args), Falha)
        self.assertEqual(len(self.corpos()), 1)

    async def test_baixa_exige_funcionario_e_recusa_vencimento(self):
        for campos in ({"statusconta": "PAG"}, {"statusconta": "pag ", "idfuncionario": None},
                       {"statusconta": "PAG", "idfuncionario": 1, "datavencimento": "2030-01-11"}, {}):
            with self.subTest(campos):
                self.assertIsInstance(await self.chamar("alterar_conta_a_pagar", loja="box", idconta=15, campos=campos), Falha)
        self.assertEqual(self.pedidos, [])
        campos = {"statusconta": "PAG", "idfuncionario": 1, "valorpago": 12.5}
        previa, r = await self.confirmar("alterar_conta_a_pagar", loja="box", idconta=15, campos=campos)
        self.assertEqual(previa["antes"]["statusconta"], "VEN")
        self.assertEqual(self.corpos(), [campos])

    async def test_conta_inexistente(self):
        r = await self.chamar("alterar_conta_a_pagar", loja="box", idconta=999, campos={"observacao": "x"})
        self.assertIn("não encontrada", r)

    async def test_obrigatorios_e_valores(self):
        for nome, args in (("criar_produto", {"campos": {"valorvenda1": 1}}), ("criar_conta_a_pagar", {"campos": {"valorconta": 1}}),
                           ("listar_cadastros_auxiliares", {"tipo": "../x"}), ("buscar_clientes", {}),
                           ("alterar_composicao", {"codigo": 10, "componente": 11, "acao": "zerar"})):
            with self.subTest(nome):
                self.assertIsInstance(await self.chamar(nome, loja="box", **args), Falha)
        self.assertEqual(self.pedidos, [])

    async def test_composicao(self):
        for acao, metodo, corpo in (("adicionar", "POST", {"idprodutodetail": 11, "quantidade": "1.5"}),
                                    ("mudar_quantidade", "PATCH", {"quantidade": "1.5"}), ("remover", "DELETE", None)):
            with self.subTest(acao):
                self.pedidos.clear()
                await self.confirmar("alterar_composicao", loja="papelaria", codigo=10, componente=11, acao=acao, quantidade=1.5)
                [p] = self.enviados("POST", "PATCH", "DELETE")
                self.assertEqual((p.method, json.loads(p.content) if p.content else None), (metodo, corpo))

    async def test_previa_de_cadastro_mostra_parecidos(self):
        r = await self.chamar("criar_conta_a_pagar", loja="box", campos=CONTA)
        self.assertEqual([c["idcontapagar"] for c in r["antes"]["parecidas"]], [15])

    async def test_ibscbs_recomendado_e_nunca_exigido(self):
        t = await self.listar()
        for nome in ("criar_produto", "alterar_produto"):
            self.assertIn("IBS/CBS", t[nome]["description"])
            self.assertNotIn("margem não se recalcula", t[nome]["description"])
        _, r = await self.confirmar("alterar_produto", loja="box", codigo=10, campos={"cclasstribibscbs": "000001"})
        self.assertNotIsInstance(r, Falha)


if __name__ == "__main__":
    unittest.main()
