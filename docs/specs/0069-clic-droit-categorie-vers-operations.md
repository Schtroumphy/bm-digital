# 0069 — Clic droit sur une catégorie : voir ses opérations

- Statut : implémentée
- Date : 2026-12-31
- Branche prévue : feat/clic_droit_categorie_vers_operations

## Contexte et objectif
Besoin : « Au clic droit sur une catégorie dans le premier onglet d'analyse, être redirigé vers les opérations filtrées ».

L'écran Analyse (titre « Catégories ») s'ouvre sur l'onglet « Indicateurs ». On y voit le montant d'une catégorie, mais on ne peut que déplier ses écritures sur place. Objectif : passer en un geste à l'écran Opérations, filtré sur cette catégorie, pour vérifier ou reclasser les dépenses.

Précision du développeur : « Le filtre sur une catégorie doit comprendre ses catégories enfants également (redirection ou filtrage manuel) ».

## Périmètre
Inclus :
- Clic droit sur une ligne du tableau « Par catégorie » de l'onglet « Indicateurs ».
- Arrivée sur Opérations, au mois affiché, filtré sur la catégorie de la ligne.
- Filtre d'une catégorie parente avec ses sous-catégories, à l'arrivée comme au choix manuel dans Opérations.
- Lignes « Non détaillé » et « Sans catégorie ».

Exclus :
- Clic droit dans « Répartition », « Gérer » et la vue annuelle.
- Clic droit sur les cartes « Plus forte hausse » et « Plus forte baisse ».
- Tout changement des montants, des indicateurs et des données.

## Règles de gestion
### Clic droit
- RG1. Un clic droit n'importe où sur une ligne du tableau ouvre directement Opérations, à la place du menu du navigateur.
- RG2. Le clic gauche et le bouton qui déplie la ligne ne changent pas.
- RG3. Opérations s'ouvre sur l'onglet « Opérations », au même mois, avec le seul filtre de catégorie actif. Le filtre se voit et se retire avec la liste « Toutes les catégories ».

### Filtre par catégorie
- RG4. Catégorie sans sous-catégorie, ou sous-catégorie : ses seules dépenses.
- RG5. Catégorie parente, à l'arrivée par clic droit comme au choix dans la liste d'Opérations : ses dépenses directes et celles de ses sous-catégories.
- RG6. Ligne « Non détaillé » : les dépenses directes du parent uniquement.
- RG7. Ligne « Sans catégorie » : le filtre « Sans catégorie » est actif.
- RG8. La liste montre toutes les dépenses de la catégorie, y compris hors budget, avec leur mention existante. Son total peut donc dépasser le montant de la ligne.
- RG9. L'icône « Voir les dépenses » de « Gérer » suit la même règle que RG4 et RG5 : sur une catégorie parente, elle inclut les sous-catégories. Le compteur « N dépenses directes » de la carte ne change pas.

### Retour
- RG10. Le bouton « Retour · Catégories » déjà utilisé ailleurs ramène à l'onglet « Indicateurs » du mois d'origine, groupes repliés et tri par défaut.
- RG11. La navigation fonctionne aussi sur un mois clôturé ; les règles de modification d'Opérations ne changent pas.

## Parcours utilisateur
Nominal :
1. Analyse, onglet « Indicateurs ».
2. Clic droit sur la ligne « Snacks ».
3. Opérations s'ouvre, filtré sur Snacks et ses sous-catégories.
4. « Retour · Catégories » ramène à l'analyse.

Filtrage manuel : dans Opérations, choisir « Snacks » dans la liste des catégories montre Snacks et ses sous-catégories.

