# 0060 — Vue annuelle plus claire

- Statut : implémentée (maquette et propositions P1 à P19 validées par le développeur le 2026-12-30 ; RG62 à RG64 ajoutées le même jour)
- Date : 2026-12-30
- Branche prévue : feat/vue_annuelle_tableau

## Contexte et objectif
Le développeur veut une vue annuelle beaucoup plus claire, proche de l'onglet « Vue annuelle » de son tableur : une cascade mois par mois, du solde de début au solde de fin, et un onglet avec les indicateurs principaux. Il veut aussi choisir les mois affichés, comparer deux mois et voir l'évolution du taux d'épargne sur un graphe.

**À confirmer (P1)** : cette spec 0060 est nouvelle et remplace partiellement la 0044 (tableau et indicateurs). La 0044 reste la référence pour le menu, le sélecteur d'année et la lecture seule.

## Périmètre
Inclus :
- Trois onglets : « Tableau » (ouvert par défaut), « Indicateurs », « Dépenses par catégorie » (inchangé).
- Sélecteur d'année et bascule Budgété / Réel.
- Tableau en cascade avec soldes de début et de fin de période.
- Conservés : clic vers les opérations avec récapitulatif au survol, clic droit « Détails », évolution en %, colonne « Solde compte » et son total.
- Filtres du tableau (mois, raccourcis de période, blocs, lignes vides, totaux seuls) et comparaison de deux mois.
- Courbe du taux d'épargne par mois dans les indicateurs.
- Aucune barre de défilement visible sur la Vue annuelle.

Exclus :
- Toute saisie ou modification de montant, toute nouvelle donnée stockée, tout changement du schéma Supabase.
- Comparaison de trois mois ou plus, et comparaison entre deux années.
- Mémorisation des filtres.
- Modification de « Prévisionnel », du « Bilan », du tableau de bord et du contenu de « Dépenses par catégorie ».

## Règles de gestion

### Onglets et commandes
- RG1. Les onglets sont « Tableau », « Indicateurs », « Dépenses par catégorie ». « Tableau » est ouvert par défaut.
- RG2. La bascule Budgété / Réel (Réel par défaut) s'applique au Tableau et aux Indicateurs.
- RG3. La vue est en lecture seule.

### Structure du tableau
- RG4. Colonnes, hors filtres et comparaison : libellé, janvier à décembre, Total, Moyenne (côte à côte), Solde compte.
- RG5. Lignes, dans l'ordre :
  1. Solde de début de période
  2. Revenus : lignes, Total revenus
  3. Dépenses fixes : lignes, Total, Restant
  4. Dépenses variables : lignes, Total, Restant
  5. Crédits et dettes : lignes, Total
  6. Total des dépenses, Restant
  7. Investissements : lignes, Total, Restant
  8. Épargne : lignes, Total, Restant
  9. Enveloppes : lignes, Total
  10. Total épargne et placements, Restant
  11. Solde de fin de période
  12. Total des soldes comptes (colonne « Solde compte » seulement)
- RG6. Les blocs sont dépliés à l'ouverture. Chacun se replie et se déplie ; « Tout replier » / « Tout déplier » agit sur tous. Un bloc replié garde ses lignes Total et Restant.
- RG7. Chaque grande section commence par un bandeau coloré qui répète les noms des mois affichés.

### Montants
- RG8. Budgété : montant budgété de la ligne (budget ajusté du mois) et allocation de l'enveloppe.
- RG9. Réel :
  - revenus et dépenses : réel de la ligne ;
  - épargne et investissements : argent mis de côté, c'est-à-dire les versements vers la ligne. Les retraits ne sont pas déduits. Ce qu'un compte d'épargne reverse à une autre ligne **du tableau** est déduit une seule fois du compte de départ (même si plusieurs lignes le partagent : sur la première à hauteur de ce qu'elle a reçu, puis les suivantes). Un reversement vers une ligne absente du tableau (transfert entre comptes) n'est pas déduit. Hors ces deux cas, le montant est le « Viré » de l'écran Budget, qui reste inchangé ;
  - enveloppes : allocation du mois, et non les dépenses de l'enveloppe. Les allocations passées d'enveloppes supprimées apparaissent sur une ligne « Enveloppes supprimées », comptée dans les totaux, les Restant et les soldes, comme sur l'écran Budget. Cette ligne n'ouvre pas d'opérations.
