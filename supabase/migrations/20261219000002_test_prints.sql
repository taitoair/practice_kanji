alter table public.test_sessions
  add column if not exists parent_session_id uuid
    references public.test_sessions (id) on delete cascade,
  add column if not exists print_no integer;

alter table public.test_sessions
  drop constraint if exists test_sessions_question_limit;

alter table public.test_sessions
  add constraint test_sessions_question_limit
    check (cardinality(question_ids) <= 5000);

alter table public.test_sessions
  drop constraint if exists test_sessions_print_number;

alter table public.test_sessions
  add constraint test_sessions_print_number check (
    (parent_session_id is null and print_no is null)
    or (parent_session_id is not null and print_no > 0)
  );

create index if not exists test_sessions_parent_print_idx
  on public.test_sessions (parent_session_id, print_no);