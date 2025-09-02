import { Tool } from '@modules/integrations/deepseek/deepseek.service';

export const rescheduleTool: Tool = {
  type: 'function',
  function: {
    name: 'reschedule',
    description: 'Reschedule um horário para um cliente',
    parameters: {
      type: 'object',
      properties: {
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
