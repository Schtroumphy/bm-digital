# 0057 — Copier les budgets de catégories du mois précédent

- Statut : brouillon (réponses du développeur intégrées, à valider)
- Date : 2026-11-22
- Branche prévue : feat/copier_budgets_categories

## Contexte et objectif
Depuis la spec 0054, le budget de chaque catégorie se saisit à la main, mois par mois, dans Catégories > Gérer. Or ces budgets changent peu d'un mois à l'autre : il faut tout ressaisir chaque mois. Objectif : une action unique pour reprendre dans le mois affiché les budgets du mois précédent.

Cette spec lève l'exclusion « Reprise ou copie du budget d'un mois à l'autre » de la spec 0054 (section Périmètre, Exclus). Elle la complète sans la réécrire.

## Périmètre
Inclus :
- Une action « Copier le budget du mois précédent » dans Catégories > Gérer, qui agit sur le mois affiché.
- Un retour clair sur ce qui a été copié.

Exclus :
- Copie automatique ou bandeau de proposition à l'arrivée dans un nouveau mois (action manuelle uniquement).
- Bouton de copie dans Indicateurs (Gérer uniquement).
- Écrasement d'un budget existant, et confirmation d'écrasement.
- Source de repli (dernier mois avec budgets) : la source est toujours le mois civil précédent.
- Copie vers plusieurs mois à la fois, ou depuis un mois autre que le précédent.
- Copie des budgets d'une catégorie seule (la copie vaut pour toutes les catégories).
- Annulation (« défaire ») après copie.
- Budgets de « Sans catégorie » (n'en a jamais, spec 0054 RG2).
- Changement du comportement des indicateurs, du réel, des soldes, du Budget (0054 RG19).

## Règles de gestion
- RG1 : l'action copie, pour le mois affiché M, les budgets définis pour le mois précédent M−1 (mois civil juste avant). Les montants sont copiés tels quels (déjà arrondis au centime).
- RG2 : seuls les couples (catégorie, M) sont créés ou modifiés. Le mois M−1 et tous les autres mois ne changent jamais.
- RG3 : un budget de 0 € en M−1 est un vrai budget et est copié comme tel. Une catégorie sans budget en M−1 n'est pas copiée (reste « aucun budget », pas 0), conformément à 0054 RG3.
- RG4 : une catégorie qui a déjà un budget en M (y compris 0 €) garde son budget : la copie ne remplit que les catégories sans budget en M. Aucune confirmation demandée.
- RG5 : si M−1 n'a aucun budget, le bouton est désactivé avec l'infobulle « Aucun budget en <mois précédent> ».
- RG6 : si rien n'est à copier (toutes les catégories budgétées en M−1 ont déjà un budget en M, selon RG4), message « Rien à copier » et aucune modification.
- RG7 : après copie, un message indique le nombre de budgets copiés (ex. « 7 budgets copiés depuis octobre 2026 ») et, selon RG4, le nombre ignorés.
- RG8 : la copie ne concerne que des catégories qui existent encore (un budget d'une catégorie supprimée n'existe plus, 0054 RG17).
- RG9 : la copie est une écriture normale : sauvegardée comme toute autre modification (Supabase), sans effet sur le réel, les soldes, le Budget ni le taux d'épargne.
- RG10 : le switch « Montants budgétés » d'Indicateurs n'est pas modifié par la copie. Les budgets copiés y apparaissent quand il est allumé.

## Parcours utilisateur
Nominal :
1. Le développeur ouvre Catégories > Gérer sur un nouveau mois sans budget.
2. Il clique « Copier le budget du mois précédent ».
3. Les champs « Budget mensuel » des cartes se remplissent avec les valeurs du mois précédent ; un message confirme le nombre copié.

Cas limites :
- Mois précédent sans aucun budget : RG5 (bouton désactivé).
- Budgets déjà saisis en M pour certaines catégories : conservés, seules les autres sont remplies (RG4).
- Budget à 0 € en M−1 : copié à 0 € (RG3).
- Catégorie ajoutée après M−1 : n'a pas de budget en M−1, donc rien à copier pour elle.
- Changement d'année (janvier, mois précédent = décembre de l'année d'avant) : fonctionne de la même façon.
- Clic répété : le second clic ne change rien (RG6 ou RG4).

## Design
Design proposé, validé par le développeur (aucune maquette existante).

Bouton secondaire dans l'en-tête de Gérer, à côté du champ d'ajout de catégorie, libellé « Copier le budget de <mois précédent> » (ex. « Copier le budget de octobre »). Une ligne de message sous l'en-tête pour le retour.

```
 Catégories   [Répartition] [Indicateurs] [Gérer]          < novembre 2026 >

 [ Nouvelle catégorie…        ] [Ajouter]      [ Copier le budget d'octobre ]
 ✓ 7 budgets copiés depuis octobre 2026

 ┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐
 │ ● 🛒 Courses   12 dép.│ │ ● 🎬 Loisirs    4 dép.│ │ ● ⚽ Sport      2 dép.│
 │ Budget mensuel 400,00 │ │ Budget mensuel 120,00 │ │ Budget mensuel    —   │
 │ [Voir][Renommer][Supp]│ │ [Voir][Renommer][Supp]│ │ [Voir][Renommer][Supp]│
 └──────────────────────┘ └──────────────────────┘ └──────────────────────┘
```

États :
- Normal : bouton actif, M−1 a au moins un budget.
- M−1 sans budget : bouton désactivé avec infobulle « Aucun budget en octobre ».
- Après copie : message de confirmation (disparaît au changement de mois ou d'onglet).
- Rien à copier : message « Rien à copier ».
- Liste de catégories vide : bouton absent ou désactivé.

Réutilisation : `btn-outline`, message d'état existant de Gérer (erreurs/confirmation), `cat-row`, tokens `organic.css`. Desktop 1440 px uniquement.

## Impact technique
- Domaine : fonction pure qui calcule les budgets à copier de M−1 vers M (selon RG3, RG4) ; utilitaire de mois précédent (existant ou à ajouter).
- Application : une action « copier les budgets du mois précédent » dans `categories.ts` (sur `BudgetData.categoryBudgets`), qui retourne le nombre copié et ignoré.
- Infrastructure : aucun changement de schéma ; table `category_budgets` inchangée (ADR 0043). Un ADR n'est pas nécessaire sauf décision contraire.
- Présentation : `Categories.tsx` (`ManageSection`), bouton, message de retour.

## Critères d'acceptation
(T) = couvert par un test automatisé.
- CA1 (T) : Given M−1 avec des budgets et M sans budget, When on copie, Then M reçoit les mêmes montants par catégorie.
- CA2 (T) : Given la copie, Then aucun budget de M−1 ni d'un autre mois n'est modifié.
- CA3 (T) : Given un budget de 0 € en M−1, When on copie, Then M a un budget de 0 € pour cette catégorie.
- CA4 (T) : Given une catégorie sans budget en M−1, When on copie, Then elle n'a toujours aucun budget en M (pas 0).
- CA5 (T) : Given un budget existant en M pour une catégorie, When on copie, Then ce budget (même 0 €) est conservé et les autres catégories sont remplies.
- CA6 (T) : Given M−1 sans aucun budget, When on lance la copie au niveau de l'action, Then aucun budget n'est créé et le nombre copié est 0.
- CA7 (T) : Given tous les budgets de M−1 déjà présents en M, When on copie, Then rien ne change et le retour est « Rien à copier ».
- CA8 (T) : Given M = janvier, Then la source est décembre de l'année précédente.
- CA9 (T) : Given la copie, Then le réel, les soldes et les lignes du Budget sont inchangés.
- CA10 : Given Gérer sur un mois dont M−1 a des budgets, Then le bouton « Copier le budget de <mois précédent> » est visible et actif.
- CA11 : Given M−1 sans budget, Then le bouton est désactivé avec infobulle.
- CA12 : Given un clic sur le bouton, Then les champs « Budget mensuel » se mettent à jour et un message indique le nombre de budgets copiés.
- CA13 : Given la page rechargée après copie, Then les budgets copiés sont conservés (persistés).
- CA14 : Given le bouton en 1440 px, Then il tient dans l'en-tête de Gérer sans déborder.

## Questions ouvertes
Aucune.
