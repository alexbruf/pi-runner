create table if not exists orgs (
  id         text primary key,
  slug       text not null unique,
  name       text not null,
  created_at integer not null
);

create table if not exists apps (
  id            text primary key,
  org_id        text not null references orgs(id),
  slug          text not null,
  name          text not null,
  description   text,
  system_prompt text,
  model         text,
  status        text not null default 'active',
  created_at    integer not null,
  updated_at    integer not null,
  unique(org_id, slug)
);

create table if not exists app_skills (
  id          text primary key,
  app_id      text not null references apps(id),
  slug        text not null,
  label       text not null,
  description text,
  enabled     integer not null default 1,
  sort_order  integer not null default 0,
  created_at  integer not null,
  unique(app_id, slug)
);

create table if not exists chats (
  id          text primary key,
  org_id      text not null references orgs(id),
  app_id      text not null references apps(id),
  created_by  text not null,
  title       text,
  status      text not null default 'active',
  sandbox_id  text,
  created_at  integer not null,
  updated_at  integer not null
);

create table if not exists messages (
  id         text primary key,
  chat_id    text not null references chats(id),
  role       text not null,
  content    text not null,
  created_at integer not null
);

create table if not exists chat_skill_calls (
  id          text primary key,
  chat_id     text not null references chats(id),
  message_id  text references messages(id),
  skill_slug  text not null,
  input       text,
  output      text,
  duration_ms integer,
  created_at  integer not null
);

create index if not exists idx_messages_chat_id on messages(chat_id, created_at);
create index if not exists idx_chats_app_id on chats(app_id);
create index if not exists idx_chat_skill_calls_chat_id on chat_skill_calls(chat_id);

create table if not exists users (
  id         text primary key,
  org_id     text not null references orgs(id),
  email      text not null unique,
  name       text,
  role       text not null default 'member',
  created_at integer not null
);
