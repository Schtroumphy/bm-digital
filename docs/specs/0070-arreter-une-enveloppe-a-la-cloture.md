# 0070 — Archiver une enveloppe

- Statut : implémentée
- Date : 2026-12-31
- Branche : feat/arreter_enveloppe_cloture

Cette version remplace entièrement la précédente (arrêt à la clôture avec destination et transfert). Le code partiel écrit pour elle n'est pas une référence.

## Contexte et objectif

D'une année à l'autre, une enveloppe peut ne plus servir (exemple : « Shopping », fusionnée avec « Perso »). « Supprimer l'enveloppe » la retire de partout, y compris du passé, où ses opérations s'affichent « Supprimé ».

Objectif : archiver une enveloppe à partir d'un mois choisi, garder son passé lisible, et empêcher la clôture de l'année s'il lui reste de l'argent.

## Périmètre

Inclus :
- « Archiver » et « Désarchiver » une enveloppe depuis l'écran Enveloppes.
- La visibilité de l'enveloppe selon le mois affiché.
- La Provision d'une enveloppe archivée qui baisse avec les vrais virements partant d'elle.
- Le blocage de la clôture de l'année tant qu'il reste de l'argent sur une enveloppe archivée.
- L'affichage des enveloppes archivées dans l'écran Clôture.

Exclus :
- Tout transfert automatique ou fictif, et tout choix de destination.
- La réaffectation des anciennes dépenses.
- Tout changement des règles des mois clôturés (spec 0066).

## Vocabulaire

- Mois d'archive : premier mois où l'enveloppe n'est plus là.
- Provision : le montant de l'enveloppe affiché sur sa carte. La carte y ajoute les espèces ; dans cette spec, « Provision hors espèces » désigne le montant sans elles.
- Espèces : suivi informatif, qui ne bloque jamais la clôture.

## Règles de gestion

Archiver
- RG1. L'écran Enveloppes propose « Archiver » au clic droit sur la carte, toute l'année.
- RG2. Le mois d'archive est choisi à ce moment. Le mois qui suit le mois en cours est proposé par défaut.
- RG3. Un mois clôturé n'est jamais modifié : le mois d'archive ne peut pas précéder ou égaler un mois clôturé. « Modifié » porte sur les données du mois (opérations, virements, allocations) ; les Provisions affichées sont calculées et peuvent changer (voir RG14).
- RG4. S'il existe des dépenses ou des entrées d'argent sur l'enveloppe à partir du mois d'archive, l'archivage est refusé, avec la raison.
- RG5. Les allocations et parts en espèces déjà saisies à partir du mois d'archive sont retirées, après confirmation.
- RG6. Les dépenses prévues à partir du mois d'archive ne donnent qu'un avertissement. Elles sont conservées et s'affichent « sans enveloppe ».

Désarchiver
- RG7. Une enveloppe archivée peut être désarchivée au clic droit sur sa carte, depuis un mois antérieur au mois d'archive.
- RG8. Désarchiver rétablit les allocations et parts en espèces retirées, à leur montant d'avant, sauf sur un mois clôturé entre-temps. Les dépenses prévues conservées et non modifiées retrouvent l'enveloppe.

Créer une enveloppe depuis Soldes
- RG24. Le groupe « Enveloppes » de Soldes porte un bouton « + Nouvelle enveloppe », même sans aucune enveloppe. L'enveloppe est créée sur le mois en cours, à 0, et nommée sur sa carte ; son compte porte le même nom. Un mois affiché clôturé ne propose pas le bouton.
- RG25. L'écran Enveloppes explique en permanence, en quelques phrases, le calcul de la Provision. Aucun calcul ne change.
- RG26. Chaque carte de l'écran Enveloppes a un « Détail » repliable, fermé par défaut, qui n'ouvre pas le tiroir. Pour le mois affiché, deux parties séparées, Virtuel et Espèces, chacune avec son solde de début de mois, ses mouvements et son solde de fin. Virtuel : alloué, part passée en espèces, dépenses, remboursements, virements liés à une enveloppe archivée, départ ou reprise de solde, dépassement remis à 0. Espèces : espèces de départ, part de l'allocation, dépenses, ajustements ; partie masquée si tout y est nul. Chaque partie totalise le montant Virtuel ou Espèces de la carte, et leur total est la Provision.

