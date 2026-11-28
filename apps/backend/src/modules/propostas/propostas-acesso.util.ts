/**
 * Acesso as respostas do modulo de propostas (Fase 56). Modulo puro, sem Nest nem Prisma.
 * As rotas exigem so a chave interna; a senha do balcao do Athos (senhaBalcao) so sai com chave admin valida.
 */
import { timingSafeEqual } from "crypto";

/**
 * Mesma semantica do AdminAuthGuard: aceita string ou lista de strings (usa o primeiro item), rejeita vazia ou
 * ausente, compara em tempo constante depois de checar tamanho igual. Nunca lanca.
 */
export function chaveAdminValida(
  fornecida: string | string[] | null | undefined,
  esperada: string | null | undefined,
): boolean {
  try {
    const candidata = Array.isArray(fornecida) ? fornecida[0] : fornecida;
    if (typeof candidata !== "string" || candidata.length === 0) return false;
    if (typeof esperada !== "string" || esperada.length === 0) return false;
    const a = Buffer.from(candidata, "utf8");
    const b = Buffer.from(esperada, "utf8");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function ehObjetoSimples(valor: unknown): valor is Record<string, unknown> {
  if (valor === null || typeof valor !== "object") return false;
  const proto = Object.getPrototypeOf(valor);
  return proto === Object.prototype || proto === null;
}

/**
 * Sem admin: devolve uma COPIA em que toda propriedade `senhaBalcao`, em qualquer profundidade de objetos simples
 * e listas, vale null. Date, Buffer, nulos e primitivos passam intactos. Com admin devolve o mesmo valor.
 */
export function ocultarSenhaBalcao<T>(valor: T, ehAdmin: boolean): T {
  if (ehAdmin) return valor;
  return ocultar(valor) as T;
}

function ocultar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ocultar);
  if (ehObjetoSimples(valor)) {
    const copia: Record<string, unknown> = {};
    for (const [chave, v] of Object.entries(valor)) {
      copia[chave] = chave === "senhaBalcao" ? null : ocultar(v);
    }
    return copia;
  }
  return valor;
}
