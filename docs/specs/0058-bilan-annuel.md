# 0058 — Bilan annuel

- Statut : implémentée
- Date : 2026-12-08
- Branche prévue : feat/bilan_annuel

## Contexte et objectif
Le développeur veut une page « Bilan <année> » qui résume l'année : où en est le patrimoine, comment se sont comportés revenus, dépenses et épargne mois par mois, ce qui a dérapé et ce qui a été atteint. Une analyse rédigée par l'IA propose ensuite des tendances et des pistes pour l'année suivante.

Une seule spec, livrée en **deux PR** :
- **Phase 1** (livrée d'abord) : bilan déterministe, sans IA, construit sur l'existant (vue annuelle, indicateurs de catégories, tableau de bord, objectifs par année, évolution du patrimoine, taux d'épargne).
- **Phase 2** : bouton « Générer l'analyse » (Claude via Edge Function Supabase), cache, lien avec la préparation de l'année suivante (spec 0033).

## Périmètre
Inclus :
- Nouvel onglet « Bilan » avec sélecteur d'année.
- Phase 1 : patrimoine, mois par mois, tops, objectifs, faits marquants.
- Phase 2 : analyse IA, cache, régénération, indicateur « obsolète », pistes vers la spec 0033.

Exclus : chatbot, alertes proactives, export PDF, comparaisons multi-années, modification automatique du budget par l'IA.

## Règles de gestion

### Phase 1
- RG1. Années proposées : toutes celles qui ont au moins une écriture ou un budget. L'année affichée par défaut est l'année en cours (ou la plus récente disponible).
- RG2. Année en cours : bilan provisoire, bandeau « Année en cours, bilan provisoire ». Les mois futurs sont affichés vides et exclus des moyennes.
- RG3. Patrimoine : valeur au 1er janvier (solde de fin décembre N-1), valeur au 31 décembre, et variation (montant et %). Pour l'année en cours, « au 31 décembre » = patrimoine au dernier jour connu (libellé « au <date> »). Si le patrimoine au 1er janvier est inconnu, la variation affiche « non disponible » (jamais 0).
- RG4. Mois par mois (12 lignes) : revenus, dépenses, solde (revenus − dépenses), taux d'épargne, avec totaux annuels. Les virements entre comptes et les entrées d'enveloppes sont exclus des revenus et dépenses, comme le tableau de bord.
- RG5. Top 5 des catégories par dépenses réelles de l'année, avec budgété, réel et écart. Toutes les enveloppes, triées par écart (le plus défavorable d'abord), avec budgété, réel, écart. Les écarts sont annuels (somme des mois).
- RG6. Objectifs de l'année (spec 0032) : chaque objectif avec son statut « atteint » ou « non atteint » et sa progression. Aucun objectif : section en état vide.
- RG7. Faits marquants :
  - meilleur et pire mois = plus haut et plus bas solde du mois ;
  - plus grosse dépense = opération unique la plus élevée, affichée par catégorie et date, **sans libellé bancaire** ;
  - dérive récurrente = catégorie ou enveloppe dont le réel dépasse le budget dans au moins 3 mois ;
  - mois de dépassement = mois où les dépenses totales dépassent le budget total du mois, avec, en détail, la liste des enveloppes en dépassement.
  Un fait non calculable (pas de données) est omis, pas affiché à zéro.
- RG8. Le bilan est en lecture seule et ne modifie aucune donnée.

### Phase 2
- RG9. Le bouton « Générer l'analyse » envoie à Claude (modèle Sonnet) uniquement le bilan agrégé : montants exacts, intitulés de catégories, d'enveloppes et d'objectifs (noms choisis par l'utilisateur, au même titre que les catégories et les enveloppes), mois, faits marquants (plus grosse dépense sans libellé). Jamais d'écritures brutes, de libellés bancaires ni de noms de comptes.
- RG10. L'appel passe par une Edge Function Supabase (dossier `supabase/functions/`, nouveau) qui porte la clé `ANTHROPIC_API_KEY` ; la clé n'est jamais présente côté navigateur. La fonction exige le JWT de l'utilisateur connecté.
- RG11. Limite de 10 générations par jour (jour Europe/Paris) et par utilisateur, comptée par la table `analysis_usage` et la fonction SQL atomique `consume_generation(limite)`, appelée par l'Edge Function avec le JWT de l'utilisateur (décision du 2026-12-09). Au-delà, message « Limite quotidienne atteinte » et aucun appel à Claude.
- RG12. Une génération par clic. Après une première analyse, le bouton devient « Régénérer ».
- RG13. Résultat : texte en langage naturel (tendances) et 3 à 5 pistes pour l'année suivante, sous forme de tableau de chaînes, validé par l'Edge Function (décision du 2026-12-09).
- RG14. Cache : l'analyse est stockée (table `yearly_analyses`, protégée par RLS : chaque utilisateur ne voit que les siennes) avec année, texte, pistes (JSON), empreinte du bilan agrégé, date, modèle. À l'ouverture du bilan, l'analyse en cache s'affiche sans appel IA.
- RG15. Si l'empreinte du bilan agrégé actuel diffère de celle stockée, l'analyse est marquée « Analyse obsolète » (toujours lisible) avec invitation à régénérer.
- RG16. Chaque piste a un bouton « Utiliser dans la préparation de <N+1> » qui ouvre l'écran Objectifs sur l'année N+1 avec, en haut, un bandeau fermable « Note du bilan » contenant le texte de la piste (amendé le 2026-12-09 : la spec 0033 n'a ni assistant ni champ de note). La note n'est qu'en mémoire (état de l'application) : ni stockage ni modification budgétaire. Le bouton n'est proposé que si l'année N+1 est affichable dans l'écran Objectifs (au plus l'année suivante).
- RG17. Erreur (réseau, IA, limite, non connecté) : message clair, l'éventuelle analyse précédente reste affichée, le bilan Phase 1 reste utilisable.
- RG18. Le secret `ANTHROPIC_API_KEY` est défini par le développeur côté Supabase (hors dépôt).