Visibilité (elle dépend du mois affiché, jamais de la date du jour)
- RG9. Avant le mois d'archive, l'enveloppe est visible avec son nom, son emoji et ses chiffres, et sélectionnable si le mois est modifiable.
- RG10. À partir du mois d'archive, elle est absente des listes de choix, des allocations et des écrans du mois (seule exception : RG13). Soldes et Relevé montrent encore son compte tant qu'à la FIN du mois affiché il reste de l'argent dessus ou des espèces ; le solde de début de mois et les mouvements du mois ne comptent pas (montants arrondis au centime). Exception dans Relevé : la ligne reste quand un relevé bancaire saisi présente un écart.
- RG11. Une fois archivée, elle est absente du modèle : aucun mois à partir du mois d'archive ne lui donne d'allocation.
- RG12. Les opérations passées gardent l'enveloppe d'origine. Elles n'affichent jamais « Supprimé », et la vue annuelle ne la range pas dans « Enveloppes supprimées ».

Virements et Provision
- RG13. À partir du mois d'archive, le compte de l'enveloppe reste choisissable, à la saisie comme à l'import, pour un virement qui part de lui (pour le vider).
- RG14. Pour une enveloppe archivée, un vrai virement (saisi ou importé) depuis elle, daté du mois qui précède le mois d'archive ou après, fait baisser sa Provision. Un virement plus ancien ne change rien. Cela vaut aussi quand le mois du virement est clôturé : archiver ou désarchiver peut alors changer les Provisions affichées de ce mois, sans qu'aucune de ses données soit modifiée. Ce n'est pas contraire à RG3.
- RG15. Si ce virement va vers une autre enveloppe, la Provision de celle-ci monte d'autant.
- RG16. L'application ne crée aucun virement et ne déplace aucun montant d'elle-même.

Clôture de l'année
- RG17. « Clôturer l'année N » est bloqué, avec un message, tant qu'une enveloppe dont le mois d'archive est au plus tard janvier N+1 a une Provision hors espèces positive. Tous les virements de RG14 comptent, même datés après l'année N. Le message nomme chaque enveloppe et son montant.
- RG18. Une Provision nulle ou négative ne bloque pas. Les espèces ne bloquent pas. Les enveloppes non archivées ne sont pas concernées.
- RG19. S'il reste une Provision mais rien à virer, l'utilisateur baisse les allocations de mois encore ouverts, ou désarchive. Aucune fonction nouvelle n'est ajoutée pour ce cas.
- RG20. L'écran Clôture affiche les enveloppes archivées avec la mention « Archivée », même à 0, sans bouton d'archivage.

Import et suppression
- RG21. La liste des enveloppes proposées pour une ligne importée suit la date de cette ligne.
- RG22. Une règle mémorisée vers une enveloppe archivée ne présélectionne rien pour une ligne datée à partir du mois d'archive.
- RG23. « Supprimer l'enveloppe » est refusé, avec la raison, pour une enveloppe archivée et pour une enveloppe qui a reçu un virement d'une enveloppe archivée.

## Parcours utilisateur

Nominal : en décembre 2026, clic droit sur « Shopping », « Archiver », mois « Janvier 2027 ». Je fais mon vrai virement de Shopping vers Perso et je le saisis : la Provision de Shopping tombe à 0, celle de Perso monte. Je clôture 2026. En janvier 2027, Shopping n'est plus proposée.

Cas limites :
- Il reste de l'argent : la clôture est bloquée avec « Shopping : 80,00 € ».
- Il ne reste que des espèces : la clôture passe.
- Le virement est fait en mars 2027 : il est accepté et permet de clôturer 2026. Le compte de Shopping garde l'argent jusqu'à sa date, comme à la banque.
- Une dépense existe en janvier 2027 sur Shopping : archivage refusé.
- Une allocation existe en janvier 2027 : confirmation, puis retrait.
- Provision restante sans argent à virer : baisser des allocations de mois ouverts, ou désarchiver (RG19).
- Désarchivage depuis décembre 2026 : les allocations retirées reviennent.