Cas limites :
- Sous-catégorie dans un groupe déplié : filtre sur cette sous-catégorie seule.
- Ligne à 0 € (budget sans dépense, sous-catégorie vide) : Opérations s'ouvre et affiche « Aucune opération ne correspond aux filtres. » (ou « Aucune opération saisie ce mois-ci. » si le mois est vide).
- Clic droit sur la liste d'écritures dépliée, l'en-tête du tableau ou les cartes du haut : menu habituel du navigateur.
- Changement de mois sur Opérations : le filtre reste ; « Retour » revient au mois d'origine.

## Design
Aucune maquette externe. Design ci-dessous validé par le développeur, avec l'infobulle. Aucun nouvel élément permanent à l'écran.

```
Analyse > Indicateurs                          Opérations (après clic droit sur Snacks)
┌ Par catégorie ───────────────────────┐       Opérations de décembre 2026
│ ● 🍿 Snacks     180 €  150 €  …   ▾  │       [Opérations] [Transferts]  [Recherche…]
│    ● Boulangerie 110 €  …         ▸  │  ──►  [Tous les comptes] [● 🍿 Snacks ▾] …
│    ● Non détaillé 30 €  …         ▸  │       3 opérations filtrées · Total dépenses 180 €
│ ● 🍽️ Restau      90 €  …          ▸  │
└──────────────────────────────────────┘                          [‹ Retour · Catégories]
```

États :
- Survol d'une ligne : infobulle « Clic droit : voir les opérations » sur le nom, à la suite du nom complet.
- « Non détaillé » : la liste de catégories affiche « Snacks · Non détaillé ».
- Résultat vide : message existant d'Opérations.

Réutilisé : liste de filtre des catégories, filtre « Sans catégorie », bouton « Retour ».

## Impact technique
- Domaine : sélection des écritures d'un groupe (catégorie et ses sous-catégories) ou des seules directes.
- Application, infrastructure, schéma Supabase, `BudgetData` : aucun changement.
- Présentation : `Categories.tsx` (clic droit dans « Indicateurs »), `Expenses.tsx` (filtre de catégorie avec groupe et « Non détaillé »), `App.tsx` déjà prêt pour la redirection et le retour.
- Aucune dépendance ajoutée.

## Critères d'acceptation
(T) : couvert par un test automatisé.

- CA1 (T). Given « Indicateurs » sur un mois, When je fais un clic droit sur « Restau » (sans sous-catégorie), Then Opérations s'ouvre sur ce mois avec les seules opérations de Restau.
- CA2 (T). Given Snacks avec 30 € directs et 110 € sur Boulangerie, When clic droit sur Snacks, Then les deux apparaissent (total 140 €).
- CA3 (T). Given le même groupe, When je choisis « Snacks » dans la liste des catégories d'Opérations, Then les deux apparaissent (total 140 €).
- CA4 (T). Given le même groupe déplié, When clic droit sur Boulangerie, Then seuls les 110 € apparaissent.
- CA5 (T). Given le même groupe, When clic droit sur « Non détaillé », Then seuls les 30 € apparaissent.
- CA6 (T). Given des dépenses sans catégorie, When clic droit sur « Sans catégorie », Then le filtre « Sans catégorie » est actif.
- CA7 (T). Given une dépense hors budget sur Restau, When clic droit sur Restau, Then elle apparaît avec la mention « Hors budget ».
- CA8 (T). Given une ligne, When clic droit, Then le menu du navigateur ne s'ouvre pas ; When clic sur le chevron, Then la ligne se déplie comme avant.
- CA9 (T). Given une arrivée par clic droit, When je clique « Retour · Catégories », Then je reviens sur « Indicateurs » au mois d'origine.
- CA10 (T). Given une arrivée par clic droit, When je choisis « Toutes les catégories », Then toutes les opérations du mois réapparaissent.
- CA11 (T). Given le même groupe, When je clique « Voir les dépenses » sur Snacks dans « Gérer », Then les dépenses directes et celles de Boulangerie apparaissent (total 140 €).
- CA12. Given 1440 px, Then aucun nouvel élément ne décale le tableau.

## Questions ouvertes
Aucune.
