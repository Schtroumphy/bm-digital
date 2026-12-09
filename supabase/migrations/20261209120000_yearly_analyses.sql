-- Spec 0058 (phase 2) : analyse IA du bilan annuel. Migration additive, ÉCRITE, NON APPLIQUÉE.
-- src/domain/database.types.ts a été mis à jour à la main d'après cette migration.
-- Ordre au déploiement : appliquer cette migration, définir les secrets ANTHROPIC_API_KEY (et, si besoin, ANTHROPIC_MODEL), déployer la fonction
-- `generate-analysis` (supabase/functions/generate-analysis), puis publier l'application.
-- Retour arrière : drop function consume_generation(integer); drop table analysis_usage; drop table yearly_analyses;

-- Cache : une analyse par utilisateur et par année (RG14). Une régénération remplace la ligne.
create table yearly_analyses (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  year integer not null,
  text text not null,
  -- Tableau JSON de 3 à 5 chaînes (RG13), vérifié par la fonction avant l'écriture.
  suggestions jsonb not null,
  -- Empreinte du bilan agrégé envoyé à l'IA : sert à détecter une analyse obsolète (RG15).
  fingerprint text not null,
  generated_at timestamptz not null default now(),
  model text not null,
  primary key (user_id, year),
  check (jsonb_typeof(suggestions) = 'array')
);

alter table yearly_analyses enable row level security;
create policy "own rows" on yearly_analyses for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Compteur de générations par jour (RG11). Lecture seule pour l'utilisateur : seule la fonction ci-dessous l'écrit.
create table analysis_usage (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  count integer not null default 0 check (count >= 0),
  primary key (user_id, day)
);

alter table analysis_usage enable row level security;
create policy "own rows read" on analysis_usage for select to authenticated using (user_id = auth.uid());

-- Prend une génération pour l'utilisateur connecté, de façon atomique : une seule instruction incrémente le compteur du jour (Europe/Paris)
-- tant qu'il est sous la limite. Renvoie false, sans rien écrire, quand la limite est atteinte.
create function consume_generation(max_per_day integer) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Paris')::date;
  used integer;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  insert into analysis_usage (user_id, day, count) values (uid, today, 1)
  on conflict (user_id, day) do update set count = analysis_usage.count + 1 where analysis_usage.count < max_per_day
  returning count into used;
  return used is not null;
end;
$$;

revoke all on function consume_generation(integer) from public, anon;
grant execute on function consume_generation(integer) to authenticated;
