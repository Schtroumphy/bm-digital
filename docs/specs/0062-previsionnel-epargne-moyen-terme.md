# 0062 — Prévisionnel : financer une dépense prévue par une épargne moyen terme

- Statut : implémentée
- Date : 2026-12-30
- Branche prévue : feat/previsionnel_epargne_moyen_terme

## Contexte et objectif
Demande du développeur : « Dans le previsionnel, je dois pouvoir sélectionner les épargne moyen terme comme Vacances ».

Aujourd'hui, une dépense prévue ne peut être liée qu'à une enveloppe (menu « Enveloppe liée »). Une dépense payée par une épargne moyen terme (par exemple des vacances) ne peut pas y être rattachée.

### Constaté dans le code
- Les épargnes moyen terme sont les lignes d'épargne de la section « Épargne moyen terme » du budget. Elles peuvent avoir un compte dédié, ou aucun.
- Les alertes « il manquera ~X » ne portent que sur les enveloppes. Elles apparaissent sur le Prévisionnel, le Budget, les Enveloppes et le Tableau de bord.
- Aucun solde projeté n'existe pour une épargne au-delà des mois déjà ouverts.
- La Vue annuelle ne compte aucune dépense prévue (spec 0060, qui remplace sur ce point la spec 0044, RG20).
- Une nouvelle dépense prévue est liée par défaut à la première enveloppe.

## Périmètre
- Inclus : choisir une épargne moyen terme comme source d'une dépense prévue, l'afficher dans le Prévisionnel, alerter quand son solde ne suffit pas (Prévisionnel, Budget, Tableau de bord), laisser ces dépenses hors de la Vue annuelle.
- Exclus : épargnes long terme et placements, plusieurs sources pour une même dépense, création automatique d'un retrait ou d'une dépense réelle, rapprochement entre le prévu et le réel, alertes d'épargne sur l'écran Enveloppes.

## Règles de gestion
- RG1. Une dépense prévue a une seule source : une enveloppe ou une épargne moyen terme.
- RG2. Les épargnes proposées sont les lignes de la section « Épargne moyen terme ».
- RG3. La source choisie est la même quel que soit le mois affiché. Renommer la ligne d'épargne renomme la source partout.
- RG4. Pour un mois ouvert, le disponible d'une épargne est son solde au début du mois, plus le versement prévu de ce mois.
- RG5. Pour les mois pas encore ouverts, le solde est projeté. Le point de départ est : solde au début du dernier mois ouvert, plus son versement prévu, moins ses dépenses prévues sur cette épargne. Ce qui est déjà saisi dans ce dernier mois ouvert ne change pas ce point de départ. Ensuite, le disponible de chaque mois non ouvert est le solde reporté plus le versement budgété dans le modèle, et le solde reporté au mois suivant est ce disponible moins les dépenses prévues du mois. Le solde reporté ne descend jamais sous 0, y compris au point de départ, comme pour les enveloppes.
- RG6. Si le total des dépenses prévues d'un mois sur une épargne dépasse son disponible, une alerte « <épargne> : il manquera ~X » s'affiche sur le Prévisionnel, le Budget et le Tableau de bord, avec le même montant. Depuis le Tableau de bord, le clic sur une alerte d'épargne ouvre le Budget.
- RG7. Une dépense prévue liée à une épargne compte dans les totaux du Prévisionnel (annuel, mensuel, moyenne) et dans les « Dépenses prévues sur l'année » du Tableau de bord.
- RG8. La Vue annuelle ne compte aucune dépense prévue, qu'elle soit liée à une enveloppe ou à une épargne (spec 0060). Rien n'y change.
- RG9. La source d'une nouvelle dépense prévue reste la première enveloppe.
- RG10. Si la ligne d'épargne n'existe plus, la dépense prévue est conservée et affichée « Épargne supprimée », sans alerte, et une autre source peut être choisie. Comme toute dépense prévue, elle n'apparaît pas dans la Vue annuelle.
- RG11. Les dépenses prévues existantes gardent leur enveloppe.
- RG12. Choisir une source ne modifie aucun solde, aucun budget et aucune écriture.

## Parcours utilisateur
1. Dans « Prévisionnel », cliquer la pastille d'une dépense prévue.
2. Le menu « Source liée » présente les enveloppes puis les épargnes moyen terme.
3. Choisir « Vacances » : la pastille change et le mois affiche une alerte si le solde ne suffit pas.

