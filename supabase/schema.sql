-- =====================================================================
-- Seguimiento de Escuelas de Golf de Menores - Federación Entrerriana de Golf
-- Esquema para Supabase (PostgreSQL). Ejecutar completo en el SQL Editor.
-- Roles de la app:
--   pendiente : se registró y espera que un administrador le asigne rol
--   consulta  : ve todas las escuelas (Consejo, Comisión Directiva)
--   referente : ve todas las escuelas y edita los indicadores de SU escuela
--   admin     : todo, incluida la gestión de usuarios, tramos e historial
-- =====================================================================

-- ---------- Tipos ----------
do $$ begin
  create type public.rol_usuario as enum ('pendiente', 'consulta', 'referente', 'admin');
exception when duplicate_object then null; end $$;

-- ---------- Escuelas ----------
create table if not exists public.escuelas (
  id               text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  nombre           text not null,
  corto            text not null default '',
  orden            int  not null default 99,
  temporada        int  not null default 2027,
  base2026_padron  int  not null default 0 check (base2026_padron >= 0),
  base2026_estado  text not null default '',
  -- requisitos obligatorios: carta, referente, padron, programa, registro, rendicion2026
  req              jsonb not null default '{}'::jsonb,
  alumnos          int  not null default 0 check (alumnos >= 0),
  nuevos           int  not null default 0 check (nuevos >= 0),
  -- alumnos contados por el coach en la visita (null = sin visita todavía); si existe, vale para el puntaje
  alumnos_verificados int check (alumnos_verificados >= 0),
  visita_fecha     date,
  -- 12 valores (enero a diciembre); el seguimiento usa de marzo a diciembre
  meses            jsonb not null default '[false,false,false,false,false,false,false,false,false,false,false,false]'::jsonb,
  torneos          int  not null default 0 check (torneos >= 0),
  fechas           int  not null default 0 check (fechas >= 0),
  captacion        int  not null default 0 check (captacion >= 0),
  capacit          int  not null default 0 check (capacit >= 0),
  reglas           boolean not null default false,
  tests            int  not null default 0 check (tests between 0 and 2),
  -- rendiciones de los 4 trimestres en término
  rend             jsonb not null default '[false,false,false,false]'::jsonb,
  -- estado de los 4 tramos de pago: pendiente | pagado | retenido
  tramos           jsonb not null default '["pendiente","pendiente","pendiente","pendiente"]'::jsonb,
  referente_nombre text not null default '',
  profesor         text not null default '',
  notas            text not null default '',
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

alter table public.escuelas add column if not exists alumnos_verificados int check (alumnos_verificados >= 0);
alter table public.escuelas add column if not exists visita_fecha date;

-- ---------- Perfiles de usuario ----------
create table if not exists public.perfiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  nombre      text not null default '',
  rol         public.rol_usuario not null default 'pendiente',
  escuela_id  text references public.escuelas (id) on delete set null,
  activo      boolean not null default true,
  creado_en   timestamptz not null default now()
);

-- ---------- Historial de cambios ----------
create table if not exists public.escuelas_historial (
  id            bigint generated always as identity primary key,
  escuela_id    text not null,
  cambiado_en   timestamptz not null default now(),
  cambiado_por  uuid,
  email         text,
  datos         jsonb not null
);
create index if not exists escuelas_historial_escuela_idx on public.escuelas_historial (escuela_id, cambiado_en desc);

-- ---------- Funciones auxiliares (leen el perfil de quien consulta) ----------
create or replace function public.mi_rol() returns public.rol_usuario
language sql stable security definer set search_path = public as $$
  select case when p.activo then p.rol else 'pendiente'::public.rol_usuario end
  from public.perfiles p where p.id = auth.uid()
$$;

create or replace function public.mi_escuela() returns text
language sql stable security definer set search_path = public as $$
  select p.escuela_id from public.perfiles p where p.id = auth.uid() and p.activo
$$;

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.mi_rol() = 'admin', false)
$$;

-- ---------- Alta automática del perfil al registrarse ----------
create or replace function public.crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, email, nombre)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'nombre', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.crear_perfil();

-- ---------- Reglas de edición en escuelas ----------
-- Un referente carga los indicadores de actividad de su escuela (alumnos, altas, asistencia,
-- torneos internos, captación, test, datos de contacto y notas).
-- Lo que valida la FEG (requisitos, alumnos verificados en la visita, fechas federativas, capacitaciones, curso de reglas,
-- rendiciones y tramos de pago) y los datos de identidad solo los cambia un administrador.
create or replace function public.controlar_edicion_escuela() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.es_admin() then
    if new.id is distinct from old.id
       or new.nombre is distinct from old.nombre
       or new.corto is distinct from old.corto
       or new.orden is distinct from old.orden
       or new.temporada is distinct from old.temporada
       or new.base2026_padron is distinct from old.base2026_padron
       or new.base2026_estado is distinct from old.base2026_estado
       or new.req is distinct from old.req
       or new.alumnos_verificados is distinct from old.alumnos_verificados
       or new.visita_fecha is distinct from old.visita_fecha
       or new.fechas is distinct from old.fechas
       or new.capacit is distinct from old.capacit
       or new.reglas is distinct from old.reglas
       or new.rend is distinct from old.rend
       or new.tramos is distinct from old.tramos then
      raise exception 'Ese dato lo valida la FEG: solo un administrador puede cambiarlo';
    end if;
  end if;
  new.actualizado_en := now();
  new.actualizado_por := auth.uid();
  return new;
