create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  role text not null default 'student' check (role in ('admin', 'student')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  source_id text,
  reading text not null,
  writing text not null,
  prompt text not null,
  correct_answer text not null,
  hint text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.test_sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  assigned_student uuid not null references public.profiles (id) on delete cascade,
  parent_session_id uuid references public.test_sessions (id) on delete cascade,
  print_no integer,
  question_ids uuid[] not null default '{}'::uuid[],
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint test_sessions_question_limit check (cardinality(question_ids) <= 5000),
  constraint test_sessions_print_number check (
    (parent_session_id is null and print_no is null)
    or (parent_session_id is not null and print_no > 0)
  )
);

create table public.test_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.test_sessions (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  answer_text text,
  is_correct boolean,
  marked_wrong boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint test_results_one_per_question unique (session_id, question_id, student_id)
);

create index test_sessions_assigned_student_idx
  on public.test_sessions (assigned_student);

create index test_sessions_parent_print_idx
  on public.test_sessions (parent_session_id, print_no);

create index test_results_question_student_idx
  on public.test_results (question_id, student_id);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger questions_set_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

create trigger test_sessions_set_updated_at
  before update on public.test_sessions
  for each row execute function public.set_updated_at();

create trigger test_results_set_updated_at
  before update on public.test_results
  for each row execute function public.set_updated_at();

create function public.create_student_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.create_student_profile();

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

alter table public.profiles enable row level security;
alter table public.questions enable row level security;
alter table public.test_sessions enable row level security;
alter table public.test_results enable row level security;

create policy "Users can read their own profile or admins can read all"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Admins or assigned students can read questions"
  on public.questions for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1
      from public.test_sessions
      where assigned_student = (select auth.uid())
        and public.questions.id = any (question_ids)
    )
  );

create policy "Admins or assigned students can read sessions"
  on public.test_sessions for select to authenticated
  using (
    assigned_student = (select auth.uid())
    or (select public.is_admin())
  );

create policy "Students can read their own results and admins can read all"
  on public.test_results for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_admin()));

create policy "Students can save results for assigned questions"
  on public.test_results for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and exists (
      select 1
      from public.test_sessions
      where id = session_id
        and assigned_student = (select auth.uid())
        and question_id = any (question_ids)
    )
  );

create policy "Students can update results for assigned questions"
  on public.test_results for update to authenticated
  using (
    student_id = (select auth.uid())
    and exists (
      select 1
      from public.test_sessions
      where id = session_id
        and assigned_student = (select auth.uid())
        and question_id = any (question_ids)
    )
  )
  with check (
    student_id = (select auth.uid())
    and exists (
      select 1
      from public.test_sessions
      where id = session_id
        and assigned_student = (select auth.uid())
        and question_id = any (question_ids)
    )
  );

revoke all on public.profiles, public.questions, public.test_sessions, public.test_results
  from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select (id, reading, writing, prompt, hint, is_active, created_at, updated_at)
  on public.questions to authenticated;

grant select on public.test_sessions to authenticated;

grant select on public.test_results to authenticated;
grant insert (session_id, question_id, student_id, answer_text, marked_wrong)
  on public.test_results to authenticated;
grant update (answer_text, marked_wrong, updated_at)
  on public.test_results to authenticated;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;