# 0065 — Ajouts hors budget dans la clôture de l'année

- Statut : implémentée
- Date : 2026-12-30
- Branche : feat/ajouts_hors_budget_cloture (à partir de `develop`)

## Contexte et objectif

L'écran « Clôture de l'année » liste les soldes des comptes, épargnes, enveloppes et investissements suivis par l'application. L'argent mis de côté en dehors du budget (défis d'épargne et autres épargnes, en espèces ou en virtuel) n'y apparaît pas.

Objectif : noter ces sommes dans la clôture, en précisant pour chacune « Virtuel » ou « Espèces », et rappeler ce qui a été noté les années précédentes.

Vocabulaire : ces ajouts sont sans rapport avec le marquage « hors budget » d'une opération (spec 0031), qui retire une opération des chiffres du mois.

## Périmètre

Inclus :
- Une section « Ajouts hors budget » dans l'écran Clôture.
- Ajouter, modifier, supprimer un ajout.
- Le choix « Virtuel » ou « Espèces » sur chaque ajout, et les totaux correspondants.
- Un total « Reporté » des ajouts des années précédentes.
- La sauvegarde des ajouts.

Exclus :
- Tout effet sur les soldes des comptes, des enveloppes (virtuel et espèces), des épargnes, sur la « Base reportée au 1er janvier » et sur les bases de janvier.
- Tout affichage ou effet ailleurs que dans la Clôture (tableau de bord, patrimoine, objectifs, budget).
- Le rattachement à un compte ou à une enveloppe.
- La recopie d'un ajout d'une année sur l'autre.
- La date, la note, l'import et l'export CSV, le suivi de la progression d'un défi.

## Règles de gestion

Ajouts
- RG1. Un ajout appartient à une année : celle de la clôture où il est saisi.
- RG2. Un ajout a un libellé, un montant et un type « Virtuel » ou « Espèces ».
- RG3. Le libellé est obligatoire, sans espaces au début ni à la fin.
- RG4. Le montant est strictement positif, au centime.
- RG5. Le type est obligatoire et aucun n'est présélectionné.
- RG6. La section liste les ajouts de l'année affichée, dans l'ordre de saisie.

Totaux
- RG7. La section affiche, pour l'année affichée, le total « Virtuel », le total « Espèces » et le total des ajouts.
- RG8. Le total « Reporté » est la somme des ajouts de toutes les années antérieures à l'année affichée. Il est calculé, jamais saisi, et ne crée aucune ligne dans l'année affichée. Une correction faite sur une année antérieure le met à jour.
- RG9. La « Base reportée au 1er janvier » et les totaux des groupes existants ne changent pas. Le panneau latéral affiche à part « Ajouts hors budget », « Reporté » et « Total avec les ajouts ».
- RG10. « Total avec les ajouts » = base reportée au 1er janvier + ajouts de l'année + reporté. L'argent d'un défi dépensé depuis y reste compté, sauf si son année est rouverte et corrigée.
- RG11. Sans aucun ajout ni reporté, ces lignes du panneau latéral sont masquées. La ligne « Reporté » est masquée quand il vaut 0.
- RG12. Un ajout ne compte pas dans le nombre de « soldes ajustés ».

Modification et clôture
- RG13. Tant que l'année n'est pas clôturée, ses ajouts sont modifiables et supprimables. La suppression demande une confirmation.
- RG14. Année clôturée : ses ajouts sont en lecture seule (ni ajout, ni modification, ni suppression). La réouverture les rend modifiables.
- RG15. Clôturer ou rouvrir l'année ne crée, ne modifie et ne supprime aucun ajout.
- RG16. La section suit la même règle que le reste de l'écran : elle n'est disponible qu'une fois le mois de décembre de l'année créé.

## Parcours utilisateur

Nominal :
1. J'ouvre Clôture sur 2026. Sous les groupes existants, la section « Ajouts hors budget » est vide.
2. Je saisis « Défi 52 semaines », 1 378 €, « Espèces », puis « Ajouter ».
3. Je saisis 200 € en virtuel. Les totaux Virtuel, Espèces et le total se mettent à jour.
4. Je clôture l'année : les ajouts restent visibles et verrouillés.
5. Plus tard, sur la clôture 2027, « Reporté » affiche 1 578 €.

Cas limites :
- Libellé vide, montant vide, nul, négatif ou illisible, type non choisi : « Ajouter » est inactif, rien n'est enregistré.
- Montant à plus de deux décimales (« 1.378 », « 1,378 ») : illisible, à l'ajout comme à la modification. Il n'est pas arrondi.
- Modification qui viderait le libellé ou rendrait le montant invalide : refusée, l'ancienne valeur reste.
- Suppression annulée à la confirmation : rien ne change.
- Décembre de l'année pas encore créé : l'écran garde son message actuel, sans la section.
- Changement d'année : la liste ne montre que les ajouts de l'année affichée ; les années antérieures n'apparaissent que dans « Reporté ».

## Design

Aucune maquette. La section se place dans la colonne principale, sous les groupes existants. Les totaux figurent aussi dans le panneau latéral.

Exemple sur la clôture 2027 :

```
┌ [+] Ajouts hors budget ─────────────────────────────────────────────┐
│ Libellé                        Type             Montant             │
│ Défi 100 enveloppes            (Espèces)          500,00 €    [x]   │
│ Cagnotte en ligne              (Virtuel)          300,00 €    [x]   │
│ Virtuel 300,00 € · Espèces 500,00 €           Total 800,00 €        │
│ Reporté des années précédentes                     1 578,00 €       │
│ [ Libellé            ] (Virtuel) (Espèces) [ Montant ]  [Ajouter]  │
└─────────────────────────────────────────────────────────────────────┘

Panneau latéral
  Base reportée au 1er janvier 2028      12 000,00 €   (inchangé)
  légende des groupes                                  (inchangée)
  Ajouts hors budget                        800,00 €
  Reporté                                 1 578,00 €
  Total avec les ajouts                  14 378,00 €
```

États :
- Vide : « Aucun ajout hors budget pour <année>. » et la ligne de saisie ; « Reporté » affiché s'il n'est pas nul.
- Rempli : la liste et les totaux.
- Édition : clic sur le libellé, le type ou le montant d'une ligne.
- Erreur : « Ajouter » inactif tant que la saisie est incomplète.
- Année clôturée : liste et totaux sans ligne de saisie ni bouton de suppression.

Réutilisation : `panel-lg`, `group-head`, `block-icon`, `toneVars` (teinte distincte des quatre groupes), `close-row`, `close-total`, `EditableAmount`, choix « Virtuel / Espèces » comme dans l'écran Saisie, `Icon`.

## Impact technique

- Domaine : une liste d'ajouts dans `BudgetData` (identifiant, année, libellé, montant, type `PayMode`), absente = aucune. Totaux et « Reporté » calculés, jamais stockés. `Ledger` et `closingView` : montants existants inchangés.
- Application : actions ajouter, modifier, supprimer, refusées sur une année clôturée. Test de contrat du port de sauvegarde complété.
- Infrastructure : sauvegarde Supabase des ajouts, par une migration additive (avec les mêmes règles d'accès par utilisateur que les autres données). La migration doit être appliquée avant la mise en service.
- Présentation : `Closing.tsx` (section et panneau latéral), styles existants.

## Critères d'acceptation

(T) = test automatisé (Vitest). Les autres sont vérifiés à la relecture de l'écran.

- CA1 (T). Given une année non clôturée, When j'ajoute « Défi », 100 €, « Espèces », Then l'ajout est enregistré sur cette année avec ces valeurs.
- CA2 (T). Given un libellé vide, un montant inférieur ou égal à 0, ou aucun type, When je tente d'ajouter, Then rien n'est enregistré.
- CA3 (T). Given 200 € en virtuel et 1 378 € en espèces sur une année, Then les totaux sont 200 €, 1 378 € et 1 578 €.
- CA4 (T). Given des ajouts, Then les soldes, les totaux des groupes, la base reportée, les bases de janvier suivant, le patrimoine et le nombre de soldes ajustés sont identiques à ceux sans ajout.
- CA5 (T). Given 100 € d'ajouts en 2026 et 50 € en 2027, When je regarde 2028, Then la liste est vide et « Reporté » vaut 150 € ; sur 2027 il vaut 100 € ; sur 2026 il vaut 0.
- CA6 (T). Given une année clôturée, When je tente d'ajouter, de modifier ou de supprimer, Then c'est refusé.
- CA7 (T). Given une année avec des ajouts, When je la clôture puis la rouvre, Then les ajouts sont inchangés et de nouveau modifiables.
- CA8 (T). Given un ajout, When je le modifie puis le supprime, Then la sauvegarde rechargée reflète chaque état (test de contrat).
- CA9 (T pour les montants). Given une base de 12 000 €, 800 € d'ajouts sur l'année et 1 578 € reportés, Then « Total avec les ajouts » vaut 14 378 €. Given des ajouts ou un reporté, Then le panneau latéral affiche « Ajouts hors budget » et « Total avec les ajouts » selon RG10, et « Reporté » s'il n'est pas nul ; sans ajout ni reporté, ces lignes sont absentes.
- CA10. Given la suppression d'un ajout, Then une confirmation est demandée ; si je l'annule, l'ajout reste.
- CA11. Given décembre non créé, Then ni la section ni ses totaux ne sont affichés.
- CA12. Given un écran de 1440 px, Then la section s'affiche dans la colonne principale sans défilement horizontal.

## Questions ouvertes

Aucune. Q12 tranchée le 2026-12-30 : « Total avec les ajouts » comprend le « Reporté » (RG10).