end $$;

drop trigger if exists antes_de_editar_escuela on public.escuelas;
create trigger antes_de_editar_escuela before update on public.escuelas
  for each row execute function public.controlar_edicion_escuela();

-- Guarda una copia de la escuela después de cada cambio.
create or replace function public.registrar_historial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.escuelas_historial (escuela_id, cambiado_por, email, datos)
  values (new.id, auth.uid(),
          (select email from public.perfiles where id = auth.uid()),
          to_jsonb(new));
  return new;
end $$;

drop trigger if exists despues_de_editar_escuela on public.escuelas;
create trigger despues_de_editar_escuela after insert or update on public.escuelas
  for each row execute function public.registrar_historial();

-- ---------- Reglas de edición en perfiles ----------
-- Cada usuario puede cambiar su nombre; rol, escuela y estado solo los cambia un administrador.
-- Además, nunca puede quedar el sistema sin un administrador activo.
create or replace function public.controlar_edicion_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.es_admin() then
    if new.rol is distinct from old.rol or new.escuela_id is distinct from old.escuela_id
       or new.activo is distinct from old.activo or new.email is distinct from old.email then
      raise exception 'Solo un administrador puede cambiar rol, escuela o estado de un usuario';
    end if;
  end if;
  if old.rol = 'admin' and old.activo and (new.rol <> 'admin' or not new.activo)
     and (select count(*) from public.perfiles where rol = 'admin' and activo and id <> old.id) = 0 then
    raise exception 'Tiene que quedar al menos un administrador activo';
  end if;
  return new;
end $$;

drop trigger if exists antes_de_editar_perfil on public.perfiles;
create trigger antes_de_editar_perfil before update on public.perfiles
  for each row execute function public.controlar_edicion_perfil();

-- Eliminar un usuario por completo (solo administradores).
create or replace function public.admin_eliminar_usuario(usuario uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    raise exception 'Solo un administrador puede eliminar usuarios';
  end if;
  if usuario = auth.uid() then
    raise exception 'No podés eliminar tu propio usuario';
  end if;
  if (select rol from public.perfiles where id = usuario) = 'admin'
     and (select count(*) from public.perfiles where rol = 'admin' and activo and id <> usuario) = 0 then
    raise exception 'Tiene que quedar al menos un administrador activo';
  end if;
  delete from auth.users where id = usuario;
end $$;

revoke all on function public.admin_eliminar_usuario(uuid) from public, anon;
grant execute on function public.admin_eliminar_usuario(uuid) to authenticated;

-- ---------- Seguridad por filas (RLS) ----------
alter table public.escuelas enable row level security;
alter table public.perfiles enable row level security;
alter table public.escuelas_historial enable row level security;

drop policy if exists escuelas_leer on public.escuelas;
create policy escuelas_leer on public.escuelas for select to authenticated
  using (public.mi_rol() in ('consulta', 'referente', 'admin'));

drop policy if exists escuelas_editar on public.escuelas;
create policy escuelas_editar on public.escuelas for update to authenticated
  using (public.es_admin() or (public.mi_rol() = 'referente' and id = public.mi_escuela()))
  with check (public.es_admin() or (public.mi_rol() = 'referente' and id = public.mi_escuela()));

drop policy if exists escuelas_crear on public.escuelas;
create policy escuelas_crear on public.escuelas for insert to authenticated
  with check (public.es_admin());

drop policy if exists escuelas_borrar on public.escuelas;
create policy escuelas_borrar on public.escuelas for delete to authenticated
  using (public.es_admin());

drop policy if exists perfiles_leer on public.perfiles;
create policy perfiles_leer on public.perfiles for select to authenticated
  using (id = auth.uid() or public.es_admin());

drop policy if exists perfiles_editar on public.perfiles;
create policy perfiles_editar on public.perfiles for update to authenticated
  using (id = auth.uid() or public.es_admin())
  with check (id = auth.uid() or public.es_admin());

drop policy if exists historial_leer on public.escuelas_historial;
create policy historial_leer on public.escuelas_historial for select to authenticated
  using (public.es_admin());

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.escuelas to authenticated;
grant select, update on public.perfiles to authenticated;
grant select on public.escuelas_historial to authenticated;

-- ---------- Tiempo real (la app se actualiza sola cuando otro usuario edita) ----------
do $$ begin
  alter publication supabase_realtime add table public.escuelas;
exception when duplicate_object or undefined_object then null; end $$;