## Parcours utilisateur
Nominal :
1. J'ouvre l'onglet « Bilan », l'année en cours s'affiche avec le bandeau provisoire.
2. Je choisis 2025 dans le sélecteur : bilan complet.
3. (Phase 2) Je clique « Générer l'analyse » : état de chargement, puis texte et pistes.
4. Je clique « Utiliser dans la préparation de 2027 » sur une piste : l'assistant s'ouvre avec la note.

Cas limites :
- Patrimoine au 1er janvier inconnu : variation « non disponible ».
- Année avec peu de mois : moyennes sur les mois existants.
- Aucun objectif, aucune dérive : sections vides ou omises.
- Données modifiées après génération : « Analyse obsolète ».
- 11e génération du jour : refus avec message.
- Hors ligne ou erreur IA : message, bilan intact.

## Design
Design proposé, à valider. Desktop 1440 px, composants et tokens existants (`panel`, tableaux, boutons, `organic.css`), sélecteur d'année comme sur Objectifs.

```
Bilan            [‹ 2026 ›]
┌ Année en cours, bilan provisoire ─────────────────────────────┐
Patrimoine
┌──────────────┬──────────────┬─────────────────────────────────┐
│ Au 1er janv. │ Au 08 déc.   │ Variation                       │
│ 42 000 €     │ 47 300 €     │ +5 300 € (+12,6 %)              │
└──────────────┴──────────────┴─────────────────────────────────┘
Mois par mois
 Mois   Revenus  Dépenses  Solde   Taux d'épargne
 Janv.  2 800 €  2 450 €   +350 €  12,5 %
 ...                       Total / moyenne
Top catégories (5)          Enveloppes (écart annuel)
 Catégorie  Budget Réel Écart   Enveloppe  Budget Réel Écart
Objectifs
 [Fonds de secours  Atteint]  [Voyage  Non atteint 62 %]
Faits marquants
 Meilleur mois : mars (+620 €)   Pire mois : août (−410 €)
 Plus grosse dépense : 1 200 € · Santé · 12/05
 Dérives récurrentes : Restaurants (5 mois)
 Mois en dépassement : août, déc. (détail : Loisirs, Courses)
Analyse (phase 2)
┌───────────────────────────────────────────────────────────────┐
│ [Générer l'analyse]    ou    [Régénérer]  « Analyse obsolète »│
│ Texte des tendances…                                          │
│ Pistes pour 2027 :                                            │
│  1. … [Utiliser dans la préparation de 2027]                  │
└───────────────────────────────────────────────────────────────┘
```
États : année vide (« Aucune donnée pour <année> »), chargé, provisoire, patrimoine inconnu, analyse absente / en cours (bouton désactivé, indicateur) / présente / obsolète / erreur (bannière).

