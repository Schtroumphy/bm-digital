-- Spec 0058 (phase 2, RG21) : l'analyse passe du texte libre à des rubriques courtes. Migration corrective, APPLIQUÉE le 2026-12-09 sur le Supabase distant (table vide au moment de l'application).
-- La migration 20261209120000_yearly_analyses.sql (appliquée le 2026-12-09) n'est pas modifiée.
-- src/domain/database.types.ts a été mis à jour à la main d'après cette migration.
-- Le texte libre `text` disparaît ; `sections` porte { "constats": [...], "attention": [...] } (puces de 200 caractères au plus, vérifiées par l'application) ;
-- `suggestions` (les pistes, tableau de 3 à 5 chaînes) est conservée telle quelle.
-- La table est vide (0 ligne) : aucune reprise de données. Sinon, `add column ... not null` échouerait : vider la table avant (delete from yearly_analyses).
-- Ordre au déploiement : appliquer cette migration, puis publier l'application.
-- Retour arrière : alter table yearly_analyses add column text text not null default ''; alter table yearly_analyses alter column text drop default; alter table yearly_analyses drop column sections;

alter table yearly_analyses add column sections jsonb not null check (jsonb_typeof(sections) = 'object');
alter table yearly_analyses drop column text;
