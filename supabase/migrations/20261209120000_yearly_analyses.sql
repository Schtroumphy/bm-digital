-- Spec 0058 (phase 2) : cache de l'analyse du bilan annuel. Migration additive, APPLIQUÉE le 2026-12-09 sur le Supabase distant (ne plus modifier ce fichier).
-- src/domain/database.types.ts a été mis à jour à la main d'après cette migration.
-- L'analyse est générée en local (Ollama, appelé par le navigateur) ; le navigateur lit et écrit cette table directement, sous RLS.
-- Ordre au déploiement : appliquer cette migration, puis publier l'application (fait pour cette migration).
-- Retour arrière : drop table yearly_analyses;

-- Une analyse par utilisateur et par année (RG14). Une régénération remplace la ligne.
create table yearly_analyses (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  year integer not null,
  text text not null,
  -- Tableau JSON de 3 à 5 chaînes (RG13), vérifié par l'application avant l'écriture.
  suggestions jsonb not null,
  -- Empreinte du bilan agrégé envoyé au modèle : sert à détecter une analyse obsolète (RG15).
  fingerprint text not null,
  generated_at timestamptz not null default now(),
  model text not null,
  primary key (user_id, year),
  check (jsonb_typeof(suggestions) = 'array')
);

alter table yearly_analyses enable row level security;
create policy "own rows" on yearly_analyses for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