## Design

Aucune maquette. Design proposé, à valider avec la spec.

```
Écran Enveloppes, clic droit sur la carte
┌ 🛍 Shopping ───────────────┐
│ Archiver…                  │   (archivée : « Désarchiver »)
│ Supprimer l'enveloppe      │
└────────────────────────────┘

┌ Archiver « Shopping » ─────────────────────────────────────┐
│ À partir de  [ Janvier 2027 v ]                            │
│ Allocations retirées : janvier 2027 (50,00 €)              │
│ ! 2 dépenses prévues resteront sans enveloppe              │
│ Provision actuelle : 80,00 € (à vider avant la clôture)    │
│                                  [ Annuler ] [ Archiver ]  │
└────────────────────────────────────────────────────────────┘

Carte, mois antérieur au mois d'archive
  Shopping   (Archivée à partir de janvier 2027)

Écran Clôture 2026
┌ [mail] Enveloppes ─────────────────────────────────────────┐
│ Perso                        200,00 €   200,00 €    —      │
│ Shopping  (Archivée)          80,00 €    80,00 €    —      │
└────────────────────────────────────────────────────────────┘
Panneau latéral
  ! Clôture impossible : il reste de l'argent sur une enveloppe
    archivée. Shopping : 80,00 €
  [ Clôturer l'année 2026 ]  (inactif)
```

États : archivage refusé (raison dans la fenêtre) ; clôture bloquée ; clôture possible ; année clôturée en lecture seule.

Les montants du groupe « Enveloppes » de la Clôture restent les soldes des comptes, comme aujourd'hui : ils peuvent différer de la Provision citée dans le message.

Réutilisation : menu contextuel de la carte, fenêtre de confirmation existante, `Menu` pour le mois, `alert-pill`, `note-box`, `close-row`.

## Impact technique

- Domaine : mois d'archive sur `Envelope` ; de quoi rétablir les montants retirés (RG8) ; une seule règle « enveloppe active au mois M » ; la Provision d'une enveloppe archivée et de celle qui reçoit tient compte des virements (RG14, RG15). L'archivage actuel du compte (`BankAccount.archived`) vaut pour tous les mois : il ne peut pas servir seul à la visibilité par mois.
- Application : archiver (RG3 à RG6) et désarchiver (RG7, RG8) ; clôture refusée selon RG17 ; suppression refusée selon RG23 ; modèle, création et copie de mois ; virement depuis un compte archivé ; import selon la date de la ligne.
- Infrastructure : migration additive, à appliquer avant la mise en service. Test de contrat du port de sauvegarde complété.
- Présentation : Enveloppes, Clôture, Budget, Modèle, Opérations, Import, Comptes, Prévisionnel, Tableau de bord, Simulation, vue annuelle.

## Critères d'acceptation

(T) = test automatisé.

