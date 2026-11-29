/**
 * Vinculo conversa x cliente da proposta (Fase 58, CR-01). Modulo puro, sem Nest nem Prisma.
 * Telefones comparam so por digitos (com ou sem +55, com ou sem o 9o digito); e-mails sem caixa e sem espacos.
 * Nunca registrar estes valores em log: sao dados pessoais.
 */

export interface ContatosCliente {
  telefones: string[];
  emails: string[];
}

const EMAIL_SIMPLES = /^[^\s@]+@[^\s@]+$/;

/** Normaliza para o numero nacional (10 ou 11 digitos); null quando curto demais para identificar alguem. */
export function normalizarTelefone(bruto: unknown): string | null {
  if (typeof bruto !== "string" && typeof bruto !== "number") return null;
  let d = String(bruto).replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length > 11) d = d.slice(-11);
  if (d.length < 10) return null;
  return d;
}

export function normalizarEmail(bruto: unknown): string | null {
  if (typeof bruto !== "string") return null;
  const e = bruto.trim().toLowerCase();
  return EMAIL_SIMPLES.test(e) ? e : null;
}

/** Dois telefones normalizados casam se forem iguais ou se diferirem so pelo 9o digito do celular (DDD + 9 + 8 digitos). */
export function telefonesCasam(a: string, b: string): boolean {
  if (a === b) return true;
  const sem9 = (n: string) => (n.length === 11 && n[2] === "9" ? n.slice(0, 2) + n.slice(3) : n);
  return a.length !== b.length && sem9(a) === sem9(b);
}

function registro(valor: unknown): Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};
}

function coletarTelefones(bruto: unknown, saida: string[]): void {
  if (typeof bruto !== "string" && typeof bruto !== "number") return;
  const texto = String(bruto);
  // Um campo pode guardar mais de um numero ("1333331111 / 13999990000").
  for (const parte of [texto, ...texto.split(/[\/;,]+/)]) {
    const n = normalizarTelefone(parte);
    if (n) saida.push(n);
  }
}

function coletarEmails(bruto: unknown, saida: string[]): void {
  if (typeof bruto !== "string") return;
  for (const parte of bruto.split(/[\s;,]+/)) {
    const e = normalizarEmail(parte);
    if (e) saida.push(e);
  }
}

function coletarDeRegistro(origem: Record<string, unknown>, tel: string[], mail: string[]): void {
  for (const [chave, valor] of Object.entries(origem)) {
    const k = chave.toLowerCase();
    if (/mail/.test(k)) coletarEmails(valor, mail);
    else if (/tel|fone|cel|whats|phone/.test(k)) coletarTelefones(valor, tel);
  }
}

/** Contatos do cliente da proposta: colunas de contato, snapshot do Athos e override digitado. */
export function contatosDaProposta(proposta: {
  contatoTelefone?: unknown;
  contatoEmail?: unknown;
  clienteSnapshot?: unknown;
  clienteOverride?: unknown;
}): ContatosCliente {
  const telefones: string[] = [];
  const emails: string[] = [];
  coletarTelefones(proposta.contatoTelefone, telefones);
  coletarEmails(proposta.contatoEmail, emails);
  coletarDeRegistro(registro(proposta.clienteSnapshot), telefones, emails);
  coletarDeRegistro(registro(proposta.clienteOverride), telefones, emails);
  return { telefones: [...new Set(telefones)], emails: [...new Set(emails)] };
}

/** Contatos do remetente da conversa do Chatwoot (meta.sender): telefone, e-mail e identifier (e-mail ou numero). */
export function contatosDaConversa(conversa: unknown): ContatosCliente {
  const sender = registro(registro(registro(conversa).meta).sender);
  const telefones: string[] = [];
  const emails: string[] = [];
  coletarTelefones(sender.phone_number, telefones);
  coletarEmails(sender.email, emails);
  const identifier = sender.identifier;
  if (typeof identifier === "string") {
    // WhatsApp: "5513999990000@s.whatsapp.net" ou so os digitos; senao tenta como e-mail.
    const antes = identifier.split("@")[0];
    if (/^\+?\d{10,15}$/.test(antes)) coletarTelefones(antes, telefones);
    else coletarEmails(identifier, emails);
  }
  return { telefones: [...new Set(telefones)], emails: [...new Set(emails)] };
}

/** Verdadeiro quando ao menos um telefone ou e-mail da conversa e do cliente da proposta. */
export function conversaEhDoCliente(cliente: ContatosCliente, conversa: ContatosCliente): boolean {
  if (conversa.emails.some((e) => cliente.emails.includes(e))) return true;
  return conversa.telefones.some((t) => cliente.telefones.some((c) => telefonesCasam(t, c)));
}
