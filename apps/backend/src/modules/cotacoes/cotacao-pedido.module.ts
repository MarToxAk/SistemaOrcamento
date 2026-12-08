import { Module } from "@nestjs/common";

/**
 * Modulo reservado (Fase 61): pedidos de compra. Dono: plano 61-10 (estendido pelo plano 61-19), que adiciona
 * aqui `imports: [CotacoesModule]`, controllers e providers. Fica vazio no plano 61-17 para que planos da
 * mesma onda editem cada um apenas o seu arquivo de modulo. CotacoesModule nunca importa este modulo (sem ciclo).
 */
@Module({ imports: [], controllers: [], providers: [] })
export class CotacaoPedidoModule {}
