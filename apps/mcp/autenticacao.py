"""Entrada por OAuth: este servidor so confere tokens de um provedor externo (qualquer um, pelo ambiente)."""
from collections.abc import Mapping
from urllib.parse import urlsplit

import anyio
import jwt
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import AccessToken, TokenVerifier
from mcp.server.auth.settings import AuthSettings

from lojas import ErroConfiguracao, exigir, exigir_https

# So assinatura com chave publica: segredo compartilhado (HS*) e "none" nunca valem.
ALGORITMOS = ["RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "ES512", "EdDSA"]
FOLGA_RELOGIO = 10


def separar(valor: str) -> list[str]:
    return [p for p in valor.replace(",", " ").split() if p]


class Verificador(TokenVerifier):
    def __init__(self, chaves, emissor: str, publico: str, usuarios: list[str], campo: str):
        self._chaves, self._emissor, self._publico, self._campo = chaves, emissor, publico, campo
        self._usuarios = {self._normal(u) for u in usuarios}

    def _normal(self, usuario: str) -> str:
        return usuario.casefold() if self._campo == "email" else usuario

    async def verify_token(self, token: str) -> AccessToken | None:
        # A busca das chaves do provedor e bloqueante
        return await anyio.to_thread.run_sync(self._conferir, token)

    def _conferir(self, token: str) -> AccessToken | None:
        try:
            dados = jwt.decode(
                token, self._chaves.get_signing_key_from_jwt(token), algorithms=ALGORITMOS, audience=self._publico,
                issuer=self._emissor, leeway=FOLGA_RELOGIO, options={"require": ["exp", "iss", "aud"]})
        except (jwt.PyJWTError, ValueError, TypeError, OSError):
            return None
        usuario = dados.get(self._campo)
        if not isinstance(usuario, str) or not usuario or self._normal(usuario) not in self._usuarios:
            return None
        if self._campo == "email" and dados.get("email_verified") is not True:
            return None
        escopos = dados.get("scope", dados.get("scp", []))
        return AccessToken(
            token=token, client_id=str(dados.get("azp") or dados.get("client_id") or "desconhecido"),
            scopes=escopos.split() if isinstance(escopos, str) else [str(e) for e in escopos or []],
            expires_at=int(dados["exp"]), resource=self._publico, subject=self._normal(usuario), claims={"iss": dados["iss"]})


def montar(env: Mapping[str, str], chaves=None) -> tuple[Verificador, AuthSettings, str]:
    """Verificador, ajustes de OAuth do MCP e o caminho publico do servidor."""
    publico = exigir_https(env, "MCP_ENDERECO_PUBLICO")
    caminho = urlsplit(publico).path
    if caminho in ("", "/") or caminho.endswith("/"):
        raise ErroConfiguracao("MCP_ENDERECO_PUBLICO precisa ter um caminho sem barra no fim, por exemplo .../mcp")
    emissor = exigir(env, "MCP_EMISSOR")
    exigir_https(env, "MCP_EMISSOR")
    jwks = exigir_https(env, "MCP_JWKS_URL")
    verificador = Verificador(
        chaves or jwt.PyJWKClient(jwks, timeout=10), emissor, publico,
        separar(env.get("MCP_USUARIOS_PERMITIDOS", "")), env.get("MCP_CLAIM_USUARIO", "").strip() or "sub")
    ajustes = AuthSettings(issuer_url=emissor, resource_server_url=publico, validate_token_resource=True,
                           required_scopes=separar(env.get("MCP_ESCOPOS", "")) or None)
    return verificador, ajustes, caminho


def usuario_atual() -> str:
    token = get_access_token()
    if token is None or not token.subject:
        raise PermissionError("acesso recusado: entre de novo no conector")
    return token.subject
