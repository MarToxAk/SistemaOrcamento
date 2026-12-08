import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";

import { normalizarTelefone } from "../../pesquisa/pesquisa-regras";

/**
 * Fase 61 (plano 61-03, D-16): localiza ou cria o contato do fornecedor e uma conversa aberta na caixa
 * DEDICADA de cotacao. Este servico nunca envia mensagem: texto e anexo continuam em ChatwootService
 * (sendOutgoingMessage / sendAttachment), compostos pelo plano 61-13.
 *
 * O comportamento exato do source_id da ponte WhatsApp (Channel::Api) e confirmado manualmente no
 * plano 61-16 (suposicao A1 da pesquisa). Nenhuma mensagem de erro nem log contem telefone, nome ou token.
 */

export type ChatwootSaidaCodigo =
  | "CHATWOOT_NAO_CONFIGURADO"
  | "TELEFONE_INVALIDO"
  | "CONTATO_FALHA"
  | "CONVERSA_FALHA";

export class ChatwootSaidaError extends Error {
  constructor(
    public readonly codigo: ChatwootSaidaCodigo,
    message: string,
  ) {
    super(message);
    this.name = "ChatwootSaidaError";
  }
}

export interface GarantirConversaInput {
  inboxId: number;
  nome: string;
  telefone: string;
}

export interface GarantirConversaResultado {
  conversationId: number;
  contactId: number;
  criouContato: boolean;
  criouConversa: boolean;
}

interface ContatoChatwoot {
  id: number;
  phone_number?: string | null;
  contact_inboxes?: Array<{ source_id?: string | null; inbox?: { id?: number } | null }> | null;
}

interface ConversaChatwoot {
  id: number;
  inbox_id?: number;
  status?: string;
  created_at?: number;
}

const TIMEOUT_MS = 10_000;
const NOME_MAX = 100;
const STATUS_REUTILIZAVEIS = ["open", "pending", "snoozed"];

@Injectable()
export class ChatwootContatosService {
  private readonly logger = new Logger(ChatwootContatosService.name);

  constructor(private readonly config: ConfigService) {}

  async garantirConversa(input: GarantirConversaInput): Promise<GarantirConversaResultado> {
    const telefone = normalizarTelefone(input.telefone);
    if (!telefone) {
      throw new ChatwootSaidaError("TELEFONE_INVALIDO", "Telefone do fornecedor invalido para o WhatsApp.");
    }

    const baseUrl = this.config.get<string>("CHATWOOT_BASE_URL");
    const accountId = this.config.get<string>("CHATWOOT_ACCOUNT_ID");
    const token = this.config.get<string>("CHATWOOT_API_TOKEN");
    if (!baseUrl || !accountId || !token) {
      throw new ChatwootSaidaError("CHATWOOT_NAO_CONFIGURADO", "Chatwoot nao configurado para esta loja.");
    }

    const base = `${baseUrl.replace(/\/+$/, "")}/api/v1/accounts/${accountId}`;
    const opts = { headers: { api_access_token: token }, timeout: TIMEOUT_MS };
    const nome = (input.nome ?? "").trim().slice(0, NOME_MAX) || "Fornecedor";
    const { inboxId } = input;

    // 1) contato + source_id da caixa
    let contato: ContatoChatwoot;
    let sourceId: string;
    let criouContato = false;

    const existente = await this.buscarContato(base, opts, telefone);
    if (existente) {
      contato = existente;
      const vinculo = (existente.contact_inboxes ?? []).find((ci) => ci?.inbox?.id === inboxId && ci?.source_id);
      if (vinculo?.source_id) {
        sourceId = vinculo.source_id;
      } else {
        sourceId = await this.criarVinculoCaixa(base, opts, existente.id, inboxId);
      }
    } else {
      const criado = await this.criarContato(base, opts, { inboxId, nome, telefone });
      if (criado.contato) {
        contato = criado.contato;
        criouContato = true;
        sourceId = criado.sourceId ?? (await this.criarVinculoCaixa(base, opts, contato.id, inboxId));
      } else {
        // 422: telefone ja existia (corrida ou busca que nao achou); uma nova busca resolve
        const reachado = await this.buscarContato(base, opts, telefone);
        if (!reachado) {
          throw new ChatwootSaidaError("CONTATO_FALHA", "Nao foi possivel localizar nem criar o contato no Chatwoot.");
        }
        contato = reachado;
        const vinculo = (reachado.contact_inboxes ?? []).find((ci) => ci?.inbox?.id === inboxId && ci?.source_id);
        sourceId = vinculo?.source_id ?? (await this.criarVinculoCaixa(base, opts, reachado.id, inboxId));
      }
    }

    // 2) conversa aberta na caixa dedicada
    const conversas = await this.listarConversas(base, opts, contato.id);
    const reutilizavel = conversas
      .filter((c) => c.inbox_id === inboxId && STATUS_REUTILIZAVEIS.includes(String(c.status)))
      .sort((a, b) => (b.created_at ?? 0) - (a.created_at ?? 0) || b.id - a.id)[0];
    if (reutilizavel) {
      return { conversationId: reutilizavel.id, contactId: contato.id, criouContato, criouConversa: false };
    }

    const novaId = await this.criarConversa(base, opts, { sourceId, inboxId, contactId: contato.id });
    return { conversationId: novaId, contactId: contato.id, criouContato, criouConversa: true };
  }

