# Configuração do Google Calendar por Cliente

Este documento explica como configurar a integração do Google Calendar para cada cliente específico usando credenciais individuais.

## Visão Geral

Cada cliente agora pode ter suas próprias credenciais do Google Calendar configuradas no `manifest.json`, permitindo:

- ✅ Calendários separados por cliente
- ✅ Credenciais independentes
- ✅ Configurações específicas (timezone, duração padrão, etc.)
- ✅ Melhor isolamento e segurança

## Estrutura das Credenciais

As credenciais são configuradas na seção `integrations.google_calendar` do manifest de cada cliente:

```json
{
  "integrations": {
    "google_calendar": {
      "enabled": true,
      "credentials": {
        "client_id": "SEU_CLIENT_ID_AQUI",
        "client_secret": "SEU_CLIENT_SECRET_AQUI",
        "redirect_uri": "https://omni-api.com/auth/google-calendar/callback",
        "refresh_token": "SEU_REFRESH_TOKEN_AQUI",
        "calendar_id": "primary"
      },
      "settings": {
        "timezone": "America/Sao_Paulo",
        "default_duration_minutes": 60,
        "allow_double_booking": false,
        "working_hours": {
          "start": "09:00",
          "end": "18:00"
        },
        "working_days": ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
      }
    }
  }
}
```

## Como Obter as Credenciais

### 1. Criar um Projeto no Google Cloud Console

1. Acesse [Google Cloud Console](https://console.cloud.google.com/)
2. Crie um novo projeto ou selecione um existente
3. Habilite a API do Google Calendar:
   - Navegue para "APIs e Serviços" > "Biblioteca"
   - Procure por "Google Calendar API"
   - Clique em "Habilitar"

### 2. Criar Credenciais OAuth 2.0

1. Vá para "APIs e Serviços" > "Credenciais"
2. Clique em "Criar Credenciais" > "ID do cliente OAuth"
3. Configure:
   - **Tipo de aplicativo**: Aplicativo Web
   - **Nome**: Nome do seu cliente (ex: "Salão Roberta Brito")
   - **URIs de redirecionamento autorizadas**: `https://omni-api.com/auth/google-calendar/callback`
4. Anote o **Client ID** e **Client Secret**

### 3. Obter Refresh Token

Para obter o refresh token, você precisa:

1. **Usar o endpoint de autorização:**
   ```
   GET /clients/calendar/{clientId}/auth-url
   ```

2. **Acessar a URL retornada** e autorizar o aplicativo

3. **Trocar o código por tokens:**
   ```
   POST /clients/calendar/{clientId}/exchange-code
   {
     "code": "CÓDIGO_RECEBIDO_DO_GOOGLE"
   }
   ```

## Configuração por Cliente

### Cliente: Roberta Brito (roberta-brito)

```json
{
  "client_id": "SEU_CLIENT_ID_ROBERTA",
  "client_secret": "SEU_CLIENT_SECRET_ROBERTA",
  "redirect_uri": "https://omni-api.com/auth/google-calendar/callback",
  "refresh_token": "REFRESH_TOKEN_ROBERTA",
  "calendar_id": "primary"
}
```

### Cliente: Bela Vista Spa (bela-vista-spa)

```json
{
  "client_id": "SEU_CLIENT_ID_SPA",
  "client_secret": "SEU_CLIENT_SECRET_SPA",
  "redirect_uri": "https://omni-api.com/auth/google-calendar/callback",
  "refresh_token": "REFRESH_TOKEN_SPA",
  "calendar_id": "primary"
}
```

## Endpoints de Gerenciamento

### Status do Calendário
```
GET /clients/calendar/{clientId}/status
```

### Estatísticas Gerais
```
GET /clients/calendar/stats
```

### Validar Todas as Configurações
```
GET /clients/calendar/validate/all
```

### URL de Autorização
```
GET /clients/calendar/{clientId}/auth-url
```

### Trocar Código por Tokens
```
POST /clients/calendar/{clientId}/exchange-code
{
  "code": "AUTHORIZATION_CODE"
}
```

### Criar Evento
```
POST /clients/calendar/{clientId}/events
{
  "summary": "Corte de Cabelo - João Silva",
  "description": "Agendamento via chatbot",
  "start": {
    "dateTime": "2024-01-15T10:00:00",
    "timeZone": "America/Sao_Paulo"
  },
  "end": {
    "dateTime": "2024-01-15T11:00:00",
    "timeZone": "America/Sao_Paulo"
  }
}
```

### Listar Eventos
```
GET /clients/calendar/{clientId}/events
```

## Funcionalidades Implementadas

- ✅ **Isolamento por cliente**: Cada cliente tem seu próprio calendário
- ✅ **Validação de credenciais**: Verificação automática de configurações
- ✅ **Gestão de autenticação**: Fluxo OAuth2 completo por cliente
- ✅ **Criação de eventos**: Agendamentos automáticos no calendário correto
- ✅ **Listagem de eventos**: Consulta de disponibilidade
- ✅ **Tratamento de erros**: Logs detalhados e fallbacks graciosos
- ✅ **Configurações flexíveis**: Duração padrão, timezone, etc.

## Troubleshooting

### Erro: "Credenciais não configuradas"
- Verifique se o `client_id` e `client_secret` estão corretos no manifest.json
- Certifique-se de que a integração está habilitada (`enabled: true`)

### Erro: "Refresh token não disponível"
- Execute o fluxo de autorização OAuth2 para obter o refresh token
- Use os endpoints `/auth-url` e `/exchange-code`

### Erro: "Calendário não está pronto"
- Verifique se o refresh token é válido
- Tente recarregar a configuração: `POST /clients/calendar/{clientId}/reload`

### Agendamento Local (Fallback)
Se o Google Calendar não estiver disponível, o sistema ainda funcionará localmente, apenas sem sincronização com o calendário externo.

## Segurança

- ✅ **Credenciais separadas**: Cada cliente tem suas próprias credenciais
- ✅ **Refresh tokens criptografados**: Tokens são armazenados de forma segura
- ✅ **Escopo limitado**: Apenas permissões necessárias para calendário
- ✅ **Validação rigorosa**: Todas as credenciais são validadas antes do uso

## Próximos Passos

1. Configure as credenciais no manifest.json
2. Teste a integração com um cliente
3. Implemente verificação de disponibilidade em tempo real
4. Adicione notificações automáticas aos clientes
5. Implemente sincronização bidirecional (se necessário)
