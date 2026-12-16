const request = require('supertest');
const app = require('../src/app');

describe('GET /health', () => {
  it('should return 200 and service status', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'taskflow-api',
    });
    expect(typeof response.body.version).toBe('string');
  });
});