- CA1 (T). Given « Shopping » archivée à partir de janvier 2027, When je lis décembre 2026, Then elle est présente et sélectionnable si le mois est modifiable.
- CA2 (T). Given le même archivage, When je lis janvier 2027 ou un mois suivant, Then elle n'est ni listée, ni proposée, ni allouée.
- CA3 (T). Given une dépense ou une entrée sur Shopping en janvier 2027, When je l'archive à partir de ce mois, Then c'est refusé avec la raison.
- CA4 (T). Given un mois clôturé, When je choisis ce mois ou un mois antérieur comme mois d'archive, Then c'est refusé.
- CA5 (T). Given une allocation en janvier 2027, When je confirme l'archivage, Then elle est retirée ; si j'annule, rien ne change.
- CA6 (T). Given une dépense prévue en 2027 sur Shopping, When je l'archive, Then l'archivage réussit, la dépense est conservée et affichée « sans enveloppe ».
- CA7 (T). Given un archivage qui a retiré 50 € en janvier 2027, When je désarchive depuis décembre 2026, Then Shopping est de nouveau active et les 50 € sont rétablis.
- CA8 (T). Given Shopping archivée à partir de janvier 2027 avec 80 € de Provision, When je saisis ou importe en mars 2027 un virement de 80 € de son compte vers Perso, Then il est accepté, la Provision de Shopping est à 0, celle de Perso monte de 80 € et la clôture 2026 est acceptée.
- CA9 (T). Given un virement de Shopping daté d'octobre 2026, When je l'archive à partir de janvier 2027, Then les Provisions d'octobre ne changent pas.
- CA10 (T). Given une enveloppe archivée avec une Provision de 80 €, When je clôture l'année, Then c'est refusé et le message indique son nom et 80 €.
- CA11 (T). Given une enveloppe archivée avec 0 € de Provision hors espèces et 20 € d'espèces, ou avec une Provision négative, Then la clôture est acceptée.
- CA12 (T). Given une enveloppe non archivée avec de l'argent, Then la clôture est acceptée.
- CA13 (T). Given un archivage, Then aucun virement ni transfert n'est créé par l'application.
- CA14 (T). Given l'archivage, Then les opérations passées de Shopping n'affichent ni « Supprimé » ni « Enveloppes supprimées ».
- CA15 (T). Given une ligne importée de décembre 2026, Then Shopping est proposée ; de janvier 2027, Then elle n'est pas proposée comme enveloppe d'une dépense et la règle mémorisée ne présélectionne rien.
- CA16 (T). Given une enveloppe archivée, ou qui a reçu un virement d'une enveloppe archivée, When je la supprime, Then c'est refusé avec la raison.
- CA17 (T). Given un archivage enregistré, When les données sont rechargées, Then le mois d'archive et les montants à rétablir sont retrouvés.
- CA18. Given une enveloppe archivée à 0, When j'ouvre la Clôture, Then elle est affichée avec « Archivée », sans bouton d'archivage.
- CA21 (T). Given Shopping archivée à partir de janvier 2027, avec 50 € d'espèces au début de janvier ajustés à 0 le 1er janvier, Then son compte n'est listé ni dans Soldes ni dans Relevé en janvier 2027, et il l'est encore en décembre 2026.
- CA22 (T). Given un compte d'enveloppe archivée qui finit le mois à 0, avec un relevé saisi en écart, Then sa ligne reste dans Relevé ; sans écart, elle est masquée.
- CA23 (T). Given aucune enveloppe, When je crée une enveloppe et la nomme « Cadeaux », Then son compte, ouvert sur le mois en cours à 0, s'appelle « Cadeaux ».
- CA24 (T). Given une carte d'enveloppe, Then les lignes du détail Virtuel totalisent son montant Virtuel, celles du détail Espèces son montant Espèces, et leur total sa Provision, y compris avec une part en espèces, un dépassement, une enveloppe archivée et au premier mois.
- CA19. Given un écran de 1440 px, Then la fenêtre d'archivage et la Clôture s'affichent sans défilement horizontal.
- CA20 (T). Given décembre 2026 clôturé, avec un virement de 30 € de Shopping (Provision 80 €) vers Perso (0 €), When j'archive Shopping à partir de janvier 2027, Then les Provisions de décembre passent de 80 € / 0 € à 50 € / 30 € ; When je désarchive, Then elles reviennent à 80 € / 0 €. Les données de décembre ne changent pas.

## Décisions du développeur (2026-12-31)

Archivage depuis l'écran Enveloppes, en amont de la clôture, avec un mois d'effet au choix (par défaut celui qui suit le mois en cours) ; aucun transfert automatique ni fictif ; clôture bloquée s'il reste de l'argent sur une enveloppe archivée, espèces et Provision négative non bloquantes ; virement réel accepté même après le mois d'archive ; seuls les virements datés du mois précédant l'archive ou après font baisser la Provision ; Provision sans argent à virer corrigée par les allocations ouvertes ou le désarchivage ; désarchivage possible avec rétablissement des allocations ; enveloppes archivées affichées dans la clôture, même à 0, sans bouton ; prévisionnel informatif.

Ajout après revue : un virement d'un mois clôturé qui entre dans le champ de RG14 compte sur les Provisions (RG3 protège les données du mois, pas les montants calculés).

## Questions ouvertes

Aucune.
