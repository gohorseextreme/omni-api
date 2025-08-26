// test/setup.ts

// Setup global test configuration
beforeAll(async () => {
  // Configure environment for tests
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'mysql://test:test@localhost:3306/test_db';
  process.env.JWT_SECRET = 'test-jwt-secret';
  process.env.OPENAI_API_KEY = 'test-openai-key';
  process.env.META_ACCESS_TOKEN = 'test-meta-token';
  process.env.WHATSAPP_API_URL = 'https://api.test.com';
  process.env.WHATSAPP_API_KEY = 'test-api-key';
});

// Clean up after each test
afterEach(() => {
  jest.clearAllMocks();
});

// Clean up after all tests
afterAll(async () => {
  // Cleanup if needed
});
