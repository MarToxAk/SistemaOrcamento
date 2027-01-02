import { Global, Module } from "@nestjs/common";

import { AdminAuthGuard } from "./admin-auth.guard";
import { CalculadoraAppAuthGuard } from "./calculadora-app-auth.guard";
import { EfiWebhookGuard } from "./efi-webhook.guard";
import { InternalAuthGuard } from "./internal-auth.guard";

@Global()
@Module({
  providers: [InternalAuthGuard, EfiWebhookGuard, AdminAuthGuard, CalculadoraAppAuthGuard],
  exports: [InternalAuthGuard, EfiWebhookGuard, AdminAuthGuard, CalculadoraAppAuthGuard],
})
export class SecurityModule {}
