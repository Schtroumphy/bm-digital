# 0068 — Sous-catégories de dépenses

- Statut : implémentée
- Date : 2026-12-31
- Branche prévue : feat/sous_categories

## Contexte et objectif
Les catégories forment une liste plate. « Boulangerie » et « Plats à emporter » sont en réalité des sous-catégories de « Snacks ». Objectif : les regrouper pour voir le total de Snacks, sans perdre le détail ni reclasser de dépense.

## Périmètre
Inclus :
- Rattacher une catégorie à une catégorie parente, et l'en détacher, depuis Catégories > Gérer.
- Totaux du parent dans Répartition, Indicateurs et la vue annuelle.
- Budget du parent comme enveloppe globale.

Exclus :
- Plus d'un niveau de sous-catégories.
- Fusion ou reclassement automatique de dépenses.
- Changement des listes de choix à l'import et sur une dépense, hormis l'ordre et le retrait (RG12).

## Règles de gestion
### Rattachement
- RG1. Une catégorie a 0 ou 1 parent.
- RG2. Un seul niveau : un parent n'a pas de parent, et une catégorie qui a des sous-catégories ne peut pas être rattachée.
- RG3. Rattacher ou détacher ne change ni les identifiants, ni les dépenses, ni les règles d'import, ni les budgets. C'est réversible.
- RG4. Une dépense peut rester classée directement sur le parent.
- RG5. Un parent qui a des sous-catégories ne peut pas être supprimé. La suppression d'une sous-catégorie suit les règles actuelles.
- RG6. Une référence à un parent inconnu est ignorée : la catégorie s'affiche au premier niveau.

### Totaux
- RG7. Montant et nombre de dépenses d'un parent = ses dépenses directes + celles de ses sous-catégories.
- RG8. Les totaux du mois et de l'année ne comptent chaque dépense qu'une fois : ils sont inchangés.
- RG9. Dans Répartition, le camembert a une part par catégorie de premier niveau.

### Budget
- RG10. Le budget du parent couvre tout le groupe. Écart budget du parent = total du groupe − budget du parent.
- RG11. Le budget d'une sous-catégorie est un repère facultatif, comparé à ses seules dépenses. Il ne s'ajoute pas à celui du parent. Un parent sans budget n'en affiche aucun, même si ses sous-catégories en ont.

### Affichage
- RG12. Dans les listes de choix et Gérer, les sous-catégories suivent leur parent, en retrait.

## Parcours utilisateur
Nominal :
1. Dans Gérer, sur la carte « Boulangerie », choisir « Snacks » dans « Catégorie parente ».
2. Faire de même pour « Plats à emporter ».
3. Dans Répartition, « Snacks » affiche le total du groupe ; dépliée, elle montre ses sous-catégories et « Non détaillé » (dépenses directes).

Cas limites :
- Sous-catégorie sans dépense ni budget : listée à 0 € dans le détail de son parent (Répartition, Indicateurs, vue annuelle). Un parent qui a des sous-catégories se déplie toujours comme un groupe quand sa ligne est visible. « Non détaillé » et le camembert ne changent pas. (Amendé le 2026-12-31 après test.)
- Somme des budgets des sous-catégories supérieure à celui du parent : acceptée, sans blocage.
- Mois clôturé : le rattachement reste possible, car il ne touche aucune dépense. Les vues des mois passés sont regroupées aussi.

## Design
Design validé. Aucune maquette externe.

```
Gérer (carte)                      Répartition
┌──────────────────────────┐       ▾ 🍿 Snacks             180 €   45 %
│ 🥡 Plats à emporter      │           ☕ Boulangerie       110 €
│ Catégorie parente        │           🥡 Plats à emporter   40 €
│ [ Snacks            ▾ ]  │           Non détaillé          30 €
│ Budget mensuel     40 €  │       ▸ 🍽️ Restau              90 €
└──────────────────────────┘
```

États :
- Sans parent : « Aucune ».
- Catégorie ayant des sous-catégories : champ désactivé, infobulle « A déjà des sous-catégories ».
- Groupe : replié par défaut dans Répartition, Indicateurs et la vue annuelle.

## Impact technique
- Schéma : colonne `parent_id text` facultative sur `categories` (migration additive, à appliquer avant de publier l'application), types mis à jour.
- Domaine : `Category.parentId`, règles RG1, RG2 et RG6, agrégation dans `categories.ts`, `categoryIndicators.ts` et les calculs annuels.
- Application : action de rattachement, blocage de suppression.
- Infrastructure : lecture et écriture de `parent_id`.
- Présentation : `Categories.tsx`, `YearCategories.tsx`, listes de choix (`Expenses.tsx`, `ImportRow.tsx`, `ImportWizard.tsx`).
- Interactions : la copie de budgets (specs 0057 et 0067) reste par catégorie.

## Critères d'acceptation
(T) : couvert par un test automatisé.

- CA1 (T). Given Boulangerie avec des dépenses, When je la rattache à Snacks, Then ses dépenses, budgets et identifiant sont inchangés.
- CA2 (T). Given 30 € sur Snacks et 110 € sur Boulangerie, Then Snacks totalise 140 € et le total du mois est inchangé.
- CA3 (T). Given une catégorie ayant des sous-catégories, When je la rattache, Then refus.
- CA4 (T). Given une sous-catégorie comme parent visé, Then refus ; de même pour soi-même.
- CA5 (T). Given un parent avec sous-catégories, When je le supprime, Then refus.
- CA6 (T). Given un budget de 150 € sur Snacks et 60 € sur Boulangerie, Then l'écart de Snacks se calcule sur 150 €.
- CA7 (T). Given je détache Boulangerie, Then les vues redeviennent celles d'avant.
- CA8 (T). Given un rattachement, When la page est rechargée, Then il est conservé.
- CA9. Given un groupe en 1440 px, Then il se déplie sans débordement.

## Questions ouvertes
Aucune. Design : maquette texte ci-dessus, validée. Groupes repliés par défaut.
