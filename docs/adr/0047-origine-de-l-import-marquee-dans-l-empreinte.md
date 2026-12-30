# 0047 — L'origine d'un import est marquée dans l'empreinte, et un doublon entre formats se reconnaît sans le libellé

- Statut : proposée
- Date : 2026-12-29
- Spec liée : [0059-import-releves-credit-agricole-boursobank](../specs/0059-import-releves-credit-agricole-boursobank.md)

Complète les ADR [0010](0010-deduplication-de-l-import-par-compte-d-import-empreinte-et-rang.md) et [0013](0013-import-linxo-multi-comptes.md).

## Contexte

Trois exports sont lus (Linxo, Crédit Agricole, BoursoBank). La même opération n'a pas le même texte d'un format à l'autre. Une ligne Linxo doit être comparée à ce qui vient d'un relevé, pas aux autres lignes Linxo (CA21). La spec exclut toute migration.

## Décision

- L'empreinte d'un relevé est `ca#` ou `bb#`, puis sens (crédit), date, montant et texte brut de la banque normalisé. Le libellé calculé n'y entre pas. L'empreinte Linxo ne change pas.
- La marque dit d'où vient une écriture enregistrée, sans colonne en plus.
- « Doublon » : même compte de l'app, date bancaire, sens et montant au centime. Une opération enregistrée désigne au plus une ligne de relevé et une ligne Linxo ; les correspondances exactes sont servies d'abord.

## Alternatives écartées

- Colonne « format d'import » : demande une migration, exclue par la spec.
- Deviner l'origine d'après la forme du texte : fragile.
- Comparer les libellés : ils diffèrent d'un format à l'autre.

## Conséquences

- Les lignes déjà importées restent reconnues.
- La marque est enregistrée en base : la changer après le premier import ferait perdre la reconnaissance « Déjà importée ».
- Deux achats distincts de même montant le même jour ne sont pas distinguables à coup sûr : le doublon reste cochable.
