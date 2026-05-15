# Supabase Setup

Este projeto usa Supabase Auth e a tabela `public.trading_logs` para sincronizar o histórico quando há usuário logado. Sem login, o aplicativo continua funcionando em modo local via `localStorage`.

## Variáveis de ambiente

Crie um arquivo `.env.local` no desenvolvimento local:

```env
VITE_SUPABASE_URL=https://tblggppmmitdiwehzmct.supabase.co
VITE_SUPABASE_ANON_KEY=COLE_A_PUBLISHABLE_KEY_AQUI
```

- `VITE_SUPABASE_URL`: URL pública do projeto Supabase.
- `VITE_SUPABASE_ANON_KEY`: chave pública anon/publishable usada no frontend.

Nunca use `service_role` no frontend. Nunca commite `.env` ou `.env.local`.

Na Netlify, cadastre essas variáveis em **Site configuration > Environment variables** antes do build.

## SQL da tabela e policies

Use este SQL apenas se a tabela e as policies ainda não existirem:

```sql
create table if not exists public.trading_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  data date not null,
  fase integer not null,
  ativo text not null,
  contratos integer not null,
  resultado_financeiro numeric not null default 0,
  resultado_pontos numeric not null default 0,
  tipo_resultado text not null check (tipo_resultado in ('gain', 'loss', 'zero')),
  respeitou_stop boolean not null default true,
  aumentou_contrato boolean not null default false,
  tentou_recuperar boolean not null default false,
  fez_preco_medio boolean not null default false,
  operou_mais_de_uma_vez boolean not null default false,
  mexeu_stop boolean not null default false,
  seguiu_plano boolean not null default true,
  nota_emocional integer not null default 5 check (nota_emocional between 0 and 10),
  observacao text,
  classificacao text not null check (classificacao in ('disciplinado', 'leve', 'grave')),
  quebra_grave boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.trading_logs enable row level security;

create policy "Users can read own trading logs"
on public.trading_logs for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can insert own trading logs"
on public.trading_logs for insert
to authenticated
with check (auth.uid() = user_id);

create policy "Users can update own trading logs"
on public.trading_logs for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own trading logs"
on public.trading_logs for delete
to authenticated
using (auth.uid() = user_id);
```

O app envia `user_id` com o ID do usuário autenticado e carrega apenas os registros permitidos pelo RLS.
