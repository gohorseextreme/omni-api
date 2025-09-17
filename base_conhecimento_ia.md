# Base de Conhecimento para IA de Atendimento

Esta base de conhecimento foi desenvolvida para guiar uma Inteligência Artificial no atendimento ao cliente, delineando quais tipos de solicitações podem ser respondidas automaticamente e quais requerem intervenção humana.

## 1. Interações Automatizáveis pela IA

A IA é capaz de lidar com as seguintes categorias de interações de forma autônoma, proporcionando respostas rápidas e eficientes:

### 1.1. Saudações e Despedidas

**Descrição:** Interações iniciais e finais de uma conversa, bem como expressões de cortesia.

**Exemplos de Mensagens:**
- "Bom dia!"
- "Boa tarde, tudo bem?"
- "Obrigado!"
- "Até mais!"

**Ação da IA:** A IA deve responder com saudações e despedidas apropriadas, mantendo um tom amigável e profissional. Pode incluir perguntas abertas para iniciar o atendimento, como "Como posso ajudar hoje?"

### 1.2. Solicitação de Documentos Padronizados

**Descrição:** Pedidos de documentos que podem ser gerados ou acessados automaticamente a partir de um sistema.

**Exemplos de Mensagens:**
- "Preciso da segunda via do meu boleto."
- "Poderia me enviar a nota fiscal referente à compra X?"
- "Gostaria do extrato de pagamentos."

**Ação da IA:** A IA deve identificar o tipo de documento solicitado e, se disponível no sistema, gerar e enviar o documento ao cliente. Caso necessite de informações adicionais (ex: número do pedido, CPF), a IA deve solicitá-las de forma clara.

### 1.3. Dúvidas Frequentes sobre Pagamentos

**Descrição:** Perguntas comuns relacionadas a pagamentos, vencimentos, juros e parcelamentos.

**Exemplos de Mensagens:**
- "Qual a data de vencimento da minha fatura?"
- "Há juros por atraso no pagamento?"
- "Posso parcelar meu débito?"

**Ação da IA:** A IA deve consultar o sistema de pagamentos para fornecer informações precisas sobre vencimentos, valores, juros e opções de parcelamento. Em casos de negociação complexa, a IA deve direcionar para um humano.

### 1.4. Agendamento de Reuniões

**Descrição:** Solicitações para agendar ou reagendar reuniões.

**Exemplos de Mensagens:**
- "Gostaria de agendar uma reunião com o departamento financeiro."
- "Qual a sua disponibilidade para uma conversa na próxima semana?"

**Ação da IA:** A IA deve verificar a disponibilidade em calendários integrados, sugerir horários e, após a confirmação do cliente, agendar a reunião e enviar os convites.

### 1.5. Questões sobre Cadastro e Acesso

**Descrição:** Dúvidas e problemas relacionados a criação de conta, acesso a portais, recuperação de senha e atualização de dados cadastrais.

**Exemplos de Mensagens:**
- "Não consigo acessar meu portal de cliente."
- "Como faço para recuperar minha senha?"
- "Preciso atualizar meu e-mail de cadastro."

**Ação da IA:** A IA deve guiar o cliente através de tutoriais, links de recuperação de senha ou processos de atualização de dados. Em casos de falha na automação, a IA deve oferecer a opção de falar com um atendente.

### 1.6. Informações Básicas da Empresa

**Descrição:** Perguntas sobre dados públicos ou informações gerais da empresa.

**Exemplos de Mensagens:**
- "Qual o CNPJ da empresa?"
- "Onde fica o escritório?"
- "Qual o horário de atendimento?"

**Ação da IA:** A IA deve fornecer as informações solicitadas de forma clara e concisa, baseando-se em um banco de dados de informações da empresa.

## 2. Interações que Requerem Intervenção Humana

As seguintes categorias de interações são complexas ou sensíveis e exigem a empatia, o julgamento e a capacidade de negociação de um atendente humano:

### 2.1. Dúvidas Complexas e Específicas

**Descrição:** Perguntas que demandam interpretação de documentos legais, análise de cenários únicos ou conhecimento aprofundado de políticas e procedimentos.

**Exemplos de Mensagens:**
- "Meu contrato diz X, mas a situação Y aconteceu. Como isso se aplica?"
- "Preciso de uma análise detalhada sobre a minha situação fiscal."

**Ação da IA:** A IA deve identificar a complexidade da pergunta e informar ao cliente que a questão será encaminhada a um especialista, solicitando as informações necessárias para o repasse (ex: nome completo, breve descrição do problema).

### 2.2. Cancelamentos e Negociações

**Descrição:** Solicitações de cancelamento de serviços, produtos ou contratos, bem como negociações de valores ou condições.

**Exemplos de Mensagens:**
- "Gostaria de cancelar minha assinatura."
- "É possível negociar o valor da minha dívida?"

**Ação da IA:** A IA deve reconhecer a intenção de cancelamento ou negociação e informar ao cliente que um atendente entrará em contato para dar prosseguimento à solicitação, explicando os próximos passos.

### 2.3. Problemas Técnicos e Erros Inesperados

**Descrição:** Relatos de falhas no sistema, erros em processos ou dificuldades técnicas que a IA não consegue resolver autonomamente.

**Exemplos de Mensagens:**
- "O sistema está apresentando um erro ao tentar gerar o boleto."
- "Não consigo fazer o upload do documento."

**Ação da IA:** A IA deve coletar o máximo de informações possível sobre o problema (ex: mensagem de erro, print da tela, passos para reproduzir) e encaminhar para a equipe de suporte técnico, informando o cliente sobre o prazo de retorno.

### 2.4. Situações de Conflito ou Insatisfação

**Descrição:** Mensagens que expressam frustração, raiva, insatisfação ou ameaças.

**Exemplos de Mensagens:**
- "Estou muito insatisfeito com o serviço de vocês!"
- "Isso é um absurdo! Quero falar com um supervisor agora!"

**Ação da IA:** A IA deve reconhecer o tom da mensagem e, de forma empática, informar ao cliente que a situação será imediatamente encaminhada a um atendente humano, priorizando o atendimento.

### 2.5. Solicitações que Exigem Análise de Múltiplos Fatores

**Descrição:** Casos que demandam a análise de diversas fontes de informação, histórico do cliente e julgamento humano para uma decisão.

**Exemplos de Mensagens:**
- "Minha situação mudou e preciso reavaliar meu plano de serviços."
- "Com base em todo o histórico, qual a melhor solução para o meu caso?"

**Ação da IA:** A IA deve coletar as informações relevantes e informar ao cliente que a solicitação será analisada por um especialista, que entrará em contato para discutir as opções e soluções personalizadas.


