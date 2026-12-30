# 0048 — Une dépense prévue payée par une épargne porte la clé de la ligne dans un champ à part

- Statut : acceptée
- Date : 2026-12-30
- Spec liée : [0062-previsionnel-epargne-moyen-terme](../specs/0062-previsionnel-epargne-moyen-terme.md)

## Contexte
Une dépense prévue ne désignait qu'une enveloppe (`PlannedItem.envelopeId`, colonne `planned_items.envelope_id` non nulle). Elle doit pouvoir désigner à la place une ligne d'épargne moyen terme. Une ligne n'est pas une entité unique en base : elle existe dans chaque mois et dans le modèle, reliée par sa clé stable. Supprimer une ligne ne doit pas supprimer la dépense.

## Décision
`PlannedItem` gagne un champ facultatif `savingsKey` (colonne `planned_items.savings_key`, nullable, sans clé étrangère). Quand il est posé, la source est cette ligne et `envelopeId` est vide. `setPlannedSource` (`application/planned.ts`) tient cette exclusivité.

La migration ne fait qu'ajouter une colonne : les lignes existantes ne changent pas, et les calculs d'enveloppes, qui filtrent sur `envelopeId`, ignorent d'eux-mêmes les dépenses financées par une épargne.

## Alternatives écartées
- **Type de source explicite** (`source: { kind: 'envelope', id } | { kind: 'savings', key }`, avec une colonne de type) : l'exclusivité serait garantie par le type, mais il faudrait convertir les données existantes et modifier tous les calculs d'enveloppes.
- **`envelope_id` nullable** (l'un des deux champs renseigné, l'autre nul) : modifie une colonne existante et le type `envelopeId`, alors que la valeur vide désigne déjà « aucune enveloppe ».

## Conséquences
- Positives : migration additive, réversible par `drop column` ; calculs d'enveloppes inchangés.
- Négatives : ni le type ni la base n'interdisent de renseigner les deux champs ; tout nouveau changement de source doit passer par `setPlannedSource`. Retirer la colonne ferait perdre la source des dépenses liées à une épargne.
- Sans clé étrangère, une clé peut ne plus correspondre à aucune ligne : la dépense s'affiche « Épargne supprimée ».
