import { Tool } from '@modules/integrations/deepseek/deepseek.service';

export const feedbackTool: Tool = {
  type: 'function',
  function: {
    name: 'feedback',
    description: 'Feedback do cliente sobre o atendimento',
    parameters: {
      type: 'object',
      properties: {
        feedback: {
          type: 'string',
          description:
            'O feedback do cliente, e.g. "Gostei do atendimento, mas o horário não foi o melhor"',
        },
        rating: {
          type: 'number',
          description: 'A nota do cliente, e.g. 5',
          enum: [1, 2, 3, 4, 5],
        },
      },
      required: ['feedback', 'rating'],
    },
  },
};
