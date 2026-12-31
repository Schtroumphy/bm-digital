# 0067 — Appliquer le budget d'une catégorie aux mois suivants

- Statut : implémentée
- Date : 2026-12-31
- Branche prévue : feat/appliquer_budget_mois_suivants

## Contexte et objectif
Le budget d'une catégorie se saisit mois par mois (spec 0054). La spec 0057 permet de reprendre le mois précédent, mais il faut répéter l'action à chaque mois. Objectif : saisir un montant une fois et l'appliquer d'un coup aux mois suivants de la même année.

Cette spec lève, pour une catégorie, l'exclusion « Copie vers plusieurs mois à la fois » de la spec 0057. La copie du mois précédent reste disponible.

## Périmètre
Inclus :
- Dans Catégories > Gérer, une action « Appliquer aux mois suivants » sur chaque carte de catégorie.
- Une confirmation avant écriture, puis un message de résultat sur la carte.

Exclus :
- Reconduction automatique et budget par défaut par catégorie.
- Remplacement d'un budget déjà saisi.
- Application au-delà de décembre de l'année affichée.
- Application de toutes les catégories en une fois.
- Suppression en série et annulation après application.
- Budget de « Sans catégorie ».
- Lignes du Budget, modèle et enveloppes.

## Règles de gestion
M est le mois affiché. Les « mois suivants » vont du mois après M jusqu'à décembre de l'année de M.

- RG1. L'action écrit le montant du budget de la catégorie pour M dans les mois suivants à remplir.
- RG2. Un mois est à remplir s'il n'a aucun budget pour cette catégorie et n'est pas clôturé (seul ou par son année).
- RG3. Un budget déjà saisi est conservé, quel que soit son montant, 0 € compris.
- RG4. M, les mois avant M, les autres années et les autres catégories ne changent pas.
- RG5. Un budget de 0 € sur M est un vrai budget et s'applique comme les autres.
- RG6. Sans budget sur M, l'action est désactivée avec l'infobulle « Saisissez d'abord un budget ».
- RG7. Si M est en décembre, l'action est désactivée avec l'infobulle « Aucun mois suivant en <année> ».
- RG8. S'il y a au moins un mois à remplir, une confirmation indique le montant, le nombre de mois à remplir, la période (du mois après M à décembre) et, le cas échéant, le nombre de mois conservés et le nombre de mois clôturés non modifiés. Annuler ne modifie rien.
- RG9. S'il n'y a aucun mois à remplir, le message « Rien à appliquer : aucun mois suivant à remplir » s'affiche sur la carte de la catégorie, sous le lien, sans confirmation.
- RG10. Après application, un message sur la carte de la catégorie, sous le lien, indique la catégorie, le montant, le nombre de mois remplis et la période.
- RG11. Chaque mois reste modifiable un par un. Modifier M ne propage rien.
- RG12. Le réel, les soldes, le Budget et le taux d'épargne ne changent pas (spec 0054, RG19).

Conséquence de RG3 : après un changement de montant en cours d'année, relancer l'action ne met pas à jour les mois déjà remplis. Il faut les modifier un par un, ou les vider puis relancer.

## Parcours utilisateur
Nominal :
1. Sur janvier 2027, le développeur saisit 400 € pour « Courses ».
2. Il clique « Appliquer aux mois suivants » et confirme.
3. Les mois de février à décembre 2027 ont un budget de 400 €.

Cas limites :
- Mois affiché en décembre : action désactivée (RG7).
- Mois affiché en novembre : un seul mois visé, décembre.
- Certains mois déjà saisis : conservés, les autres sont remplis.
- Tous les mois suivants déjà saisis ou clôturés : « Rien à appliquer ».
- Année clôturée : « Rien à appliquer ».
- Mois visés non encore accessibles dans le sélecteur de mois : le budget est enregistré et apparaîtra quand le mois le sera.

## Design
Design proposé, validé par le développeur (aucune maquette).

