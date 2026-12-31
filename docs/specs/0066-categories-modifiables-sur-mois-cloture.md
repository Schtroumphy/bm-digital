# 0066 — Catégorie modifiable sur un mois clôturé

- Statut : validée
- Date : 2026-12-31
- Branche prévue : feat/categories_sur_mois_cloture

## Contexte et objectif
La spec 0046 (RG10) interdit de changer la catégorie d'une dépense d'un mois clôturé sans rouvrir ce mois. Or seul le dernier mois clôturé peut être rouvert : classer une ancienne dépense est lourd.

Le développeur veut pouvoir classer les dépenses des mois clôturés tant que leur année n'est pas clôturée. La catégorie ne change aucun montant, solde ou report : elle ne sert qu'à l'analyse des dépenses.

## Périmètre
Inclus :
- Changer ou retirer la catégorie d'une dépense d'un mois clôturé d'une année encore ouverte, depuis la liste des opérations (pastille de la ligne et classement groupé).

Exclus :
- Année clôturée : elle reste en lecture seule, catégories comprises.
- Toute autre modification sur un mois clôturé (libellé, montant, date, imputation, compte, ajout, suppression) : reste refusée.
- La fenêtre « Modifier » et le formulaire d'ajout : toujours indisponibles sur un mois clôturé.
- La gestion de la liste des catégories et des budgets par catégorie : déjà possible à tout moment (spec 0046 RG4 et RG5, spec 0054).
- Les règles automatiques de catégorie (spec 0053) : non modifiées par cette spec.

## Règles de gestion
- RG1. La catégorie d'une dépense catégorisable (`var`, `env`, `fix`, `epd`) peut être choisie, changée ou retirée même si son mois est clôturé, tant que l'année de ce mois n'est pas clôturée. Remplace, pour ces mois, la RG10 et l'hypothèse H2 de la spec 0046, et la partie « mois clôturé » de ses RG12 et RG24.
- RG2. Année clôturée : comportement actuel conservé. Le changement de catégorie est refusé, à l'unité comme en groupé, que le mois soit lui-même marqué clôturé ou non.
- RG3. Le changement ne modifie que la catégorie. Le mois reste clôturé et aucun montant, solde, report ni relevé ne change.
- RG4. Sur un mois clôturé d'une année ouverte, le classement groupé traite les écritures comme sur un mois ouvert. Seules les écritures non catégorisables sont ignorées. Message : « N écritures classées, M ignorées (type non catégorisable) ».
- RG5. La répartition par catégorie, son détail, le bilan annuel et le nombre de dépenses associées à une catégorie reflètent le changement immédiatement.
- RG6. Sur un mois clôturé, toutes les autres actions restent comme aujourd'hui : « Supprimer la sélection » et le choix du compte restent désactivés, « Modifier » et « Supprimer » restent masqués.
- RG7. Barre de sélection d'un mois clôturé d'une année ouverte : le texte « Mois clôturé : seule la catégorie reste modifiable » remplace « Mois clôturé : rouvrir le mois pour modifier ». Sur une année clôturée, le texte actuel est conservé.

## Parcours utilisateur
Nominal :
1. Le développeur affiche un mois clôturé (année ouverte) dans Saisie / Opérations.
2. Il clique la pastille « Sans catégorie » d'une dépense et choisit « Alimentation » : c'est enregistré.
3. Il coche plusieurs dépenses, choisit « Transport » et clique « Classer » : toutes les dépenses catégorisables sont classées.

Cas limites :
- Sélection mêlant dépenses et entrées d'argent : les entrées sont ignorées et comptées dans le message.
- Retrait de la catégorie (« Sans catégorie ») : accepté.
- Reclasser la dernière dépense d'une catégorie, même sur un mois clôturé : la catégorie devient supprimable (spec 0046, RG5).
- Catégorie portée par une dépense d'une année clôturée : elle reste non supprimable, puisque cette dépense ne peut pas être reclassée.
- Entrées d'argent, sorties d'épargne : toujours « — ».

## Design
Design proposé, validé par le développeur (pas de maquette). Aucun nouvel écran ni composant : la pastille `CategorySelect` et la barre de sélection existantes (spec 0046) deviennent actives sur un mois clôturé d'une année ouverte.

Mois clôturé, année ouverte :

