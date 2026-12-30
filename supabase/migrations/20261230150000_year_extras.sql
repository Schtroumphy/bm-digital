-- Spec 0065 : ajouts hors budget notés dans la clôture d'une année (défis d'épargne et autres épargnes, en espèces ou en virtuel).
-- Migration additive : une nouvelle table, aucune colonne ni contrainte existante modifiée, aucune reprise de données.
-- Appliquée sur le Supabase distant le 2026-12-30. src/domain/database.types.ts a été mis à jour à la main d'après ce fichier (table year_extras).
-- Ordre au déploiement : appliquer cette migration AVANT de publier l'application (elle lit la table au chargement).
-- Retour arrière : drop table year_extras;

create table year_extras (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  year int not null,
  label text not null,
  amount numeric(12,2) not null check (amount > 0),
  pay_mode text not null check (pay_mode in ('virtuel', 'especes')),
  position int not null default 0,
  primary key (user_id, id)
);

alter table year_extras enable row level security;
create policy "own rows" on year_extras for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
