-- Compte favori : affiché dans l'onglet « Favoris » de l'écran Soldes.
-- Migration additive : null = non favori, les comptes existants restent valides.
-- À appliquer sur le Supabase distant AVANT de publier l'application.
-- Retour arrière : alter table bank_accounts drop column favorite;

alter table bank_accounts add column favorite boolean;
