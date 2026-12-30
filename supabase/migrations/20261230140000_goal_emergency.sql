-- Spec 0063 : marque « fonds de secours » sur un objectif. Migration additive, appliquée sur le Supabase distant le 30/12/2026.
-- Sur toute autre base, à appliquer AVANT tout déploiement de l'application : sans la colonne, l'écriture s'arrête à la première erreur, et `goals`
-- précède les transactions, les mouvements, etc. : les nouvelles opérations ne sont pas enregistrées et sont perdues au rechargement.
-- true = fonds de secours de l'année ; false = marque passée à un autre objectif ; null = jamais marqué (les objectifs existants).
-- L'unicité par année est assurée par l'application : un index unique ferait échouer le déplacement de la marque, envoyé en un seul upsert.
-- Aucune reprise en SQL : l'application marque l'objectif « Fonds de secours » migré au premier chargement (markEmergencyGoal).
-- src/domain/database.types.ts a été mis à jour à la main.
-- Retour arrière : alter table goals drop column emergency;

alter table goals add column emergency boolean;