  private async buscarContato(
    base: string,
    opts: { headers: Record<string, string>; timeout: number },
    telefone: string,
  ): Promise<ContatoChatwoot | null> {
    try {
      const resp = await axios.get(`${base}/contacts/search`, { ...opts, params: { q: telefone } });
      const lista: ContatoChatwoot[] = Array.isArray(resp?.data?.payload) ? resp.data.payload : [];
      // somente igualdade exata de digitos: numero parcial ou diferente nunca e aceito (T-61-13)
      return lista.find((c) => (c?.phone_number ?? "").replace(/\D/g, "") === telefone) ?? null;
    } catch (err) {
      this.registrarFalha("buscar contato", err);
      throw new ChatwootSaidaError("CONTATO_FALHA", "Falha ao buscar o contato no Chatwoot.");
    }
  }

  private async criarContato(
    base: string,
    opts: { headers: Record<string, string>; timeout: number },
    dados: { inboxId: number; nome: string; telefone: string },
  ): Promise<{ contato: ContatoChatwoot | null; sourceId: string | null }> {
    try {
      const resp = await axios.post(
        `${base}/contacts`,
        { inbox_id: dados.inboxId, name: dados.nome, phone_number: `+${dados.telefone}` },
        opts,
      );
      const payload = resp?.data?.payload ?? resp?.data ?? {};
      const contato: ContatoChatwoot | undefined = payload.contact ?? (payload.id ? payload : undefined);
      if (!contato?.id) {
        throw new ChatwootSaidaError("CONTATO_FALHA", "Resposta inesperada do Chatwoot ao criar o contato.");
      }
      const sourceId: string | null = payload.contact_inbox?.source_id ?? null;
      return { contato, sourceId };
    } catch (err) {
      if (err instanceof ChatwootSaidaError) throw err;
      if (this.statusHttp(err) === 422) return { contato: null, sourceId: null };
      this.registrarFalha("criar contato", err);
      throw new ChatwootSaidaError("CONTATO_FALHA", "Falha ao criar o contato no Chatwoot.");
    }
  }

  private async criarVinculoCaixa(
    base: string,
    opts: { headers: Record<string, string>; timeout: number },
    contactId: number,
    inboxId: number,
  ): Promise<string> {
    try {
      const resp = await axios.post(`${base}/contacts/${contactId}/contact_inboxes`, { inbox_id: inboxId }, opts);
      const sourceId: string | undefined = resp?.data?.source_id ?? resp?.data?.payload?.source_id;
      if (!sourceId) {
        throw new ChatwootSaidaError("CONTATO_FALHA", "Resposta inesperada do Chatwoot ao vincular o contato a caixa.");
      }
      return sourceId;
    } catch (err) {
      if (err instanceof ChatwootSaidaError) throw err;
      this.registrarFalha("vincular contato a caixa", err);
      throw new ChatwootSaidaError("CONTATO_FALHA", "Falha ao vincular o contato a caixa de cotacao.");
    }
  }

  private async listarConversas(
    base: string,
    opts: { headers: Record<string, string>; timeout: number },
    contactId: number,
  ): Promise<ConversaChatwoot[]> {
    try {
      const resp = await axios.get(`${base}/contacts/${contactId}/conversations`, opts);
      return Array.isArray(resp?.data?.payload) ? resp.data.payload : [];
    } catch (err) {
      this.registrarFalha("listar conversas", err);
      throw new ChatwootSaidaError("CONVERSA_FALHA", "Falha ao listar as conversas do contato no Chatwoot.");
    }
  }

  private async criarConversa(
    base: string,
    opts: { headers: Record<string, string>; timeout: number },
    dados: { sourceId: string; inboxId: number; contactId: number },
  ): Promise<number> {
    try {
      const resp = await axios.post(
        `${base}/conversations`,
        { source_id: dados.sourceId, inbox_id: dados.inboxId, contact_id: dados.contactId },
        opts,
      );
      const id = resp?.data?.id;
      if (typeof id !== "number") {
        throw new ChatwootSaidaError("CONVERSA_FALHA", "Resposta inesperada do Chatwoot ao criar a conversa.");
      }
      return id;
    } catch (err) {
      if (err instanceof ChatwootSaidaError) throw err;
      this.registrarFalha("criar conversa", err);
      throw new ChatwootSaidaError("CONVERSA_FALHA", "Falha ao criar a conversa no Chatwoot.");
    }
  }

  private statusHttp(err: unknown): number | undefined {
    const status = (err as { response?: { status?: unknown } } | null)?.response?.status;
    return typeof status === "number" ? status : undefined;
  }

  /** Registra somente a etapa e o status HTTP: nunca telefone, nome, url ou token. */
  private registrarFalha(etapa: string, err: unknown): void {
    const status = this.statusHttp(err);
    this.logger.warn(`Chatwoot cotacao: falha ao ${etapa}${status ? ` (HTTP ${status})` : ""}`);
  }
}