- RG10. Seules les lignes comptées dans le budget entrent dans le tableau, comme aujourd'hui.
- RG11. Un Restant = Total revenus du mois moins la somme de tous les blocs situés au-dessus. Il ne comprend pas le solde de début. Un Restant négatif est en rouge.
- RG12. **À confirmer (P3)**, ce qui n'entre pas dans la cascade :
  - les dépenses d'une enveloppe (l'allocation est déjà comptée) et les entrées d'argent d'une enveloppe ;
  - les dépenses payées depuis un compte d'épargne ;
  - les retraits d'épargne revenant sur le compte principal (et, plus généralement, ce qu'un compte d'épargne envoie ailleurs que vers une ligne du tableau) ;
  - les opérations affectées à un compte d'épargne et les opérations hors budget ;
  - les virements « simple passage ».

  Conséquence : le solde de fin de période peut différer du solde bancaire réel.

### Soldes de début et de fin de période
- RG13. Pour chaque mois : solde de fin = solde de début + dernier Restant.
- RG14. Le solde de début d'un mois est le solde de fin du mois précédent, y compris d'une année à l'autre.
- RG15. Le solde de début du premier mois du budget est le solde d'ouverture du compte principal.
- RG16. **À confirmer (P4)**, Budgété : la chaîne part du solde d'ouverture et n'additionne que des montants budgétés, sans se recaler sur le réel.
  - Un mois futur initialisé est calculé et affiché.
  - Un mois non initialisé, passé ou futur, affiche « - » (soldes compris). Il n'ajoute rien à la chaîne : le mois initialisé suivant reprend le dernier solde de fin connu. Le modèle de budget n'est pas utilisé pour le remplir.
- RG17. **À confirmer (P5)**, Réel :
  - mois passés : valeurs réelles ;
  - mois en cours : valeurs à ce jour, allocations des enveloppes comptées en entier ; son solde de fin est provisoire ;
  - mois futurs : « - », soldes compris ;
  - mois passé non initialisé : « - », il n'ajoute rien à la chaîne et le solde est reporté au mois suivant. Ceci change la 0044 (RG5), qui affiche ses valeurs réelles.
- RG18. Un mois qui précède le premier mois du budget affiche « - » et n'est jamais compté.
- RG19. **À confirmer (P6)** : la chaîne est continue et ignore les soldes ajustés à la clôture d'une année.

Dans la suite, un **mois renseigné** est un mois qui n'est pas « - » au titre des RG16 à RG18.

### Total, Moyenne et format
- RG20. Total = somme des mois renseignés **parmi les mois affichés**. Les soldes de début et de fin n'ont ni Total ni Moyenne.
- RG21. Moyenne = Total divisé par le nombre de mois renseignés affichés, zéros compris (règle RG6 de la 0044). Pour une ligne de détail, seuls les mois où la ligne existe comptent (0044, RG9).
- RG22. Les montants du tableau sont sans symbole « € ». Un zéro d'une ligne ou d'un total s'affiche « - » ; un Restant ou un solde à zéro s'affiche « 0 ».
- RG23. Les montants sont calculés au centime et affichés à l'euro par défaut : une somme affichée peut donc différer d'un euro. **Amendée le 2026-12-30** : l'interrupteur « Centimes » de l'onglet Tableau (désactivé par défaut, non mémorisé) affiche tous les montants du tableau (cellules, Total, Moyenne, Restant, soldes, solde compte, écarts de comparaison) avec deux décimales, sans « € ». Les pourcentages et les Indicateurs ne changent pas. Les colonnes s'élargissent : le tableau peut alors défiler horizontalement, libellés figés (la contrainte de l'année entière sans défilement à 1440 px vaut centimes désactivés).