```
Opérations de octobre 2026
┌ 2 sélectionnées · 84,30 € ──────────────────────────────────────────────┐
│ [Désélectionner] [Exporter la sélection] [Supprimer la sélection (grisé)]│
│ [Transport ▾] [Classer 2 écritures]   ← actifs                           │
│ Mois clôturé : seule la catégorie reste modifiable                       │
└─────────────────────────────────────────────────────────────────────────┘
☑  04/10  Courses     Courses    (● Alimentation)  ← cliquable   42,10 €
☑  06/10  Essence     Voiture    (○ Sans catégorie) ← cliquable  42,20 €
```

Année clôturée (inchangé) :
- Pastilles de catégorie désactivées, avec l'infobulle « Rouvrir le mois pour modifier ».
- Barre de sélection : liste et « Classer » désactivés, « Supprimer la sélection » grisé, texte « Mois clôturé : rouvrir le mois pour modifier ».

Autres états :
- Vide : inchangé (« Aucune opération saisie ce mois-ci. »).
- Erreur : aucun nouvel état.
- Après classement groupé : message de RG4.

## Impact technique
- Domaine : aucun changement de type ni de calcul.
- Application : le changement de catégorie (unitaire et groupé) ne refuse plus que les années clôturées ; message du classement groupé ajusté. La modification complète d'une écriture reste refusée sur tout mois clôturé.
- Infrastructure, schéma Supabase : aucun changement. Les migrations ne contiennent aucun blocage lié à la clôture.
- Import CSV : aucun changement (il ne modifie pas les écritures des mois clôturés).
- Présentation : écran Saisie. La pastille, la liste et le bouton de classement groupé ne sont désactivés que sur une année clôturée ; texte de la barre de sélection selon RG7.
- Tests : les cas existants qui attendent un refus sur mois clôturé (CA6 et CA7 de la spec 0046) sont à adapter.
- Documentation : spec 0046 (RG10, RG12, RG24, H2) et `docs/architecture.md` (« refus sur mois clôturé ») à mettre à jour.

## Critères d'acceptation
(T) : couvert par un test automatisé. Sauf mention contraire, « mois clôturé » désigne un mois clôturé d'une année encore ouverte.
- CA1 (T). Given une dépense `var`, `env`, `fix` ou `epd` d'un mois clôturé, When je choisis, change ou retire sa catégorie, Then c'est enregistré et le mois reste clôturé.
- CA2 (T). Given une dépense d'une année clôturée (mois marqué clôturé ou non), When je tente de choisir, changer ou retirer sa catégorie, Then c'est refusé et la catégorie est inchangée.
- CA3 (T). Given 5 écritures sélectionnées d'un mois clôturé dont 1 non catégorisable, When j'applique « Transport », Then 4 sont modifiées et le message indique 1 ignorée « (type non catégorisable) ».
- CA4 (T). Given des écritures d'une année clôturée, When je leur applique une catégorie en groupé, Then aucune n'est modifiée et toutes sont comptées comme ignorées.
- CA5 (T). Given une dépense d'un mois clôturé, When je change sa catégorie, Then tous ses autres champs, les soldes et les reports sont identiques.
- CA6 (T). Given une dépense d'un mois clôturé, When je tente de la modifier (libellé, montant, date, imputation) ou de la supprimer, Then c'est refusé comme aujourd'hui.
- CA7 (T). Given une entrée `rev`, `envin`, `accin` ou une sortie `epa` d'un mois clôturé, When je tente de lui donner une catégorie, Then c'est refusé.
- CA8. Given un mois clôturé affiché dans Saisie, When je regarde la liste et sélectionne des écritures, Then les pastilles de catégorie, la liste groupée et « Classer » sont actifs, « Supprimer la sélection » reste grisé et le texte « Mois clôturé : seule la catégorie reste modifiable » est affiché.
- CA9. Given un mois d'une année clôturée affiché dans Saisie, When je regarde la liste et sélectionne des écritures, Then les pastilles de catégorie, la liste groupée et « Classer » sont désactivés et le texte « Mois clôturé : rouvrir le mois pour modifier » est affiché.
- CA10 (T). Given un mois clôturé, When je classe une dépense « Sans catégorie », Then la répartition du mois l'affiche dans la catégorie choisie.

## Questions ouvertes
Aucune.