```
┌──────────────────────────────┐
│ ● [🛒] Courses               │
│ 12 dépenses                  │
│ Budget mensuel     400,00 €  │
│ Appliquer aux mois suivants  │
│ (message de résultat ici)    │
│ [Voir] [Renommer] [Supprimer]│
└──────────────────────────────┘

┌ Appliquer le budget de « Courses » ──────────────┐
│ 400,00 € sur 9 mois sans budget,                 │
│ de février à décembre 2027.                      │
│ 2 mois ont déjà un budget et le conservent.      │
│                       [Annuler]  [Appliquer]     │
└──────────────────────────────────────────────────┘

✓ Courses : 400,00 € appliqué à 9 mois (février à décembre 2027)
```

Le message de résultat (et « Rien à appliquer ») s'affiche sur la carte de la catégorie concernée, sous le lien, et non dans la zone d'alerte en haut de liste (décision du développeur après la revue). Il disparaît au clic suivant sur le lien, au changement de mois ou d'onglet.

Textes :
- Accords au singulier pour 1 mois (« 1 mois a déjà un budget et le conserve »).
- Période d'un seul mois : « en décembre 2027 ».
- Mois clôturés, seulement s'il y en a : « 2 mois clôturés ne sont pas modifiés. »

États :
- Aucun budget sur M, ou M en décembre : action désactivée avec infobulle.
- Budget présent : action active.
- Montant en cours d'édition : il est enregistré avant que l'action ne s'applique ; une saisie invalide n'applique rien.
- Erreur de sauvegarde : bannière existante.

Réutilisation : carte de Gérer, `ConfirmModal`, styles de boutons de `organic.css`. Desktop 1440 px.

## Impact technique
- Domaine : calcul pur des mois à remplir, conservés et clôturés.
- Application : une action sur `BudgetData.categoryBudgets`.
- Infrastructure, schéma Supabase : aucun changement (table `category_budgets`).
- Présentation : `Categories.tsx` (carte, confirmation, message).

## Critères d'acceptation
(T) : couvert par un test automatisé.

- CA1 (T). Given 400 € sur janvier 2027 et aucun budget ensuite, When j'applique, Then février à décembre 2027 ont 400 € et janvier 2028 n'a aucun budget.
- CA2 (T). Given des budgets sur d'autres catégories et sur les mois avant M, When j'applique, Then ils sont inchangés.
- CA3 (T). Given 450 € sur un mois suivant et 0 € sur un autre, When j'applique, Then ces deux montants sont conservés, les autres mois sont remplis et 2 mois sont comptés comme conservés.
- CA4 (T). Given un mois suivant clôturé et sans budget, When j'applique, Then il n'a toujours aucun budget et il est compté comme clôturé.
- CA5 (T). Given 0 € sur M, When j'applique, Then les mois à remplir ont 0 €.
- CA6 (T). Given aucun budget sur M, When on lance l'action, Then rien n'est écrit.
- CA7 (T). Given M en décembre, When on lance l'action, Then rien n'est écrit, ni sur l'année suivante.
- CA8 (T). Given tous les mois suivants déjà saisis ou clôturés, When on lance l'action, Then rien ne change et le résultat est « Rien à appliquer ».
- CA9 (T). Given l'application, Then le réel, les soldes et les lignes du Budget sont inchangés.
- CA10. Given aucun budget sur M, ou M en décembre, Then l'action est désactivée avec l'infobulle prévue.
- CA11. Given au moins un mois à remplir, When je clique, Then la confirmation affiche le montant, le nombre de mois, la période et les nombres de mois conservés et clôturés s'ils ne sont pas nuls, sans annoncer de remplacement.
- CA12. Given la confirmation ouverte, When j'annule, Then rien n'a changé.
- CA13. Given une application confirmée, Then le message de résultat s'affiche sur la carte de la catégorie et les budgets sont conservés après rechargement de la page.
- CA14. Given Gérer en 1440 px, Then l'action tient dans la carte sans débordement.

## Questions ouvertes
Aucune.
