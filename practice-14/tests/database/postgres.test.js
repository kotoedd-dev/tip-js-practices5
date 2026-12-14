import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { request, startServer } from '../support/http.js';
import { createPool } from '../../src/db.js';
import { createPostgresStore } from '../../src/store.js';

test('CRUD работает на отдельной учебной базе PostgreSQL', async () => {
  const connectionString = process.env.DATABASE_URL?.trim();
  assert.ok(connectionString, 'Для test:db требуется локальный DATABASE_URL.');

  const pool = createPool(connectionString);
  const store = createPostgresStore(pool);
  try {
    assert.equal(await store.ping(), true);
    await store.reset();
    assert.equal((await store.listTasks()).length, 12);

    const created = await store.createTask({
      title: 'Проверка качества',
      priority: 'high',
      categoryId: 2,
    });
    assert.ok(created.id > 34);
    assert.deepEqual(await store.getTask(created.id), created);

    const updated = await store.updateTask(created.id, { completed: true });
    assert.equal(updated.completed, true);
    assert.equal(await store.deleteTask(created.id), true);
    assert.equal(await store.getTask(created.id), null);
  } finally {
    try {
      await store.reset();
    } finally {
      await pool.end();
    }
  }
});

test('HTTP POST и PATCH подтверждаются прямым чтением из PostgreSQL', async () => {
  const connectionString = process.env.DATABASE_URL?.trim();
  assert.ok(connectionString, 'Для test:db требуется локальный DATABASE_URL.');
  const pool = createPool(connectionString);
  const store = createPostgresStore(pool);
  let server;

  try {
    await store.reset();
    server = await startServer(createApp({ store }));
    const created = await request(server.origin, '/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'HTTP и PostgreSQL', priority: 'medium', categoryId: 2 }),
    });
    assert.equal(created.response.status, 201);
    const { id } = created.body.data;
    const updated = await request(server.origin, created.response.headers.get('location'), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(updated.response.status, 200);

    const { rows } = await pool.query(
      'SELECT id, title, completed, priority, category_id FROM public.tasks WHERE id = $1',
      [id],
    );
    assert.deepEqual(rows, [
      {
        id,
        title: 'HTTP и PostgreSQL',
        completed: true,
        priority: 'medium',
        category_id: 2,
      },
    ]);
  } finally {
    try {
      await server?.close();
    } finally {
      try {
        await store.reset();
      } finally {
        await pool.end();
      }
    }
  }
});
