require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '724464',
  database: process.env.DB_NAME || 'todo_app_v2',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function mapRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    category: row.category,
    dueDate: row.due_date ? row.due_date.toISOString().slice(0, 10) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// GET /api/tasks — query: status, priority, category, q, sort, order
app.get('/api/tasks', async (req, res) => {
  try {
    const { status, priority, category, q } = req.query;
    const sort = req.query.sort || 'created_at';
    const order = (req.query.order || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const allowedSort = {
      created_at: 't.created_at',
      updated_at: 't.updated_at',
      due_date: 't.due_date',
      priority: "FIELD(t.priority, 'low', 'medium', 'high')",
      title: 't.title',
    };
    const orderBy = allowedSort[sort] || allowedSort.created_at;

    let sql = 'SELECT * FROM tasks t WHERE 1=1';
    const params = [];

    if (status && ['pending', 'in_progress', 'completed'].includes(status)) {
      sql += ' AND t.status = ?';
      params.push(status);
    }
    if (priority && ['low', 'medium', 'high'].includes(priority)) {
      sql += ' AND t.priority = ?';
      params.push(priority);
    }
    if (category && String(category).trim()) {
      sql += ' AND t.category = ?';
      params.push(String(category).trim());
    }
    if (q && String(q).trim()) {
      sql += ' AND (t.title LIKE ? OR IFNULL(t.description, "") LIKE ?)';
      const like = `%${String(q).trim()}%`;
      params.push(like, like);
    }

    sql += ` ORDER BY ${orderBy} ${order}, t.id DESC`;

    const [rows] = await pool.execute(sql, params);
    res.json(rows.map(mapRow));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load tasks' });
  }
});

// GET /api/stats
app.get('/api/stats', async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        COUNT(*) AS total,
        SUM(status = 'pending') AS pending,
        SUM(status = 'in_progress') AS in_progress,
        SUM(status = 'completed') AS completed,
        SUM(priority = 'high' AND status != 'completed') AS high_open
      FROM tasks
    `);
    const r = rows[0];
    res.json({
      total: Number(r.total) || 0,
      pending: Number(r.pending) || 0,
      inProgress: Number(r.in_progress) || 0,
      completed: Number(r.completed) || 0,
      highPriorityOpen: Number(r.high_open) || 0,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load stats' });
  }
});

// GET /api/categories
app.get('/api/categories', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT DISTINCT category FROM tasks ORDER BY category ASC'
    );
    res.json(rows.map((r) => r.category));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load categories' });
  }
});

// POST /api/tasks
app.post('/api/tasks', async (req, res) => {
  try {
    const { title, description, status, priority, category, dueDate } = req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Title is required' });
    }
    const st = ['pending', 'in_progress', 'completed'].includes(status)
      ? status
      : 'pending';
    const pr = ['low', 'medium', 'high'].includes(priority) ? priority : 'medium';
    const cat = String(category || 'general').trim().slice(0, 64) || 'general';
    const due =
      dueDate && String(dueDate).match(/^\d{4}-\d{2}-\d{2}$/)
        ? dueDate
        : null;

    const [result] = await pool.execute(
      `INSERT INTO tasks (title, description, status, priority, category, due_date)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        String(title).trim().slice(0, 255),
        description != null ? String(description).slice(0, 65535) : null,
        st,
        pr,
        cat,
        due,
      ]
    );
    const [rows] = await pool.execute('SELECT * FROM tasks WHERE id = ?', [
      result.insertId,
    ]);
    res.status(201).json(mapRow(rows[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create task' });
  }
});

// PATCH /api/tasks/:id
app.patch('/api/tasks/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ error: 'Invalid id' });
    }
    const [existing] = await pool.execute('SELECT * FROM tasks WHERE id = ?', [id]);
    if (!existing.length) {
      return res.status(404).json({ error: 'Task not found' });
    }
    const row = existing[0];
    const body = req.body || {};

    const title =
      body.title !== undefined ? String(body.title).trim().slice(0, 255) : row.title;
    if (!title) {
      return res.status(400).json({ error: 'Title cannot be empty' });
    }
    const description =
      body.description !== undefined
        ? body.description === null
          ? null
          : String(body.description).slice(0, 65535)
        : row.description;
    const status =
      body.status !== undefined
        ? ['pending', 'in_progress', 'completed'].includes(body.status)
          ? body.status
          : row.status
        : row.status;
    const priority =
      body.priority !== undefined
        ? ['low', 'medium', 'high'].includes(body.priority)
          ? body.priority
          : row.priority
        : row.priority;
    const category =
      body.category !== undefined
        ? String(body.category).trim().slice(0, 64) || 'general'
        : row.category;
    let due_date = row.due_date;
    if (body.dueDate !== undefined) {
      if (body.dueDate === null || body.dueDate === '') {
        due_date = null;
      } else if (String(body.dueDate).match(/^\d{4}-\d{2}-\d{2}$/)) {
        due_date = body.dueDate;
      }
    }

    await pool.execute(
      `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, category = ?, due_date = ?
       WHERE id = ?`,
      [title, description, status, priority, category, due_date, id]
    );
    const [rows] = await pool.execute('SELECT * FROM tasks WHERE id = ?', [id]);
    res.json(mapRow(rows[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// DELETE /api/tasks/:id
app.delete('/api/tasks/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ error: 'Invalid id' });
    }
    const [result] = await pool.execute('DELETE FROM tasks WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server http://localhost:${PORT}`);
});




// your routes here...

// ✅ add this at the END
process.on('SIGINT', async () => {
  console.log('Closing DB connection...');
  await pool.end();
  process.exit(0);
});