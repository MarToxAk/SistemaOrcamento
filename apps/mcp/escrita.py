"""Toda alteracao passa por aqui: previa, codigo de uso unico, registro do valor anterior e uma unica gravacao."""
import hashlib
import json
import os
import secrets
import threading
import time
from collections.abc import Callable

from autenticacao import usuario_atual
from lojas import Api, ErroApi, limpar

VALIDADE_MIN = 10


class EscritaRecusada(Exception):
    """Nada foi alterado."""


class ResultadoDesconhecido(Exception):
    """A gravacao foi enviada uma vez e nao se sabe se valeu."""


def _resumo(*partes) -> str:
    return hashlib.sha256(json.dumps(partes, sort_keys=True, ensure_ascii=False, default=str).encode()).hexdigest()


class Escritas:
    def __init__(self, api: Api, registro: str, relogio: Callable[[], float] = time.monotonic):
        self._api, self._registro, self._relogio = api, registro, relogio
        self._codigos: dict[str, tuple[float, str, str]] = {}
        self._trava = threading.Lock()

    def executar(self, loja: str, ferramenta: str, argumentos: dict, *, ler: Callable[[], tuple[str, object]],
                 depois: Callable[[object], object], gravar: Callable[[], object],
                 resultado: Callable[[object, object], dict], confirmacao: str) -> dict:
        """ler devolve (alvo, valores atuais). Sem confirmacao so le e devolve a previa com o codigo."""
        usuario = usuario_atual()
        pedido = _resumo(usuario, loja, ferramenta, argumentos)
        if not confirmacao:
            alvo, antes = ler()
            return self._api.marcar(loja, {
                "previa": True, "ferramenta": ferramenta, "alvo": alvo, "antes": antes, "depois": depois(antes),
                "confirmacao": self._emitir(pedido, _resumo(alvo, antes)), "validade_minutos": VALIDADE_MIN,
                "aviso": "Nada foi alterado. Mostre à pessoa o nome da loja, o antes e o depois. Só chame de novo, com os "
                         "mesmos argumentos e esta confirmacao, depois que ela concordar."})

        nome = self._api.lojas[loja].nome
        estado = self._usar(confirmacao, pedido)
        alvo, antes = ler()
        if _resumo(alvo, antes) != estado:
            raise EscritaRecusada(f"{nome}: nada foi alterado. Os valores atuais mudaram desde a prévia; faça uma prévia nova.")

        ident = secrets.token_hex(8)
        try:
            self._anotar({"id": ident, "usuario": usuario, "loja": loja, "operacao": ferramenta, "alvo": alvo,
                          "antes": antes, "enviado": argumentos})
        except OSError:
            raise EscritaRecusada(f"{nome}: nada foi alterado, porque não consegui gravar o registro de alterações.") from None
        try:
            resposta = gravar()
        except Exception as e:
            self._falha(ident, nome, e)
        avisos = self._desfecho(ident, "ok", json.dumps(resposta, ensure_ascii=False, default=str))
        try:
            corpo = resultado(antes, resposta)
        except Exception:
            corpo = {"antes": antes}
            avisos.append("A alteração foi feita, mas não consegui reler o resultado. Leia o estado atual antes de qualquer outra mudança.")
        return self._api.marcar(loja, {**corpo, **({"aviso": " ".join(avisos)} if avisos else {})})

    def _falha(self, ident: str, nome: str, e: Exception):
        # 4xx: a loja recusou, nada gravado. 408 e todo o resto: nao se sabe.
        if isinstance(e, ErroApi) and e.status is not None and 400 <= e.status < 500 and e.status != 408:
            self._desfecho(ident, "erro", str(e))
            raise EscritaRecusada(f"Alteração recusada, nada foi gravado. {e}") from None
        detalhe = str(e) if isinstance(e, ErroApi) else type(e).__name__
        self._desfecho(ident, "desconhecido", detalhe)
        raise ResultadoDesconhecido(
            f"{nome}: resultado desconhecido. O pedido foi enviado uma vez e pode ou não ter sido gravado. Não repita: "
            f"leia o estado atual primeiro e conte à pessoa o que encontrou. Detalhe: {detalhe}") from None

    def _emitir(self, pedido: str, estado: str) -> str:
        codigo = secrets.token_urlsafe(16)
        agora = self._relogio()
        with self._trava:
            self._codigos = {c: v for c, v in self._codigos.items() if v[0] > agora}
            self._codigos[codigo] = (agora + VALIDADE_MIN * 60, pedido, estado)
        return codigo

    def _usar(self, codigo: str, pedido: str) -> str:
        """Gasta o codigo em qualquer tentativa, certa ou errada."""
        with self._trava:
            vale, para, estado = self._codigos.pop(codigo, (0.0, "", ""))
        if vale <= self._relogio() or para != pedido:
            raise EscritaRecusada("Nada foi alterado. A confirmacao não vale: já foi usada, venceu ou é de outro pedido, "
                                  "outra loja ou outra pessoa. Faça uma prévia nova.")
        return estado

    def _anotar(self, linha: dict) -> None:
        texto = json.dumps({"quando": time.strftime("%Y-%m-%dT%H:%M:%S%z"), **linha}, ensure_ascii=False, default=str) + "\n"
        with self._trava, os.fdopen(os.open(self._registro, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600), "w", encoding="utf-8") as f:
            f.write(texto)
            f.flush()
            os.fsync(f.fileno())

    def _desfecho(self, ident: str, resultado: str, detalhe: str) -> list[str]:
        try:
            self._anotar({"id": ident, "resultado": resultado, "detalhe": limpar(detalhe)})
            return []
        except OSError:
            return ["Não consegui anotar o desfecho no registro de alterações: avise quem cuida do servidor."]
