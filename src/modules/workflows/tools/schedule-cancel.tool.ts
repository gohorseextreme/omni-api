import { Tool } from '@modules/integrations/deepseek/deepseek.service';

export const scheduleCancelTool: Tool = {
  type: 'function',
  function: {
    name: 'schedule_cancel',
    description: 'Cancelar um agendamento para um cliente',
    parameters: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description: 'O motivo do cancelamento, e.g. "Não consigo ir"',
        },
        date: {
          type: 'string',
          description: 'A data do agendamento, e.g. 2025-09-01',
        },
        time: {
          type: 'string',
          description: 'O horário do agendamento, e.g. 14:00',
        },
      },
      required: ['reason', 'date', 'time'],
    },
  },
};