## Impact technique
- Domaine : fonction pure construisant le bilan annuel agrégé (sur `yearView`, `categoryIndicators`, `dashboard`, `goals`, évolution du patrimoine) ; faits marquants ; empreinte du bilan agrégé ; représentation « sans libellé » pour l'IA.
- Application : sélection d'année du bilan ; phase 2 : port d'analyse (génération, lecture et enregistrement du cache), transmission de la piste à l'écran Objectifs (RG16).
- Infrastructure (phase 2) : Edge Function `supabase/functions/` (JWT, limite 10/jour, appel Sonnet) ; migration `yearly_analyses` avec RLS ; adaptateur côté repository.
- Présentation : onglet « Bilan », écran `Bilan` ; section analyse en phase 2.
- Schéma Supabase : `yearly_analyses` (user_id, année, texte, pistes JSON, empreinte, date, modèle) ; compteur de générations quotidiennes (table `analysis_usage`, voir RG11).
- Dépendance : aucune nouvelle côté application.
- ADR : [0045 — Edge Functions Supabase pour les appels à des API tierces](../adr/0045-edge-functions-supabase-pour-les-api-tierces.md).

## Critères d'acceptation
(T) = test automatisé.

Phase 1
1. (T) Given des données sur 2025 et 2026, Then les années proposées sont celles ayant une écriture ou un budget (RG1).
2. (T) Given un solde de 40 000 € fin déc. N-1 et 45 000 € fin déc. N, Then variation +5 000 € (+12,5 %) (RG3).
3. (T) Given un patrimoine du 1er janvier inconnu, Then la variation vaut « non disponible » et non 0 (RG3).
4. Given l'année en cours, Then le bandeau provisoire s'affiche et « au <date> » remplace « au 31 décembre » (RG2, RG3).
5. (T) Given des virements entre comptes et entrées d'enveloppes, Then ils sont exclus des revenus et dépenses mensuels (RG4).
6. (T) Given des revenus 2 800 € et dépenses 2 450 € en janvier, Then solde +350 € et taux d'épargne 12,5 % (RG4).
7. (T) Given 7 catégories, Then 5 sont affichées triées par dépenses réelles, avec écart annuel = réel − budget cumulés (RG5).
8. (T) Given des enveloppes, Then toutes sont listées, la plus défavorable en premier (RG5).
9. (T) Given un objectif atteint et un non atteint, Then statuts corrects ; aucun objectif, Then état vide (RG6).
10. (T) Given des soldes mensuels, Then meilleur et pire mois corrects (RG7).
11. (T) Given une opération de 1 200 €, Then la plus grosse dépense affiche catégorie et date, sans libellé (RG7).
12. (T) Given une catégorie dépassant son budget 3 mois, Then dérive signalée ; 2 mois, Then non (RG7).
13. (T) Given un mois où dépenses totales > budget total, Then mois de dépassement avec la liste des enveloppes concernées (RG7).
14. Given l'onglet Bilan à 1440 px, Then rien ne déborde, aucune donnée modifiée ; build et tests passent (RG8).

Phase 2
15. (T) Given un bilan, Then la charge envoyée à l'IA ne contient ni écriture brute, ni libellé bancaire, ni nom de compte, mais les intitulés de catégories et d'enveloppes et les montants exacts (RG9).
16. Given le navigateur, Then la clé API est absente du code et des requêtes client ; l'appel sans JWT est refusé (RG10, RG18).
17. (T) Given 10 générations dans la journée, When une 11e, Then refus avec message et aucun appel à Claude (RG11).
18. Given aucune analyse, When je clique « Générer l'analyse », Then chargement puis texte et 3 à 5 pistes ; le bouton devient « Régénérer » (RG12, RG13).
19. (T) Given une analyse en cache et des données inchangées, When j'ouvre le bilan, Then elle s'affiche sans appel IA (RG14).
20. (T) Given une donnée modifiée depuis la génération, Then « Analyse obsolète » ; Given inchangée, Then absent (RG15).
21. Given un utilisateur B, Then il ne peut lire ni écrire l'analyse de l'utilisateur A (RLS) (RG14).
22. Given une piste, When je clique « Utiliser dans la préparation de <N+1> », Then l'écran Objectifs s'ouvre sur N+1 avec le bandeau « Note du bilan » (texte de la piste), fermable, sans modification de budget (RG16).
23. Given une erreur IA ou réseau, Then message clair, ancienne analyse conservée, bilan Phase 1 utilisable (RG17).

## Questions ouvertes
Aucune.
