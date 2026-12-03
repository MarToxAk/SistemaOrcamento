"use client";

import { Suspense } from "react";
import PasswordGate from "@/components/password-gate";
import AdminShell from "@/components/admin-shell/admin-shell";
import RecursosBootstrap from "../contas-receber/_shared/recursos-bootstrap";
import NotasEntradaLista from "./notas-entrada-lista";

export default function NotasEntradaPage() {
  return (
    <PasswordGate
      title="Notas de Entrada"
      description="Esta area exibe notas fiscais de fornecedores e servicos contratados. Digite a senha de configuracoes para continuar."
    >
      <RecursosBootstrap />
      <AdminShell
        activeHref="/notas-entrada"
        title="Notas de Entrada"
        subtitle="NFS-e contratadas e NF-e de compra recebidas da Receita"
      >
        <Suspense
          fallback={
            <div className="text-center py-5">
              <div className="spinner-border text-primary" role="status">
                <span className="visually-hidden">Carregando...</span>
              </div>
            </div>
          }
        >
          <NotasEntradaLista />
        </Suspense>
      </AdminShell>
    </PasswordGate>
  );
}
