/**
 * Limitador de envios em janela deslizante, em memoria (Fase 58, D-25b). Modulo puro, sem Nest nem Prisma.
 * Vale por instancia do processo: a rota e uma protecao contra rajada, nao uma cota contratual.
 */

export interface OpcoesLimitadorEnvio {
  /** Maximo de tentativas aceitas por chave dentro da janela. */
  porChave: number;
  /** Maximo de tentativas aceitas no total dentro da janela. */
  global: number;
  /** Tamanho da janela em milissegundos. */
  janelaMs: number;
}

export interface ResultadoLimitadorEnvio {
  permitido: boolean;
  motivo?: "CHAVE" | "GLOBAL";
}

const PADRAO: OpcoesLimitadorEnvio = { porChave: 3, global: 20, janelaMs: 60_000 };

export class LimitadorEnvio {
  private readonly opcoes: OpcoesLimitadorEnvio;
  private readonly porChave = new Map<string, number[]>();
  private globais: number[] = [];

  constructor(opcoes: Partial<OpcoesLimitadorEnvio> = {}) {
    this.opcoes = { ...PADRAO, ...opcoes };
  }

  /**
   * Registra e aceita a tentativa quando cabe na janela; uma tentativa recusada NAO e registrada (nao estende o
   * bloqueio). Entradas mais antigas que a janela sao descartadas a cada chamada.
   */
  tentar(chave: string, agora: number = Date.now()): ResultadoLimitadorEnvio {
    const corte = agora - this.opcoes.janelaMs;
    this.globais = this.globais.filter((t) => t > corte);
    for (const [k, marcas] of this.porChave) {
      const vivas = marcas.filter((t) => t > corte);
      if (vivas.length === 0) this.porChave.delete(k);
      else this.porChave.set(k, vivas);
    }

    const daChave = this.porChave.get(chave) ?? [];
    if (daChave.length >= this.opcoes.porChave) return { permitido: false, motivo: "CHAVE" };
    if (this.globais.length >= this.opcoes.global) return { permitido: false, motivo: "GLOBAL" };

    daChave.push(agora);
    this.porChave.set(chave, daChave);
    this.globais.push(agora);
    return { permitido: true };
  }
}
