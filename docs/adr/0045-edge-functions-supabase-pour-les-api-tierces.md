# 0045 — Edge Functions Supabase pour les appels à des API tierces

- Statut : remplacée par 0046
- Date : 2026-12-09
- Spec liée : [0058-bilan-annuel](../specs/0058-bilan-annuel.md)

## Contexte
L'analyse IA du bilan annuel (spec 0058, phase 2) appelle l'API Anthropic, qui exige une clé secrète. Une application React tourne dans le navigateur : toute clé qui y est livrée est lisible par n'importe qui. Il faut aussi limiter l'usage (10 générations par jour et par utilisateur) de façon qu'on ne puisse pas la contourner depuis le navigateur.

## Décision
Tout appel à une API tierce qui exige un secret passe par une **Edge Function Supabase**, dans `supabase/functions/<nom>/`.

- **Clé hors du navigateur et hors du dépôt** : la clé (`ANTHROPIC_API_KEY`, modèle facultatif `ANTHROPIC_MODEL`) est un secret Supabase défini par le développeur. L'application ne connaît que la clé publique (anon) et le JWT de l'utilisateur.
- **JWT exigé** : la fonction refuse un appel sans utilisateur connecté et agit avec le JWT de l'utilisateur (pas de clé de service), donc sous la RLS.
- **Découpage testable** : `handler.ts` contient toute la logique (ordre des contrôles, validation, appel, stockage) sans aucun import ni API Deno, avec des dépendances injectées ; Vitest le teste avec de faux services. `index.ts` est la couche fine Deno qui branche les vrais (Supabase, `fetch`).
- **Limite par table et fonction SQL atomique** : la table `analysis_usage` (lecture seule pour l'utilisateur) et la fonction `consume_generation(limite)` (`security definer`, une seule instruction `insert … on conflict … where count < limite`) comptent par jour Europe/Paris. Le compteur est pris avant tout appel à l'API tierce.
- **Côté application** : un port (`AnalysisService`) et une implémentation Supabase (`infrastructure/supabaseAnalysis.ts`) ; les écrans ne connaissent pas la fonction.

## Alternatives écartées
- **Clé dans le navigateur** (variable `VITE_…`) : exposée, inacceptable.
- **Serveur dédié** : une infrastructure de plus à héberger et à sécuriser, alors que Supabase est déjà là.
- **Compteur compté côté client ou par lecture puis écriture** : contournable, ou sujet aux courses entre deux clics simultanés.
- **Compter les lignes de `yearly_analyses`** : une régénération remplace la ligne, le compte serait faux.

## Conséquences
- Un nouveau lieu d'exécution (Deno) avec son déploiement (`supabase functions deploy`) et ses secrets à gérer hors dépôt.
- `supabase/functions/generate-analysis/handler.ts` est vérifié par `tsc` (inclus dans `tsconfig.json`) ; `index.ts` ne l'est pas et doit être relu à la main.
- Une génération qui échoue après la prise du compteur compte quand même dans la limite.
- Toute future fonction du même type suit le même découpage `handler.ts` / `index.ts`.
