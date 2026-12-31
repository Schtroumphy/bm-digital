# 0049 — Hiérarchie de catégories par un `parent_id`, totaux recalculés à la lecture

- Statut : acceptée
- Date : 2026-12-31
- Spec liée : [0068-sous-categories](../specs/0068-sous-categories.md)

## Contexte
Des catégories sont en réalité des sous-catégories d'une autre (« Boulangerie » dans « Snacks »). Il faut voir le total du groupe sans reclasser de dépense, sans toucher aux règles d'import ni aux budgets, et pouvoir revenir en arrière.

## Décision
- Un champ facultatif `Category.parentId`, enregistré dans la colonne `categories.parent_id` **sans clé étrangère**, comme `category_id` ([ADR 0039](0039-categories-de-depenses-table-dediee.md)). L'application refuse de supprimer un parent, et une référence à un parent inconnu est ignorée à la lecture.
- **Un seul niveau** : un parent n'a pas de parent, et une catégorie qui a des sous-catégories ne peut pas être rattachée.
- **Totaux recalculés à la lecture** par le domaine : rien n'est stocké, chaque écriture garde sa catégorie.
- **Budget du parent en enveloppe globale** : il est comparé au total du groupe. Le budget d'une sous-catégorie est un repère comparé à ses seules dépenses et ne s'ajoute pas à celui du parent.

## Alternatives écartées
- Fusionner les catégories ou reclasser les dépenses sur le parent : le détail est perdu et le retour en arrière impossible.
- Clé étrangère sur `parent_id` : elle imposerait un ordre d'écriture entre lignes d'une même table dans la sauvegarde par diff, et s'écarterait de la convention des catégories.
- Plusieurs niveaux : arbre et cycles à gérer, sans besoin exprimé.
- Budget du parent égal à la somme des budgets des sous-catégories : les dépenses directes du parent n'auraient pas de budget, et un budget global saisi à la main serait impossible.

## Conséquences
- Positives : rattacher ou détacher ne modifie qu'un champ, même avec des mois clôturés ; les vues passées sont regroupées aussi.
- Négatives : la base ne garantit pas la cohérence, les règles de lecture (`parentIdOf`) doivent être utilisées partout ; la somme des budgets des sous-catégories peut dépasser celui du parent, sans blocage.
- À surveiller : la migration doit être appliquée avant de publier l'application.
