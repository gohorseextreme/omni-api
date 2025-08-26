// Script simples para testar a integração do Google Calendar
// Execute com: node test-calendar.js

const { ClientCalendarManagerService } = require('./dist/modules/clients/services/client-calendar-manager.service');
const { ConfigurationService } = require('./dist/modules/clients/services/configuration.service');

async function testCalendar() {
  console.log('🚀 Iniciando teste do Google Calendar...\n');

  try {
    // Simular a configuração
    const configService = new ConfigurationService();
    const calendarManager = new ClientCalendarManagerService();
    calendarManager.configService = configService;

    const clientId = 'roberta-brito';

    console.log(`📋 Testando cliente: ${clientId}`);

    // Verificar se está pronto
    const isReady = calendarManager.isClientCalendarReady(clientId);
    console.log(`🔍 Calendário pronto: ${isReady}`);

    if (!isReady) {
      // Verificar credenciais
      const validation = configService.validateGoogleCalendarCredentials(clientId);
      console.log(`✅ Credenciais válidas: ${validation.valid}`);

      if (!validation.valid) {
        console.log(`❌ Erros encontrados:`, validation.errors);
      }

      // Tentar obter o serviço e verificar status
      try {
        const calendarService = calendarManager.getClientCalendar(clientId);
        console.log(`🔧 Serviço criado: ${!!calendarService}`);
        console.log(`📊 Status interno: ${calendarService.isReady()}`);
      } catch (error) {
        console.log(`❌ Erro ao criar serviço:`, error.message);
      }
    } else {
      console.log('🎉 Calendário está funcionando!');

      // Testar criação de evento
      try {
        const calendarService = calendarManager.getClientCalendar(clientId);

        const testEvent = {
          summary: 'Teste de Integração - Omni API',
          description: `Teste automático executado em ${new Date().toISOString()}`,
          start: {
            dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // Amanhã
            timeZone: 'America/Sao_Paulo'
          },
          end: {
            dateTime: new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString(), // 1 hora depois
            timeZone: 'America/Sao_Paulo'
          },
          attendees: []
        };

        console.log('📝 Criando evento de teste...');
        const result = await calendarService.createEvent(testEvent);
        console.log(`✅ Evento criado com sucesso: ${result.id}`);

      } catch (eventError) {
        console.log(`❌ Erro ao criar evento:`, eventError.message);
      }
    }

  } catch (error) {
    console.error('💥 Erro geral no teste:', error);
  }
}

// Executar apenas se for chamado diretamente
if (require.main === module) {
  testCalendar().then(() => {
    console.log('\n🏁 Teste finalizado!');
    process.exit(0);
  }).catch((error) => {
    console.error('\n💥 Erro fatal:', error);
    process.exit(1);
  });
}

module.exports = { testCalendar };
