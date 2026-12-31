-- Spec 0068 : sous-catégories de dépenses. Migration additive, APPLIQUÉE sur le Supabase distant le 2026-12-31 (ne plus modifier ce fichier).
-- src/domain/database.types.ts a été mis à jour à la main d'après cette migration (colonne categories.parent_id).
-- null = catégorie de premier niveau : les catégories existantes restent valides sans changement.
-- Pas de clé étrangère (comme category_id, spec 0046) : l'application refuse de supprimer un parent et ignore un parent inconnu.
-- Ordre au déploiement : appliquer cette migration, PUIS publier l'application (sinon les écritures de « categories » échouent).
-- Retour arrière : alter table categories drop column parent_id;

alter table categories add column parent_id text;
