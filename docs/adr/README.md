# Architecture Decision Records (ADR)

Une ADR trace une décision technique pertinente à long terme, prise d'un commun accord avec le développeur. Elles sont versionnées et écrites par l'agent `implementer`.

Fichier : `docs/adr/NNNN-<slug-kebab-case>.md` (numéro à 4 chiffres, croissant). Une ADR acceptée ne se modifie pas : on en écrit une nouvelle qui la remplace.

La décision de départ (clean architecture, contexte React, etc.) est dans la section 6 de [`../architecture.md`](../architecture.md).

Dernière ADR : [0048 — Source d'une dépense prévue par un champ `savingsKey`](0048-source-d-une-depense-prevue-par-un-champ-savingskey.md). L'ADR [0045 — Edge Functions Supabase pour les appels à des API tierces](0045-edge-functions-supabase-pour-les-api-tierces.md) est remplacée par la 0046. L'ADR 0046 est elle-même obsolète depuis le retrait du bilan annuel (spec 0058).

## Gabarit

```markdown
# NNNN — <Décision en une phrase>

- Statut : proposée | acceptée | remplacée par NNNN
- Date : AAAA-MM-JJ
- Spec liée : [NNNN-slug](../specs/NNNN-slug.md)

## Contexte
Le problème et les contraintes.

## Décision
Ce qui est retenu, et pourquoi.

## Alternatives écartées
Option, raison du rejet.

## Conséquences
Positives, négatives, ce qu'il faudra surveiller.
```