Cas limites : aucune épargne moyen terme (le menu ne montre que les enveloppes) ; épargne sans compte dédié (solde de la ligne) ; plusieurs dépenses le même mois sur la même épargne (additionnées) ; montant à 0 (pas d'alerte).

## Design
Design proposé, validé par le développeur. Aucune maquette.

```
Menu au clic sur la pastille        Carte d'un mois
+---------------------------+       +------------------------------------+
| Source liée               |       | Août            (! Alerte)  1 500 € |
| ENVELOPPES                |       |  o  Cadeaux                  100 € |
|   Perso                   |       |  #  Vacances Mada          1 400 € |
|   Voiture                 |       |  + Ajouter                         |
| ÉPARGNE MOYEN TERME       |       +------------------------------------+
|   Vacances Mada        v  |       o = enveloppe (rond, sa couleur)
|   Vacances copines        |       # = épargne (carré, couleur Épargne)
+---------------------------+

Légende en haut : o Perso  o Voiture  ...   # Vacances Mada  # Vacances copines
```

- Infobulle de la pastille : « <source> · cliquer pour changer ».
- Infobulle de l'alerte : une ligne par source en manque.
- États : sans épargne moyen terme (écran inchangé), source choisie, alerte, « Épargne supprimée ». Pas de nouvel état vide ni de mode d'édition.
- Réutilisation : menu contextuel existant (à compléter par des titres de groupe s'il n'en gère pas), `alert-pill`, `legend`, `dot`, `plan-item`, `tone`.

## Impact technique
- Domaine : une dépense prévue désigne une enveloppe ou une ligne d'épargne ; calcul du disponible d'une épargne, projeté pour les mois non ouverts ; alertes étendues aux épargnes ; aucun changement de la Vue annuelle.
- Application : aucun nouveau cas d'usage identifié en dehors du choix de la source.
- Infrastructure : enregistrer et relire la source.
- Supabase : migration de `planned_items` pour accepter une ligne d'épargne à la place de l'enveloppe.
- Présentation : Prévisionnel (menu, pastille, légende, alerte), alertes du Budget et du Tableau de bord.

## Critères d'acceptation
- CA1 (manuel). Given une ligne « Vacances Mada » en épargne moyen terme, When je clique la pastille d'une dépense prévue, Then elle est proposée sous « Épargne moyen terme » et les lignes long terme n'y sont pas.
- CA2 (auto). Given une dépense prévue liée à « Vacances Mada », When je sauvegarde puis recharge, Then la source est identique.
- CA3 (auto). Given un mois ouvert avec un solde de début de 500 € et un versement de 100 €, When la dépense prévue est de 800 €, Then l'alerte indique qu'il manquera 200 €.
- CA4 (auto). Given les mêmes données, When la dépense prévue est de 600 €, Then aucune alerte.
- CA5 (auto). Given deux mois non ouverts consécutifs et une dépense prévue sur le premier, When je calcule le disponible du second, Then il vaut le solde reporté du premier (dépense retirée, jamais sous 0) plus le versement du modèle.
- CA5 bis (auto). Given un dernier mois ouvert avec 500 € au début, 100 € de versement prévu, 400 € de dépense prévue et rien de saisi, When je calcule le mois suivant avec un versement de 100 € au modèle, Then le point de départ est 200 € et le disponible 300 €. Saisir ensuite le versement et le retrait ne change pas ces montants.
- CA6 (auto). Given une alerte d'épargne sur un mois, Then le Prévisionnel, le Budget et le Tableau de bord donnent le même montant ; (manuel) le clic depuis le Tableau de bord ouvre le Budget.
- CA7 (auto). Given une dépense prévue de 800 € liée à une épargne, Then elle compte dans le total annuel du Prévisionnel et du Tableau de bord.
- CA8 (auto). Given la même dépense, Then la Vue annuelle est identique avec ou sans elle, en mode Budgété comme en mode Réel.
- CA9 (manuel). Given une nouvelle dépense prévue, Then sa source est la première enveloppe.
- CA10 (auto). Given une ligne d'épargne supprimée, Then la dépense prévue reste, affichée « Épargne supprimée », sans alerte.
- CA11 (auto). Given des données existantes, When elles sont chargées, Then chaque dépense prévue garde son enveloppe et les alertes d'enveloppes sont inchangées.

## Évolution : emojis et couleurs des comptes
Demande du développeur après test : « Permets d'ajouter des emojis pour ces comptes et reprends leurs couleurs que l'on retrouve dans l'onglet soldes ».

### Constaté dans le code
- L'écran « Soldes » du menu montre chaque compte avec sa couleur. Elle se change dans son onglet de configuration des comptes.
- Une épargne moyen terme est une ligne de budget. Elle peut être reliée à un compte dédié, ou non. Son nom peut différer de celui du compte.
- Dans le Prévisionnel, toutes les épargnes ont aujourd'hui la même couleur (celle du bloc Épargne).
- Les enveloppes ont déjà un emoji : même liste de choix, bouton « ＋ », « Réinitialiser », affiché devant le nom. Les comptes n'en ont pas.

### Règles de gestion
- RG13. Tout compte de type Épargne peut recevoir un emoji, ou aucun. Les enveloppes gardent leur propre emoji.
- RG14. L'emoji se choisit uniquement dans « Soldes », onglet de configuration des comptes, à côté de la pastille de couleur (pas sur les cartes de la « Vue d'ensemble »), avec la même liste que les enveloppes et « Réinitialiser ».
- RG15. Une épargne reliée à un compte dédié reprend la couleur de ce compte dans le Prévisionnel (pastille et légende). Changer la couleur dans « Soldes » la change dans le Prévisionnel.
- RG16. L'emoji du compte s'affiche devant son nom dans « Soldes », et devant le nom de l'épargne dans le Prévisionnel (menu, légende, infobulles) et dans les alertes d'épargne (Prévisionnel, Budget, Tableau de bord). Le nom affiché dans le Prévisionnel reste celui de la ligne d'épargne.
- RG17. Une épargne sans compte dédié garde la couleur du bloc Épargne et n'a pas d'emoji. Plusieurs épargnes reliées au même compte partagent sa couleur et son emoji.
- RG18. Le compte dédié d'une épargne est lu au même endroit que son nom (RG3) : il ne change pas selon le mois affiché.
- RG19. L'emoji est purement visuel : il ne change aucun nom, solde ou montant. Il est conservé après sauvegarde et rechargement.
- RG20. Si un compte n'est plus de type Épargne, le choix d'emoji disparaît, mais un emoji déjà choisi est conservé et reste affiché.

