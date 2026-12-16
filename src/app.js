const path = require('path');
const express = require('express');
const { pool } = require('./db');

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

function parseTaskId(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'taskflow-api',
    version: process.env.APP_VERSION || 'v1.0.0-dev',
  });
});

app.get('/tasks', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM tasks ORDER BY id DESC');
    return res.status(200).json(result.rows);
  } catch (err) {
    console.error('Error fetching tasks:', err.message);
    return res.status(500).json({ error: 'Database connection error' });
  }
});

app.post('/tasks', async (req, res) => {
  const { title } = req.body || {};

  if (typeof title !== 'string' || title.trim().length === 0) {
    return res.status(400).json({ error: 'Title must be a non-empty string' });
  }

  try {
    const result = await pool.query(
      'INSERT INTO tasks (title) VALUES ($1) RETURNING *',
      [title.trim()]
    );
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error creating task:', err.message);
    return res.status(500).json({ error: 'Database connection error' });
  }
});

app.patch('/tasks/:id', async (req, res) => {
  const id = parseTaskId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  try {
    const result = await pool.query(
      'UPDATE tasks SET completed = NOT completed WHERE id = $1 RETURNING *',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    return res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error('Error updating task:', err.message);
    return res.status(500).json({ error: 'Database connection error' });
  }
});

app.delete('/tasks/:id', async (req, res) => {
  const id = parseTaskId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  try {
    const result = await pool.query(
      'DELETE FROM tasks WHERE id = $1 RETURNING id',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    return res.status(204).send();
  } catch (err) {
    console.error('Error deleting task:', err.message);
    return res.status(500).json({ error: 'Database connection error' });
  }
});

module.exports = app;
