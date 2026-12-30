# 0063 — Objectif « Fonds de secours » et indicateur du Budget

- Statut : implémentée
- Date : 2026-12-30
- Branche prévue : feat/objectif_fonds_de_secours

## Contexte et objectif
Demande du développeur : « Toujours proposer un objectifs fonds de secours sur lequel se base l'indicateur sur l'onglet budget en haut à droite pour l'avancement ».

Symptôme : le budget de janvier 2027, affiché le 30/12/2026, ne montre pas les objectifs 2027.

Causes constatées dans le code :
- Les cartes d'objectifs du Budget et du tableau de bord lisent l'année de la date du jour, pas celle du mois affiché.
- Rien n'est reporté d'une année à l'autre ; la spec 0033 (reprise des objectifs) n'est pas implémentée.
- L'indicateur prend le premier objectif « Montant sur comptes » de l'année, qui n'est pas forcément un fonds de secours.

## Périmètre
Inclus :
- Marque « fonds de secours » sur un objectif « Montant sur comptes », une par année.
- Indicateur du Budget et encart du tableau de bord basés sur cet objectif.
- Bouton « Créer » prérempli quand il manque.
- Sur le Budget et le tableau de bord, objectifs de l'année du mois affiché.

Exclus :
- Reprise des autres objectifs d'une année sur l'autre : spec 0033, livrée séparément après celle-ci.
- Création automatique, calcul d'une cible conseillée, nouveau type d'objectif.
- Retrait de la marque sans la donner à un autre objectif (elle se déplace, ou disparaît avec l'objectif supprimé).

## Règles de gestion
« Année affichée » : celle du mois affiché sur l'écran (« janvier 2027 » = 2027, quelles que soient les dates de sa période). « Année en cours » : celle de la date du jour.

Marque
- RG1. Un objectif « Montant sur comptes » peut porter la marque « fonds de secours ». Au plus un par année.
- RG2. Dans Objectifs, chaque carte « Montant sur comptes » non marquée, sur une année modifiable, propose « Utiliser comme fonds de secours ».
- RG3. Marquer un objectif, par cette action ou par la case du panneau de création, retire la marque à celui qui l'avait pour la même année. L'ancien objectif est conservé, sans autre changement.
- RG4. L'objectif « Fonds de secours » issu de la migration de la spec 0032 reçoit automatiquement la marque, une seule fois : recharger ne la remet pas si elle a été déplacée et ne recrée pas un objectif supprimé.

Affichage
- RG5. L'indicateur du Budget et l'encart du tableau de bord se basent uniquement sur l'objectif marqué. Sans objectif marqué, aucun autre ne le remplace.
- RG6. Sur le Budget, l'indicateur et la carte « Objectifs annuels » montrent l'année affichée.
- RG7. Sur le tableau de bord, l'encart du fonds de secours, la carte « Objectifs annuels » et la cible du taux d'épargne suivent l'année affichée. Le patrimoine ne change pas.
- RG8. Année suivante sans aucun mois commencé : tout objectif « Montant sur comptes », dont le fonds de secours, montre le solde actuel des comptes cochés (soldes du dernier mois commencé), et non 0 €.
- RG9. Année affichée au-delà de l'année suivante : « — » sans bouton.
- RG10. Fonds de secours sans compte coché : « À définir », avec « Choisir les comptes ».
- RG11. « Voir les objectifs » et « Choisir les comptes » ouvrent l'écran Objectifs sur l'année affichée. Si l'écran ne propose pas cette année, il ouvre la plus proche qu'il propose (comportement actuel).

- RG17. Sur un mois non initialisé, les deux cartes d'objectifs du Budget (fonds de secours et « Objectifs annuels ») restent actives ; le reste de l'écran demeure grisé et inactif.

Création et suppression
- RG12. Sans fonds de secours pour l'année affichée, si c'est l'année en cours ou la suivante, la carte et l'encart proposent « Créer ». Rien n'est créé sans validation du formulaire.
- RG13. Le formulaire, pour l'année affichée, est prérempli d'après le fonds de secours de l'année précédente : même nom, même cible, mêmes comptes, échéance décalée selon la RG2 de la spec 0033 (échéance située dans N-1 : même jour et mois un an plus tard ; postérieure : inchangée ; absente : vide). Sans fonds de secours l'année précédente : nom « Fonds de secours », cible et échéance vides, aucun compte coché.
- RG14. Le formulaire est modifiable avant validation et suit les contrôles de saisie de la spec 0032 (RG10). Annuler ne crée rien. L'objectif créé porte la marque.
- RG15. Le fonds de secours se supprime comme tout objectif (spec 0032, RG12). La carte le propose ensuite à nouveau.
- RG16. Année passée : lecture seule (spec 0032, RG9). Avec fonds de secours, il est affiché ; sans, « — » sans bouton.

## Parcours utilisateur
Nominal :
1. Le 30/12/2026, j'affiche le budget de janvier 2027 : la carte indique qu'il n'y a pas de fonds de secours 2027 et propose « Créer ».
2. Je clique : le formulaire est prérempli d'après 2026.
3. Je valide : la carte montre l'objectif 2027 avec le solde actuel de ses comptes.
4. Je reviens sur décembre 2026 : la carte montre le fonds de secours 2026.

Cas limites :
- Un objectif 2027 déjà créé à la main : « Utiliser comme fonds de secours » dans Objectifs.
- Aucun fonds de secours l'année précédente : formulaire non prérempli.
- Fonds de secours supprimé : la carte repropose « Créer ».
- Année passée sans fonds de secours, ou au-delà de l'année suivante : « — ».
- Aucun objectif sur l'année affichée : « Objectifs annuels » affiche « Aucun objectif <année affichée> ».

## Design
Wireframe validé par le développeur (pas de maquette fournie). Réutilise la carte du Budget (`panel kpi emergency`, `progress is-obj`), le bouton `btn-quiet is-discreet` et le panneau « Nouvel objectif » de l'écran Objectifs.

```
Chargé                        À créer                        À définir
┌─────────────────────────┐   ┌─────────────────────────┐    ┌─────────────────────────┐
│ Fonds de secours  62,0 %│   │ Fonds de secours 2027  —│    │ Fonds de secours      — │
│ 12 400 € / 20 000 €     │   │ Aucun objectif          │    │ À définir               │
│ ▓▓▓▓▓▓░░░░              │   │ [+ Créer l'objectif]    │    │ [Choisir les comptes]   │
└─────────────────────────┘   └─────────────────────────┘    └─────────────────────────┘

Sans objectif, année passée ou trop lointaine : « Fonds de secours 2025 — » sans bouton.
```
- Écran Objectifs : mention « Indicateur du Budget » sur la carte marquée ; bouton discret « Utiliser comme fonds de secours » sur les autres cartes « Montant sur comptes » (ajout demandé après le wireframe, placement proposé) ; dans le panneau de création, case « C'est mon fonds de secours » (type « Montant sur comptes »).
- L'encart du tableau de bord reprend les mêmes états.
- Erreurs de saisie : celles du panneau existant, sous le champ.

## Impact technique
- Domaine : marque sur l'objectif ; recherche du fonds de secours d'une année ; préremplissage ; marquage de l'objectif migré ; année des cartes dérivée du mois affiché ; valeur de l'année suivante sans mois commencé.
- Application : marquer un objectif, créer un objectif marqué, avec l'unicité par année.
- Infrastructure : ajout additif sur la table `goals` de Supabase ; lecture tolérante des anciennes données ; contrat du repository étendu.
- Présentation : carte et « Objectifs annuels » du Budget, tableau de bord, écran et panneau des Objectifs, ouverture de l'écran Objectifs sur une année donnée.
- Documentation : cette spec modifie la spec 0032 (RG7 et RG16) et la spec 0027 (RG14 et RG15).

## À reporter dans la spec 0033 (livraison suivante)
- Un fonds de secours déjà créé en N+1 ne bloque pas « Reprendre ceux de N » (amende sa RG4).
- La reprise ne crée pas de second fonds de secours ; s'il n'existe pas en N+1, la copie de celui de N garde la marque.
- Le sort du bandeau « Préparer N+1 » quand seul le fonds de secours existe (sa RG5) est à préciser à ce moment-là.
- Tout autre objectif créé à la main en N+1 bloque toujours la reprise.

## Critères d'acceptation
(T) = test automatisé ; les autres sont vérifiés par le reviewer dans l'app.
1. (T) Given un autre objectif « Montant sur comptes » placé avant le fonds de secours, Then l'indicateur montre le fonds de secours (RG5).
2. (T) Given aucun objectif marqué, Then l'indicateur n'utilise aucun objectif « Montant sur comptes » (RG5).
3. (T) Given un fonds de secours en 2027, When je marque un autre objectif 2027, Then seul le second est marqué, le premier est conservé et la marque 2026 est inchangée (RG1, RG3).
4. (T) Given une année passée ou un objectif d'un autre type, Then le marquage est refusé (RG1, RG16).
5. (T) Given des données avec l'objectif migré, Then il est marqué ; Given la marque déplacée ou l'objectif supprimé, When je recharge, Then rien n'est remis (RG4).
6. (T) Given la date du 30/12/2026 et des objectifs en 2026 et 2027, When le mois affiché du Budget est janvier 2027, Then l'indicateur et « Objectifs annuels » montrent 2027 ; décembre 2026, Then 2026 (RG6).
7. (T) Given le même jeu, When le tableau de bord affiche janvier 2027, Then encart, « Objectifs annuels » et cible du taux d'épargne sont ceux de 2027, et le patrimoine est inchangé (RG7).
8. (T) Given aucun mois 2027 commencé et des comptes cochés totalisant 12 400 € au dernier mois commencé, Then le fonds de secours 2027 montre 12 400 € (RG8).
9. (T) Given la date du 30/12/2026, When le mois affiché est en 2028, Then « — » et aucune création proposée (RG9).
10. Given un fonds de secours sans compte coché, Then « À définir » ; « Choisir les comptes » ouvre Objectifs sur l'année affichée (RG10, RG11).
11. Given le mois affiché janvier 2027, When je clique « Voir les objectifs », Then Objectifs s'ouvre sur 2027 (RG11).
12. (T) Given aucun fonds de secours en 2027, When le budget de janvier 2027 est affiché, Then aucune donnée n'est créée et la création est proposée (RG12).
13. (T) Given un fonds de secours 2026 nommé « Matelas » (cible 20 000, deux comptes, échéance 31/12/2026), Then le préremplissage 2027 donne « Matelas », 20 000, les mêmes comptes et le 31/12/2027 ; Given une échéance au 30/06/2028, Then elle est inchangée (RG13).
14. (T) Given aucun fonds de secours en 2026, Then le formulaire 2027 n'a que le nom « Fonds de secours » (RG13).
15. Given le formulaire ouvert, When j'annule, Then rien n'est créé ; When une valeur est invalide, Then l'erreur s'affiche sous le champ (RG14).
16. (T) Given un fonds de secours 2027 supprimé, Then la création est à nouveau proposée (RG15).
17. (T) Given une année passée sans fonds de secours, Then aucune création n'est proposée ni acceptée (RG16).
18. (T) Given un objectif marqué enregistré puis rechargé (mémoire et Supabase), Then la marque est conservée.
19. Given l'écran Objectifs, Then seule la carte marquée porte « Indicateur du Budget » et les autres cartes « Montant sur comptes » modifiables proposent l'action (RG2).
20. Given un écran de 1440 px, Then la carte et l'encart ne débordent dans aucun état ; build, lint et tests passent.

## Questions ouvertes
Aucune. Décision du développeur : le solde actuel (RG8) vaut pour tous les objectifs « Montant sur comptes » d'une année suivante sans mois commencé, sur les cartes et l'écran Objectifs.
