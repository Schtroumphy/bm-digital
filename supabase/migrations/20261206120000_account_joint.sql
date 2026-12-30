-- Compte joint : un compte marqué « joint » n'est pas compté dans « Disponible sur les comptes courants ».
-- Migration additive : null = non joint, les comptes existants restent valides.
-- À appliquer sur le Supabase distant AVANT de publier l'application.
-- Retour arrière : alter table bank_accounts drop column joint;

alter table bank_accounts add column joint boolean;
