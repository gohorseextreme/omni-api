import { Tool } from '@modules/integrations/deepseek/deepseek.service';

export const scheduleConfirmationTool: Tool = {
  type: 'function',
  function: {
    name: 'schedule_confirmation',
    description: 'Confirmar detalhes do agendamento para um cliente',
    parameters: {
      type: 'object',
      properties: {
        service: {
          type: 'string',
          description: 'O serviço a ser agendado, e.g. micropigmentação',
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
      required: ['date', 'time'],
    },
  },
};