### Fonctions conservées
- RG24. Évolution en % : interrupteur « Évolution mensuelle », désactivé par défaut, même calcul et mêmes couleurs qu'aujourd'hui. **À confirmer (P9)** : elle s'affiche sur les lignes et les totaux, pas sur les Restant ni les soldes. Elle compare toujours au mois précédent du calendrier, même masqué.
- RG25. Solde compte : mêmes valeurs qu'aujourd'hui (lignes d'épargne et d'investissement avec compte, enveloppes, totaux de ces blocs, total général). Les filtres de mois ne la changent pas.
- RG26. Clic sur un montant : ouvre les opérations correspondantes, avec le récapitulatif au survol, sur les mêmes blocs qu'aujourd'hui (revenus, dépenses, crédits, enveloppes).
- RG27. Clic droit « Détails » sur une ligne : comme aujourd'hui.
- RG28. **À confirmer (P10)**, enveloppes en Réel : la cellule montre l'allocation, mais le clic et le survol montrent les dépenses. Le survol commence alors par « Dépensé ce mois ».

### Lignes et sections
- RG29. **À confirmer (P11)** : les sections d'un bloc (par exemple épargne long terme et moyen terme) s'affichent en sous-titres, sans Total ni Restant propres.
- RG30. **À confirmer (P12)** : « Dépenses prévues » disparaît de la vue annuelle (tableau et indicateurs). Les ajouter à la cascade risquerait de compter deux fois des dépenses financées par les enveloppes. Elles restent dans « Prévisionnel ».
- RG31. **À confirmer (P13)** : la ligne séparée « Déblocages de prêt » disparaît. Un déblocage saisi comme revenu sur une ligne de revenu est déjà compté dans les revenus. Un déblocage affecté à un compte d'épargne ou hors budget reste hors de la cascade.

