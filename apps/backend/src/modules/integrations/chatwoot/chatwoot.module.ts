import { Module } from "@nestjs/common";

import { ChatwootAutomationController } from "./chatwoot-automation.controller";
import { ChatwootAutomationService } from "./chatwoot-automation.service";
import { ChatwootContatosService } from "./chatwoot-contatos.service";
import { ChatwootController } from "./chatwoot.controller";
import { ChatwootService } from "./chatwoot.service";

@Module({
  controllers: [ChatwootController, ChatwootAutomationController],
  providers: [ChatwootService, ChatwootAutomationService, ChatwootContatosService],
  exports: [ChatwootService, ChatwootAutomationService, ChatwootContatosService],
})
export class ChatwootModule {}
