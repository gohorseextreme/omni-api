import { Tool } from '@modules/integrations/deepseek/deepseek.service';

export const transferToHumanTool: Tool = {
  type: 'function',
  function: {
    name: 'transfer_to_human',
    description: 'Transferir a conversa para um humano',
    parameters: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description: 'O motivo da transferência, e.g. "Não consigo ir"',
        },
      },
      required: ['reason'],
    },
  },
};
