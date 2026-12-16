jest.mock('../src/db', () => ({
  pool: {
    query: jest.fn(),
  },
  initDb: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/db');

describe('Tasks API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /tasks', () => {
    it('should return 200 and a list of tasks', async () => {
      const mockTasks = [
        { id: 2, title: 'Write tests', completed: false, created_at: '2026-12-16T12:00:00.000Z' },
        { id: 1, title: 'Setup Express', completed: true, created_at: '2026-12-16T11:00:00.000Z' },
      ];
      pool.query.mockResolvedValueOnce({ rows: mockTasks });

      const response = await request(app).get('/tasks');

      expect(response.status).toBe(200);
      expect(response.body).toEqual(mockTasks);
      expect(pool.query).toHaveBeenCalledWith('SELECT * FROM tasks ORDER BY id DESC');
    });
  });

  describe('POST /tasks', () => {
    it('should return 201 and the created task for a valid title', async () => {
      const createdTask = {
        id: 1,
        title: 'Deploy TaskFlow',
        completed: false,
        created_at: '2026-12-16T12:00:00.000Z',
      };
      pool.query.mockResolvedValueOnce({ rows: [createdTask] });

      const response = await request(app)
        .post('/tasks')
        .send({ title: '  Deploy TaskFlow  ' });

      expect(response.status).toBe(201);
      expect(response.body).toEqual(createdTask);
      expect(pool.query).toHaveBeenCalledWith(
        'INSERT INTO tasks (title) VALUES ($1) RETURNING *',
        ['Deploy TaskFlow']
      );
    });

    it('should return 400 when title is empty', async () => {
      const response = await request(app)
        .post('/tasks')
        .send({ title: '   ' });

      expect(response.status).toBe(400);
      expect(pool.query).not.toHaveBeenCalled();
    });

    it('should return 400 when title is missing', async () => {
      const response = await request(app)
        .post('/tasks')
        .send({});

      expect(response.status).toBe(400);
      expect(pool.query).not.toHaveBeenCalled();
    });
  });

  describe('PATCH /tasks/:id', () => {
    it('should return 200 and toggled task when task exists', async () => {
      const updatedTask = {
        id: 1,
        title: 'Deploy TaskFlow',
        completed: true,
        created_at: '2026-12-16T12:00:00.000Z',
      };
      pool.query.mockResolvedValueOnce({ rows: [updatedTask] });

      const response = await request(app).patch('/tasks/1');

      expect(response.status).toBe(200);
      expect(response.body).toEqual(updatedTask);
      expect(pool.query).toHaveBeenCalledWith(
        'UPDATE tasks SET completed = NOT completed WHERE id = $1 RETURNING *',
        [1]
      );
    });

    it('should return 404 for a non-existent task', async () => {
      pool.query.mockResolvedValueOnce({ rows: [] });

      const response = await request(app).patch('/tasks/999');

      expect(response.status).toBe(404);
      expect(pool.query).toHaveBeenCalledWith(
        'UPDATE tasks SET completed = NOT completed WHERE id = $1 RETURNING *',
        [999]
      );
    });
  });

  describe('DELETE /tasks/:id', () => {
    it('should return 204 when task is deleted', async () => {
      pool.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });

      const response = await request(app).delete('/tasks/1');

      expect(response.status).toBe(204);
      expect(pool.query).toHaveBeenCalledWith(
        'DELETE FROM tasks WHERE id = $1 RETURNING id',
        [1]
      );
    });

    it('should return 404 when deleting a non-existent task', async () => {
      pool.query.mockResolvedValueOnce({ rows: [] });

      const response = await request(app).delete('/tasks/999');

      expect(response.status).toBe(404);
    });
  });
});
