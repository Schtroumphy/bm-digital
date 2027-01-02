# 0050 — Archiver une enveloppe à partir d'un mois

- Statut : acceptée
- Date : 2027-01-01
- Spec liée : [0070-arreter-une-enveloppe-a-la-cloture](../specs/0070-arreter-une-enveloppe-a-la-cloture.md)

## Contexte

Une enveloppe peut ne plus servir à partir d'un mois, sans que son passé disparaisse. La supprimer la retire de partout. `BankAccount.archived` vaut pour tous les mois.

## Décision

- L'enveloppe porte `archive = { from, removed }` : le mois d'archive et les montants retirés du modèle et des mois, à rendre au désarchivage.
- Une seule règle dit si elle est là au mois M : `isEnvelopeActive`.
- L'application ne crée aucun virement. La Provision est calculée : un vrai virement parti d'une enveloppe archivée (daté du mois précédant l'archive ou après) la fait baisser, et monter celle qui reçoit.
- Un virement d'un mois clôturé entrant dans ce champ compte aussi. « Un mois clôturé n'est jamais modifié » (RG3) protège ses données, pas les Provisions, qui sont calculées.
- La clôture de l'année est bloquée tant qu'il reste une Provision positive hors espèces.
- Enregistrement : une colonne `envelopes.archive` en jsonb.

## Alternatives écartées

- Arrêt décidé à la clôture, avec destination et transfert automatique : refusé par le développeur (aucun transfert fictif ni enregistré).
- Archiver le compte (`BankAccount.archived`) : l'enveloppe disparaîtrait aussi du passé.
- Garder les allocations et les ignorer à la lecture : chaque calcul devrait penser à les filtrer.

## Conséquences

- Les calculs existants ne changent pas pour une enveloppe non archivée.
- Tout nouvel écran qui liste des enveloppes doit passer par `activeEnvelopes`.
- Le modèle perd l'enveloppe dès l'archivage : un mois antérieur au mois d'archive créé ensuite depuis le modèle ne lui donne rien.
- La migration doit être appliquée avant la mise en service.
- Archiver ou désarchiver peut changer les Provisions affichées d'un mois clôturé, sans modifier ses données. L'alternative (ne rien compter sur un mois clôturé) a été écartée par le développeur.