### Design
Design proposé, validé par le développeur. Aucune maquette.

```
Soldes, configuration            Prévisionnel
+--------------------------+     Légende : o Perso   # [palmier] Vacances Mada   # Vacances copines
| (o) [palmier] Lydia      |
|      ^ couleur ^ emoji   |     |  #  [palmier] Voyage          1 400 € |
+--------------------------+     # = carré à la couleur du compte
                                 [palmier] = emoji choisi ([+] s'il n'y en a pas, côté Soldes)
```
- La forme carrée reste le repère d'une épargne, le rond celui d'une enveloppe.
- Comme pour les enveloppes, l'emoji précède le nom de la source, pas le libellé de la dépense.
- Réutilisation : le sélecteur d'emoji des enveloppes (liste et menu), la palette de couleurs des comptes.

### Impact technique
Un emoji facultatif sur le compte bancaire, à enregistrer (nouvelle colonne Supabase sur les comptes, à appliquer à la base distante). Présentation : Soldes, Prévisionnel, alertes d'épargne.

### Critères d'acceptation
- CA12 (manuel). Given un compte d'épargne, When je choisis un emoji dans « Soldes », Then il précède son nom dans « Soldes » ; « Réinitialiser » le retire.
- CA13 (auto). Given un compte avec un emoji, When je sauvegarde puis recharge, Then l'emoji est conservé.
- CA14 (auto). Given « Vacances Mada » reliée à un compte, Then le Prévisionnel lui donne la couleur et l'emoji de ce compte.
- CA15 (auto). Given une épargne sans compte dédié, Then elle garde la couleur du bloc Épargne, sans emoji.
- CA16 (auto). Given une alerte sur une épargne avec emoji, Then le Prévisionnel, le Budget et le Tableau de bord affichent l'emoji devant le même nom.

## Questions ouvertes
Aucune.
