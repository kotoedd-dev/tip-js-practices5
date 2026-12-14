import { categories as seedCategories, tasks as seedTasks } from './data.js';
import { buildListTasksQuery, buildUpdateTaskQuery, taskColumns } from './query-builders.js';

export function createPostgresStore(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new TypeError('Требуется пул PostgreSQL.');
  }

  return {
    async ping() {
      const result = await pool.query('SELECT 1 AS ok');
      return result.rows[0]?.ok === 1;
    },

    async listCategories() {
      const result = await pool.query('SELECT id, name FROM public.categories ORDER BY id');
      return result.rows;
    },

    async listTasks(filters) {
      const result = await pool.query(buildListTasksQuery(filters));
      return result.rows;
    },

    async getTask(id) {
      const result = await pool.query(`SELECT ${taskColumns} FROM public.tasks WHERE id = $1`, [
        id,
      ]);
      return result.rows[0] ?? null;
    },

    async createTask({ title, priority, categoryId }) {
      const result = await pool.query(
        `INSERT INTO public.tasks (title, priority, category_id)
         VALUES ($1, $2, $3) RETURNING ${taskColumns}`,
        [title, priority, categoryId],
      );
      return result.rows[0];
    },

    async updateTask(id, changes) {
      const result = await pool.query(buildUpdateTaskQuery(id, changes));
      return result.rows[0] ?? null;
    },

    async deleteTask(id) {
      const result = await pool.query('DELETE FROM public.tasks WHERE id = $1', [id]);
      return result.rowCount === 1;
    },

    async reset() {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          'LOCK TABLE public.categories, public.tasks IN SHARE ROW EXCLUSIVE MODE',
        );
        await client.query('DELETE FROM public.tasks');
        await client.query('DELETE FROM public.categories');

        await client.query(
          `INSERT INTO public.categories (id, name)
           SELECT id, name FROM unnest($1::integer[], $2::text[]) AS seed(id, name)`,
          [
            seedCategories.map((category) => category.id),
            seedCategories.map((category) => category.name),
          ],
        );

        await client.query(
          `INSERT INTO public.tasks (id, title, completed, priority, category_id, created_at)
           SELECT id, title, completed, priority, category_id,
                  timestamptz '2026-01-01 09:00:00+00' + make_interval(mins => id)
           FROM unnest($1::integer[], $2::text[], $3::boolean[], $4::text[], $5::integer[])
                AS seed(id, title, completed, priority, category_id)`,
          [
            seedTasks.map((task) => task.id),
            seedTasks.map((task) => task.title),
            seedTasks.map((task) => task.completed),
            seedTasks.map((task) => task.priority),
            seedTasks.map((task) => task.categoryId),
          ],
        );

        await client.query(`SELECT setval(pg_get_serial_sequence('public.categories', 'id'),
          (SELECT max(id) FROM public.categories), true)`);
        await client.query(`SELECT setval(pg_get_serial_sequence('public.tasks', 'id'),
          (SELECT max(id) FROM public.tasks), true)`);
        await client.query('COMMIT');
        return { reset: true, total: seedTasks.length };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
