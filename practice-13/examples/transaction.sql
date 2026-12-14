-- Демонстрация на отдельной учебной базе. Первая запись меняется только внутри транзакции.
SELECT completed AS before_status FROM public.tasks WHERE id = 4 \gset
SELECT 'до транзакции' AS stage, id, completed FROM public.tasks WHERE id = 4;

BEGIN;
UPDATE public.tasks SET completed = NOT completed WHERE id = 4;
SELECT 'внутри транзакции' AS stage, id, completed FROM public.tasks WHERE id = 4;

-- Категория -1 не существует. После ошибки COMMIT возвращает ROLLBACK.
\set ON_ERROR_STOP off
INSERT INTO public.tasks (id, title, priority, category_id)
VALUES (1000, 'Проверка отката', 'high', -1);
COMMIT;
\set ON_ERROR_STOP on

SELECT 'после отката' AS stage, id, completed FROM public.tasks WHERE id = 4;
SELECT completed = :'before_status'::boolean AS unchanged
FROM public.tasks WHERE id = 4 \gset
\if :unchanged
  \echo 'Проверка пройдена: первое изменение не сохранилось.'
\else
  DO $$ BEGIN RAISE EXCEPTION 'Исходный статус не восстановлен'; END $$;
\endif