### Indicateurs (contenu de la maquette)
- RG32. Quatre cartes : Revenus (total et moyenne par mois), Dépenses (total et moyenne par mois), Épargne et placements (total et % des revenus), Solde fin de période (avec le solde de début d'année).
- RG33. « Mois par mois » : barres Revenus, Dépenses, Épargne et placements, avec montant au survol.
- RG34. « Emploi des revenus » : Dépenses fixes, Dépenses variables, Crédits et dettes, Épargne et placements, Non affecté (= revenus moins dépenses, épargne et placements), en montant et en % des revenus.
- RG35. « Taux d'épargne par mois » = épargne et placements du tableau / revenus. Conséquence : en Réel, ce taux diffère de celui du tableau de bord, qui part de l'épargne budgétée et en déduit quatre choses (dépenses des enveloppes, retraits d'épargne, dépenses payées depuis un compte d'épargne, opérations affectées à un compte d'épargne), et l'objectif de taux d'épargne n'est plus affiché ici.
- RG36. Les indicateurs reprennent les montants du tableau et portent toujours sur toute l'année : les filtres et la comparaison ne les changent pas.

### Courbe du taux d'épargne
- RG37. Dans « Taux d'épargne par mois », une courbe de janvier à décembre s'affiche au-dessus des 12 valeurs chiffrées, qui restent affichées. Courbe et valeurs concordent et suivent la bascule Budgété / Réel et l'année.
- RG38. Un mois sans données n'a pas de point et sa valeur chiffrée est « - », jamais 0. **À confirmer (P17)** : la courbe s'interrompt à ce mois au lieu de relier ses voisins ; un mois renseigné sans revenu est traité de la même façon (taux non calculable).
- RG39. Une ligne en pointillés donne la moyenne, avec son libellé « moyenne X % ». **À confirmer (P18)** : c'est la moyenne des taux des mois affichés sur la courbe. Elle peut différer du pourcentage de la carte « Épargne et placements » (total épargné / total des revenus).
- RG40. Style : celui de la maquette (courbe violette pleine, moyenne en pointillés), avec survol d'un point donnant mois et taux. **À confirmer (P19)** : l'axe s'adapte aux valeurs, y compris négatives ou au-delà de 100 % ; avec un seul mois renseigné, un point seul ; sans aucun, « Aucune donnée pour <année> ».
- RG41. La courbe a un libellé accessible ; les taux restent lisibles en texte sous elle.

### Filtres du tableau (maquette validée ; reste à confirmer, P15 : RG45 et RG49)
- RG42. Les filtres ne s'appliquent qu'à l'onglet « Tableau ». Ils ne changent que l'affichage, le Total, la Moyenne et la comparaison. Les montants mensuels, les Restant et les soldes restent calculés sur toutes les données.
- RG43. Mois : choix libre, au moins un. Décocher le dernier mois coché est sans effet. Les mois restent dans l'ordre du calendrier. Un mois non renseigné peut être affiché ; il montre « - » et ne compte ni dans le Total ni dans la Moyenne. Aucun mois renseigné affiché : Total et Moyenne « - ».
- RG44. Raccourcis : Année, T1, T2, T3, T4, S1, S2, 3 derniers mois. Un raccourci remplace la sélection ; celui qui correspond à la sélection est mis en évidence.
- RG45. « 3 derniers mois » = les 3 derniers mois **renseignés de l'année affichée**. Conséquences :
  - ce ne sont pas forcément des mois consécutifs ;
  - en Réel, le mois en cours, encore partiel, en fait partie et tire la moyenne ;
  - en Budgété, ce peuvent être des mois futurs déjà initialisés ;
  - il ne remonte pas sur l'année précédente : avec moins de 3 mois renseignés, il n'affiche que ceux-là ; sans aucun, il est désactivé.
- RG46. Blocs : chacun des 7 blocs peut être masqué (bandeau, lignes, Total et Restant du bloc). « Total des dépenses », « Total épargne et placements », leurs Restant et les soldes restent affichés et inchangés. Les lignes visibles peuvent donc ne plus s'additionner jusqu'au Restant.
- RG47. « Masquer les lignes vides » : masque les lignes de détail à zéro ou « - » sur tous les mois affichés. Les Total, Restant et soldes restent.
- RG48. « Totaux seuls » : masque toutes les lignes de détail.
- RG49. Les filtres ne sont pas mémorisés : ils reviennent à « année entière, tous les blocs, options décochées » quand on quitte la Vue annuelle. Ils sont conservés quand on change d'onglet, d'année ou Budgété / Réel.
- RG50. Des mois non consécutifs peuvent être affichés : le solde de début d'une colonne ne correspond alors pas au solde de fin de la colonne précédente, ce qui est normal.

### Comparaison de deux mois (maquette validée ; reste à confirmer, P16 : A différent de B et RG55)
- RG51. L'interrupteur « Comparer » affiche le mois A, le mois B, « Écart » (B moins A) et « Écart % », à la place des mois, du Total et de la Moyenne. La sélection de mois et les raccourcis sont désactivés ; les filtres de blocs et les options restent actifs.
- RG52. A et B sont deux mois différents de l'année affichée. Par défaut : les deux derniers mois renseignés. Les colonnes suivent l'ordre du calendrier ; l'Écart reste B moins A.
- RG53. Écart % = Écart / valeur absolue de A. A à zéro : « - ».
- RG54. Couleur selon le sens favorable : en hausse, revenus, investissements, épargne, enveloppes et Restant sont en vert ; les dépenses (fixes, variables, crédits, total) sont en rouge. En baisse, l'inverse. Écart nul : sans couleur. Le signe « + » ou « − » est toujours affiché.
- RG55. **Mois sans données** : si A ou B n'est pas renseigné, il reste choisissable et affiche « - » ; Écart et Écart % affichent « - », sans couleur. Un mois sans données n'est jamais compté comme zéro. Si l'année n'a pas deux mois renseignés, l'un des deux affiche donc « - ».
- RG56. Dans un mois renseigné, une ligne à zéro ou absente compte pour zéro dans l'écart.
- RG57. Les soldes de début et de fin affichent A et B, sans Écart. La colonne « Solde compte » reste inchangée. L'évolution en % est désactivée pendant la comparaison.
- RG58. En Réel, comparer le mois en cours, partiel, à un mois complet donne un écart trompeur : l'en-tête du mois en cours porte « en cours ». Un mois en cours non initialisé porte « non init. ».

### Défilement
- RG59. Aucune barre de défilement n'est visible sur la Vue annuelle (page et tableau, verticale comme horizontale), sur les trois onglets. Les autres écrans ne changent pas.
- RG60. Le défilement reste possible à la molette, au trackpad et au clavier (flèches, page précédente et suivante, début et fin) ; la zone du tableau peut recevoir le focus.
- RG61. La ligne des mois et la colonne des libellés restent figées.

### Détail du calcul des indicateurs (ajout demandé par le développeur, 2026-12-30)
- RG62. Chaque indicateur de l'onglet « Indicateurs » (les 4 cartes, « Mois par mois », « Emploi des revenus », « Taux d'épargne par mois ») porte un petit « i » qui détaille son calcul : la formule, ce qui est inclus et exclu.
- RG63. Le texte suit la bascule active (il dit « réel » ou « budgété ») et correspond au calcul effectivement fait.
- RG64. Le « i » est un bouton nommé, utilisable au clavier (pas seulement au survol). La bulle se ferme avec Échap, sa croix, un clic à l'extérieur ou un second clic sur le bouton. Aucune nouvelle dépendance ; la bulle « Détails » existante est réutilisée.

### Enveloppes : allocations ou dépenses (ajout demandé par le développeur, 2026-12-30)
- RG65. En Réel, le Tableau a un sélecteur « Enveloppes » : « Allocations » (par défaut) ou « Dépenses ». Il est absent en Budgété, où le tableau montre les allocations. Comme les autres filtres, il n'est pas mémorisé (RG49).
- RG66. En « Dépenses », seules les lignes d'enveloppes et le Total du bloc Enveloppes (mois, Total, Moyenne, évolution, comparaison) montrent les dépenses. Les Restant, les soldes, les grands totaux et les indicateurs restent calculés sur les allocations, et une mention à l'écran le dit. Le bandeau du bloc porte « dépenses ».
- RG67. Les dépenses sont les mêmes montants que le survol et le clic d'une cellule : les dépenses d'enveloppe du mois, sans déduire l'argent revenu sur l'enveloppe. Le survol annonce alors l'allocation du mois.
- RG68. La ligne « Enveloppes supprimées » montre en « Dépenses » les dépenses des enveloppes qui n'existent plus. Elle n'apparaît que si elle a quelque chose à montrer dans la vue choisie.
- RG69. En « Dépenses », la couleur de l'écart et de l'évolution des enveloppes suit la règle des dépenses (hausse en rouge).

### Lignes renommées (ajout demandé par le développeur, 2026-12-30)
- RG70. Dans un bloc, toutes les occurrences d'une même ligne (même identifiant d'un mois à l'autre) forment une seule rangée, sous son nom et sa section les plus récents de l'année affichée (mois initialisés, mois futurs compris, en Réel comme en Budgété). Les lignes d'identifiants différents qui portent ainsi la même section et le même nom partagent une rangée, comme avant. Le clic, le survol, « Détails » et « Solde compte » portent sur la rangée entière, mois sous l'ancien nom compris.

### Lignes de revenu vides (ajout demandé par le développeur, 2026-12-30)
- RG71. Dans le bloc Revenus, une ligne de détail vide ou à zéro sur tous les mois de l'année affichée, dans le mode courant (Budgété ou Réel), n'est pas affichée, sans dépendre de « Masquer les lignes vides ». La règle porte sur l'année entière : la sélection de mois et la comparaison ne la changent pas. Totaux, Restant et soldes sont inchangés ; les autres blocs ne sont pas concernés.

## Parcours utilisateur
Nominal :
1. Ouvrir « Vue annuelle » : onglet Tableau, année en cours, Réel, blocs dépliés, année entière.
2. Lire un mois de haut en bas : solde de début, revenus, sorties, Restant, solde de fin.
3. Choisir T2, masquer les lignes vides : Total et Moyenne portent sur avril à juin.
4. Activer « Comparer » et lire les écarts.
5. Cliquer sur un montant de dépense : les opérations s'ouvrent.
6. Passer sur « Indicateurs » et suivre la courbe du taux d'épargne, puis « Dépenses par catégorie ».

Cas limites :
- Année sans donnée : « - » partout ; indicateurs avec « Aucune donnée pour <année> » ; « 3 derniers mois » désactivé.
- Aucun budget démarré : même état vide, sans erreur.
- Tous les blocs masqués : restent les soldes, les grands totaux et leurs Restant.
- Restant ou solde négatif : en rouge, la chaîne continue.
- Année clôturée : affichage identique.

## Design
Source : `design/maquette-vue-annuelle.html`, **validée par le développeur** dans sa version actuelle (montants fictifs, Budgété / Réel non simulé). La validation vaut pour ce que la maquette montre : tableau, indicateurs, filtres, comparaison de deux mois, courbe du taux d'épargne et absence de barre de défilement.

Disposition des filtres, au-dessus du tableau :
- Première rangée : les 12 mois en boutons, puis les raccourcis. Le raccourci qui correspond à la sélection est mis en évidence.
- Seconde rangée : une pastille colorée par bloc. Troisième rangée (ajustement du 2026-12-30) : « Enveloppes » Allocations / Dépenses en Réel (RG65) à gauche ; à droite, les interrupteurs « Masquer les lignes vides », « Totaux seuls », « Centimes », puis « Comparer » avec les listes « A → B », visibles seulement quand il est activé. Pendant la comparaison, les boutons de mois montrent A et B et sont désactivés.

Les réponses du développeur priment sur la maquette pour ce qu'elle ne montre pas, ou montre autrement :
- Trois onglets, « Tableau » ouvert par défaut (la maquette en a deux et ouvre « Indicateurs »).
- Évolution en %, colonne « Solde compte », clic vers les opérations et « Détails ».
- Sélecteur d'année : celui de l'écran actuel.
- La maquette ne gère pas les mois sans données ni A = B : voir RG38, RG52 et RG55.

Contraintes à 1440 px (environ 1325 px utiles) : avec l'année entière, le tableau tient sans défilement horizontal, évolution affichée comprise. Réutiliser les onglets, la bascule, les panneaux et les couleurs par bloc existants (`app.css`, `organic.css`). La courbe est faite sans nouvelle dépendance.

## Impact technique
- Domaine : cascade mensuelle (totaux, Restant, soldes chaînés depuis le premier mois du budget), montants mis de côté en Réel, Total et Moyenne sur les mois choisis, écarts entre deux mois, indicateurs dont les taux mensuels et leur moyenne. Aucun nouveau type stocké.
- Application et infrastructure : aucune écriture. Supabase : aucun changement.
- Présentation : écran de la vue annuelle (onglets, filtres, tableau, comparaison, indicateurs, courbe du taux, défilement sans barre). La courbe par type, le camembert et les lignes de synthèse actuels sont retirés.
- Tests existants de la vue annuelle à mettre à jour.

## Critères d'acceptation
(A = test automatisé ; M = vérification manuelle)
- CA1. Given j'ouvre « Vue annuelle », Then les onglets sont Tableau (ouvert), Indicateurs, Dépenses par catégorie, avec l'année en cours, Réel, blocs dépliés. (M)
- CA2. Given des revenus de 2 570, des fixes de 673, des variables de 290, des crédits de 202, des investissements de 150, une épargne de 320, des enveloppes de 114 et un solde de début de 180, Then les Restant valent 1 897, 1 607, 1 405, 1 255, 935, 821 et le solde de fin 1 001. (A)
- CA3. Given ce mois, Then le mois suivant a un solde de début de 1 001 ; de même de décembre à janvier. (A)
- CA4. Given le premier mois du budget, Then son solde de début est le solde d'ouverture du compte principal. (A)
- CA5. Given Réel, une enveloppe allouée 50 et dépensée 20, Then la cellule et la cascade comptent 50. (A)
- CA6. Given Réel, une ligne d'épargne avec 200 versés et 80 retirés vers le compte principal, Then elle compte 200. (A)
- CA7. Given Budgété, des mois futurs initialisés, Then soldes et Restant sont chaînés sur les montants budgétés ; un mois non initialisé affiche « - » et le suivant reprend le dernier solde de fin. (A)
- CA8. Given Réel, Then un mois futur ou antérieur au budget affiche « - », soldes compris. (A)
- CA9. Given les valeurs 400, 0, 600, 0 sur quatre mois renseignés affichés, Then Total = 1 000 et Moyenne = 250. (A)
- CA10. Given un bloc, When je le replie puis le déplie, Then ses lignes se masquent puis reviennent ; « Tout replier » agit sur tous les blocs. (M)
- CA11. Given « Évolution mensuelle » activé, Then les % s'affichent selon RG24. (M)
- CA12. Given des comptes liés, Then « Solde compte » et son total affichent les mêmes valeurs qu'avant la refonte. (A pour les valeurs, M pour l'affichage)
- CA13. Given une cellule de dépense avec des opérations, When je la survole puis clique, Then le récapitulatif s'affiche puis les opérations s'ouvrent, filtrées sur la ligne et le mois. (M)
- CA14. Given une ligne, When clic droit puis « Détails », Then le détail actuel s'affiche. (M)
- CA15. Given des dépenses prévues ou un déblocage de prêt déjà compté en revenu, Then aucune ligne ne les ajoute une seconde fois. (A)
- CA16. Given l'onglet Indicateurs, Then cartes et graphiques (RG32 à RG35) concordent avec les totaux de l'année, suivent la bascule et l'année, et ignorent les filtres. (A pour les valeurs, M pour l'affichage)
- CA17. Given l'onglet « Dépenses par catégorie », Then il est inchangé, barre de défilement mise à part. (M)
- CA18. Given seuls avril et juin cochés, Then seules ces colonnes s'affichent, Total = avril + juin, Moyenne = Total / 2, et leurs soldes sont identiques à ceux de l'année entière. (A)
- CA19. Given un seul mois coché, When je le décoche, Then il reste coché. (M)
- CA20. Given des mois renseignés en janvier, février, avril et mai, When « 3 derniers mois », Then février, avril et mai sont affichés ; Given deux mois renseignés, Then ces deux-là ; Given aucun, Then raccourci désactivé. (A)
- CA21. Given un bloc masqué, Then ses lignes, Total et Restant disparaissent, les grands totaux et les soldes ne changent pas. (A pour les valeurs, M pour l'affichage)
- CA22. Given « Masquer les lignes vides » puis « Totaux seuls », Then les lignes concernées (RG47, RG48) disparaissent, les Total, Restant et soldes restent. (M)
- CA23. Given A : revenus 100, dépenses 50 et B : revenus 120, dépenses 60, Then l'écart des revenus est +20 (+20 %, vert) et celui des dépenses +10 (+20 %, rouge) ; Given A à zéro, Then Écart % « - ». (A)
- CA24. Given A ou B non renseigné, Then Écart et Écart % affichent « - » sans couleur. (A)
- CA25. Given la comparaison active, Then les soldes n'ont pas d'écart, la sélection de mois est désactivée et A ne peut pas être égal à B. (M)
- CA26. Given des filtres actifs, When je change d'onglet puis reviens, Then ils sont conservés ; When je quitte la Vue annuelle puis reviens, Then ils sont réinitialisés. (M)
- CA27. Given 1440 px, Then aucune barre de défilement n'est visible sur les trois onglets, même avec l'affichage permanent des barres activé dans macOS. (M)
- CA28. Given un tableau plus haut que sa zone, When je défile à la molette, au trackpad puis au clavier, Then le contenu défile, la ligne des mois et les libellés restant visibles. (M)
- CA29. Given des taux de 20 %, 40 % et un mois sans données entre les deux, Then la courbe a deux points, aucun à 0 pour le mois manquant, et la moyenne affichée est 30 %. (A pour les valeurs, M pour le tracé)
- CA30. Given l'onglet Indicateurs, Then la courbe et sa ligne de moyenne en pointillés s'affichent au-dessus des 12 valeurs, qui concordent avec les points ; le survol d'un point donne mois et taux. (M)

- CA31. Given l'onglet Indicateurs, Then chacun des 7 indicateurs a son bouton « i », nommé. (A)
- CA32. Given la bascule sur Budgété puis Réel, Then le texte de chaque « i » commence par « Montants budgétés. » ou « Montants réels. » et décrit le calcul de ce mode. (A)
- CA33. Given un « i » atteint au clavier, When Entrée puis Échap, Then la bulle s'ouvre puis se ferme. (M)

- CA34. Given Réel, une enveloppe allouée 50 et dépensée 20, When je choisis « Dépenses », Then sa ligne et le Total du bloc montrent 20 ; les Restant, soldes et grands totaux ne changent pas. (A)
- CA35. Given Budgété, Then le sélecteur est absent et les allocations sont affichées. (A)
- CA36. Given une enveloppe supprimée avec des dépenses, Then la ligne « Enveloppes supprimées » les montre en « Dépenses ». (A)
- CA37. Given « Dépenses », Then la mention est visible ; When je quitte la Vue annuelle puis reviens, Then « Allocations » est choisi. (M)

- CA38. Given une ligne nommée « LDDS », puis « LDDS Travaux », puis « LDDS », Then une seule rangée « LDDS » porte tous ses mois ; ses opérations et son solde de compte sont retrouvés. (A)
- CA39. Given une ligne renommée et une nouvelle ligne qui reprend son ancien nom, Then deux rangées distinctes. (A)

- CA40. Given « Centimes » désactivé, Then les montants sont à l'euro ; When je l'active, Then cellules, Total, Moyenne, Restant, soldes, solde compte et écarts ont deux décimales sans « € », les pourcentages inchangés. (A)

- CA41. Given une ligne de revenu budgétée mais sans réel sur l'année, Then elle est affichée en Budgété et pas en Réel ; une ligne à zéro partout n'est jamais affichée ; une ligne vide d'un autre bloc reste. (A)
- CA42. Given un filtre de mois ou une comparaison où une ligne de revenu est vide, mais pas sur l'année, Then elle reste affichée. (A)

## Questions ouvertes
Acquis par la validation de la maquette : P2 (bloc replié), P7 (moyenne avec les zéros), P14 (taux calculé sur le tableau, sans objectif), ainsi que la forme des filtres, de la comparaison et de la courbe.

Propositions à confirmer (les accepter en bloc, ou donner les numéros à changer) :
- P1. Nouvelle spec 0060, 0044 partiellement remplacée.
- P3. Mouvements hors cascade (RG12), dont les retraits d'épargne.
- P4. Chaîne en Budgété et mois non initialisés (RG16).
- P5. Mois en cours, futurs et non initialisés en Réel (RG17).
- P6. Chaîne non recalée à la clôture d'année (RG19).
- P8. Affichage à l'euro (RG23).
- P9. Évolution sur les lignes et totaux seulement (RG24).
- P10. Enveloppes en Réel : clic et survol sur les dépenses (RG28).
- P11. Sections en sous-titres sans Total ni Restant (RG29).
- P12. Retrait des « Dépenses prévues » (RG30).
- P13. Retrait de la ligne « Déblocages de prêt » (RG31).
- P15. « 3 derniers mois » limité aux mois renseignés de l'année affichée (RG45) ; filtres non mémorisés (RG49).
- P16. A toujours différent de B (RG52) ; mois sans données en « - », jamais zéro (RG55).
- P17. Courbe interrompue pour un mois sans données ou sans revenu (RG38).
- P18. Ligne de moyenne = moyenne des taux mensuels (RG39).
- P19. Cas particuliers de la courbe : axe, un seul mois, aucun mois (RG40).
