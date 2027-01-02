-- Spec 0070 : archiver une enveloppe. Migration additive, appliquée à la base distante avec l'accord du développeur.
-- src/domain/database.types.ts a été mis à jour à la main d'après cette migration (colonne envelopes.archive).
-- null = enveloppe non archivée : les enveloppes existantes restent valides sans changement.
-- Contenu : { "from": mois d'archive "AAAA-MM", "removed": allocations et parts en espèces retirées, à rendre au désarchivage }.
-- Ordre au déploiement : appliquer cette migration, PUIS publier l'application (sinon les écritures de « envelopes » échouent).
-- Retour arrière : alter table envelopes drop column archive;

alter table envelopes add column archive jsonb;
