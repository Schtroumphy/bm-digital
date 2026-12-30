# 0059 — Importer les relevés Crédit Agricole et BoursoBank

- Statut : validée
- Date : 2026-12-29
- Branche prévue : feat/bank_statement_import

## Contexte et objectif

L'accès web de Linxo pose problème, alors que l'import (spec 0013) ne lit que son export. Le développeur veut importer directement les exports de ses banques principales, les réunir dans un seul aperçu, puis catégoriser et valider comme aujourd'hui.

## Périmètre

Inclus :
- Lecture des exports CSV du Crédit Agricole (CA) et de BoursoBank.
- Choix de plusieurs fichiers d'un coup, banque reconnue pour chacun et corrigeable.
- Un seul aperçu, toutes banques et tous comptes confondus, trié par date.
- Libellé lisible calculé à partir du texte de la banque.
- Colonne « Date d'achat » dans l'aperçu.
- Pas de double compte entre deux fichiers qui se chevauchent, ni (au mieux) avec les opérations déjà importées via Linxo.

Exclus :
- Sumeria (aucun export disponible, spec ultérieure).
- Connexion automatique aux banques, formats OFX, QIF, PDF.
- Lecture et contrôle des soldes présents dans les exports.
- Ajout d'un fichier à un aperçu déjà ouvert (on recommence le choix des fichiers).
- Renommage libre du libellé dans l'aperçu.
- Regroupement de plusieurs échéances de prêt en une opération.
- Enregistrement de la date d'achat après l'import (prévu plus tard).
- Toute modification des règles de catégorisation, de validation, de filtres ou d'import par lots (spec 0013 et suivantes).

## Règles de gestion

### Fichiers

- RG1. L'utilisateur choisit un ou plusieurs fichiers en une fois. Ils sont lus dans le navigateur, ni envoyés ni conservés.
- RG2. La banque de chaque fichier est reconnue d'après sa ligne d'en-tête, affichée à côté du nom du fichier, et peut être corrigée par un sélecteur. Le fichier est alors relu avec le format choisi ; si le contenu ne correspond pas, il est en erreur (RG4).
- RG3. L'export Linxo reste accepté et peut être mélangé aux autres.
- RG4. Un fichier illisible ou non reconnu affiche un message d'erreur qui le nomme et en donne la raison. Les autres fichiers sont lus normalement.
- RG5. Une opération illisible est signalée avec le nom du fichier et son numéro, et n'est pas importée.

### Lecture Crédit Agricole

- RG6. Fichier en Windows-1252, séparateur `;`. Le préambule est ignoré.
- RG7. Le fichier contient une section par compte : un titre (« Compte de Dépôt carte n° … », « Livret A carte n° … ») puis une liste. Chaque opération est rattachée au compte de sa section. Un compte « Aucune opération » n'ajoute ni ligne ni erreur, et ne demande pas de correspondance.
- RG8. Le libellé est entre guillemets sur plusieurs lignes. La première ligne donne le type d'opération.
- RG9. Une seule des colonnes « Débit euros » et « Crédit euros » est remplie. Décimale `,`, espaces (y compris insécables) acceptés comme séparateurs de milliers.
- RG10. La date de l'opération est la « Date d'opération » de la banque (validé). Elle sert au tri, au mois proposé, à la date enregistrée, aux soldes et à la détection des doublons.

### Lecture BoursoBank

- RG11. Fichier en UTF-8 avec BOM, séparateur `;`, dates `AAAA-MM-JJ`.
- RG12. Il y a deux colonnes nommées « Solde » : la première est le montant signé de l'opération, la seconde le solde du compte (ignoré). Montant à virgule, négatif = débit.
- RG13. Un fichier peut contenir plusieurs comptes, identifiés par « Numéro Compte » et « Libellé Compte ».
- RG14. La date de l'opération est la « Date Opération ». La colonne « Catégorie » est conservée à titre d'information, comme la catégorie Linxo.

### Date d'achat

- RG15. L'aperçu a une colonne « Date d'achat » (validé), affichée au format `JJ/MM`. Pour le CA, elle vient de la date écrite dans la ligne 2 d'un paiement par carte ou d'un avoir par carte. Elle est vide si le libellé n'en a pas. La date d'une échéance de prêt n'est pas une date d'achat.
- RG16. La date d'achat est une information : elle ne change ni le tri, ni le mois proposé, ni la date enregistrée, ni les doublons. Elle est affichée dans l'aperçu seulement, sans enregistrement ni migration ; sa conservation est prévue plus tard. Le texte brut qui la contient reste dans les notes de l'aperçu.
- RG17. Pour un paiement carte BoursoBank, la colonne reprend la date de « CARTE JJ/MM/AA ».

### Comptes

- RG18. Chaque compte d'un fichier est désigné par son nom suivi des 4 derniers chiffres du numéro (« Compte de Dépôt (x1234) »), et par sa banque. Le numéro complet du compte et le nom du titulaire ne sont pas enregistrés dans les correspondances.
- RG19. La correspondance avec les comptes de l'app utilise le mécanisme existant (bandeau « comptes à rattacher », « Ne pas importer », liste des correspondances). Elle est demandée une fois par compte de banque.

### Libellé et notes

- RG20. Le texte brut de la banque est toujours conservé dans les notes de la ligne (toutes les lignes du libellé CA ; la colonne « Libellé » BoursoBank). Les notes sont visibles et cherchables dans l'aperçu ; elles ne sont pas copiées dans l'annotation de l'opération.
- RG21. Libellé CA selon le type d'opération. Les tronçons sont séparés par ` - ` (avec les espaces, pour ne pas couper « Saint-Exemple »). La « ligne 2 » est la ligne qui suit le type ; on ne découpe jamais le texte entier, dont la dernière ligne peut être un nom ou une ville.

| Type | Règle | Exemple fictif : ligne 2 (et 3) | Libellé |
|---|---|---|---|
| Paiement par carte | dernier tronçon de la ligne 2 | `X0000 SUPERM VILLEX 24/12 - Super Exemple` | Super Exemple |
| Paiement par carte, sans séparateur | ligne 2 sans n° de carte ni date | `X0000 SumUp *Artisan Test 12/12` | SumUp *Artisan Test |
| Avoir | « Avoir » + ligne 2 sans « CARTE », n° de carte ni date | `CARTE X0000 BRICO TEST 13/12` | Avoir BRICO TEST |
| Cotisation | « Cotisation » + ligne 2 | `Offre Test` | Cotisation Offre Test |
| Règlement | ligne 2 sans la date finale | `ASSU. PRET TEST 12/26` | ASSU. PRET TEST |
| Prélèvement | 2e tronçon (nom commercial) | `EXEMPLE ENERGIE SA - Exemple Énergie - QUITTANCE 123` | Exemple Énergie |
| Prélèvement du CA lui-même | 3e tronçon, coupé avant « -ECHEANCE » | `00000 CRCA TEST - Crédit Agricole - ASSURANCE HABITATION -ECHEANCE 12/2026 …` | ASSURANCE HABITATION |
| Virement émis | « Virement émis » + ligne 3 (motif), à défaut dernier tronçon de la ligne 2 | `WEB M TEST - Alex` puis `Compte commun` | Virement émis Compte commun |
| Virement en votre faveur | « Virement reçu » + 2e tronçon (émetteur) | `FRA - Société Test - Ville - Alex TEST` | Virement reçu Société Test |
| Remboursement de prêt | ligne 2 d'origine sans la date `JJ/MM/AA` | `10000000001 05/12/26 INTERETS - LOGEMENT TEST` | 10000000001 INTERETS - LOGEMENT TEST |
| Autre type | type + ligne 2 | | |

- RG22. Libellé BoursoBank : « Libellé Suggéré », à défaut « Libellé ».

### Échéances de prêt CA

- RG23. Une opération par échéance, sans regroupement ni nom inventé. Le libellé est celui de la banque, avec le numéro de contrat (celui des feuilles de budget) et sans la date. La ligne portant le titulaire et la ville n'entre pas dans le libellé ; le texte brut complet reste dans les notes. L'assurance de prêt (« Règlement ») reste une opération à part.
- RG24. Le motif proposé par « Mémoriser la règle » contient le numéro de contrat et pas la date : la règle ressert le mois suivant, et chaque contrat garde sa propre ligne de budget et sa propre catégorie.
- RG25. Le rattachement à une ligne de crédit suit le fonctionnement actuel : choisi par l'utilisateur, puis mémorisé. La ligne de crédit doit être sur le même compte que l'échéance.

### Nature proposée

- RG26. Les mots-clés actuels s'appliquent (« retrait » ; « virement émis », qui donne « À qualifier »). En plus, un débit BoursoBank dont le texte brut commence par « VIR » est « À qualifier ». Les règles mémorisées restent prioritaires.
- RG27. Deux faces d'un virement entre deux banques présentes dans le même aperçu sont rapprochées comme aujourd'hui (spec 0016).

### Doublons

- RG28. Une opération est identifiée par son compte, sa date, son sens, son montant et le texte brut de la banque, jamais par le libellé calculé. Changer la règle de libellé, ou le « Libellé Suggéré » chez BoursoBank, ne crée donc pas de doublon.
- RG29. Une opération présente dans deux fichiers du même lot et du même format n'apparaît qu'une fois. Deux opérations identiques dans un même fichier restent deux opérations. Pour une même opération, on garde le plus grand nombre d'occurrences trouvé dans un seul fichier.
- RG30. Une opération déjà importée depuis le même format est « Déjà importée » et verrouillée (spec 0013, RG82 et RG83).
- RG31. Une opération déjà présente dans l'application par un import précédent, Linxo compris, est affichée comme **doublon**, même si son texte diffère. Critères : même compte de l'app, même sens, même montant au centime, même date bancaire, sans écart de jour. Le libellé, la catégorie et la date d'achat n'entrent pas dans le critère. Cela vaut aussi pour les virements et retraits déjà importés.
- RG32. Une opération existante ne désigne qu'une seule ligne de doublon. Les correspondances exactes (RG30) sont servies d'abord. S'il reste plusieurs lignes possibles, on retient en priorité celle dont le commerçant ou la date d'achat se retrouve dans le texte déjà importé, sinon la première du fichier.
- RG33. Un doublon détecté par RG31 est barré, grisé, décoché, avec la pastille « Doublon ». Contrairement à « Déjà importée » (RG30), il reste cochable : deux achats différents de même montant le même jour ne sont pas distinguables à coup sûr. Une saisie faite à la main reste seulement signalée « Saisie manuelle semblable », comme aujourd'hui.
- RG34. La détection de RG31 vaut aussi dans l'autre sens : une ligne Linxo déjà importée depuis un relevé, ou présente dans un relevé du même lot, est affichée « Doublon ».

## Parcours utilisateur

Nominal : « Importer », choisir les fichiers CA et BoursoBank, rattacher les nouveaux comptes, vérifier l'aperçu, qualifier et catégoriser, importer (en une ou plusieurs fois), récapitulatif.

Cas limites :
- Compte sans opération (RG7).
- Deux fichiers qui se chevauchent, ou le même fichier choisi deux fois (RG29).
- Un fichier illisible parmi plusieurs (RG4).
- Banque détectée puis corrigée à tort (RG2).
- Mois déjà importé via Linxo (RG31).
- Plusieurs échéances de prêt le même jour avec la même fin de texte (RG23, RG24).
- Opération sans date d'achat : colonne vide (RG15).
- Type d'opération CA non listé (RG21, « Autre type »).

## Design

Pas de maquette : le design proposé ci-dessous est **validé par le développeur**, avec une seule liste par date et une pastille de compte. La colonne « Date d'achat » a été demandée ensuite. L'étape 1, le résumé des fichiers et cette colonne changent ; le reste de l'aperçu, les filtres, les pastilles et la barre d'action de la spec 0013 sont réutilisés (`ImportWizard`, `ImportRow`, `organic.css`, `su-select`, `alert-box`, `AccountDot`).

Étape 1, vide :
```
Importer des dépenses                        [Correspondances de comptes]  [Annuler]
 (1) Fichiers ── (2) Aperçu ── (3) Récapitulatif
 Choisissez vos relevés (Crédit Agricole, BoursoBank, Linxo)
 [ Choisir des fichiers ]     Vous pouvez en sélectionner plusieurs.
```

Étape 2, résumé des fichiers (remplace « Fichier : … ») :
```
 releve-ca.csv       [Crédit Agricole v]   40 lignes
 releve-bourso.csv   [BoursoBank      v]   17 lignes
 autre.csv           [Choisir…        v]
   ! autre.csv : format non reconnu, aucune ligne lue.        (alert-box)
                                                      [Changer les fichiers]
```

Aperçu trié par date, tous comptes mêlés. Chaque ligne porte la pastille de son compte :
```
 ☐ Date     Date d'achat  Libellé / notes                          Montant  Nature         Rattacher à   Mois   État
 ☑ 28 déc.  24/12         ● Super Exemple                            50,00  Dépense v      Courses v     déc. v [Nouveau]
                            Paiement par carte X0000 SUPERM…
 ☐ 05 déc.                ● 10000000001 INTERETS - LOGEMENT TEST    100,00  Dépense v      Choisir… v    déc. v [À rattacher]
 ☐ 04 déc.                ● Virement émis Compte commun             500,00  À qualifier v  —             déc. v [À qualifier]
 ☐ 04 déc.                ● ~~Exemple Énergie~~                    ~~60,00~~  Dépense v      Énergie v     déc. v [Doublon]
```

États : vide, lecture (« Analyse des fichiers en cours… »), aperçu, fichier en erreur, tous les fichiers en erreur (on reste à l'étape 1 avec les messages).

## Impact technique (quoi, pas comment)

- Infrastructure : un lecteur par format (CA, BoursoBank, Linxo existant) et la reconnaissance du format. Aucune dépendance ajoutée.
- Domaine : règles de libellé par type d'opération ; lecture de la date d'achat ; identification d'une opération (RG28) sans changer les empreintes Linxo déjà stockées ; motif de règle proposé.
- Application : préparer un aperçu à partir de plusieurs fichiers ; dédoublonnage entre fichiers (RG29) ; détection des doublons entre formats (RG31 à RG34). La validation est inchangée.
- Présentation : choix multiple, résumé des fichiers avec sélecteur de banque, colonne « Date d'achat », tri par date, textes qui citent « Linxo ».
- Données et Supabase : aucun changement de schéma ni migration. Les correspondances de comptes existantes sont réutilisées.
- Documentation : architecture ; compléter les ADR 0010 et 0013 ; renvoi depuis la spec 0013.
- Tests : fichiers d'exemple fictifs uniquement. Les exports réels restent hors de git.

## Critères d'acceptation

(Auto = test automatisé ; Man = vérification manuelle.)

- CA1. Given un export CA en Windows-1252 avec préambule, When je le charge, Then accents, dates, montants, sens et libellés multilignes sont corrects. (Auto)
- CA2. Given un export CA à trois comptes dont deux sans opération, Then seules les opérations du premier apparaissent, sans erreur, et une seule correspondance est demandée. (Auto)
- CA3. Given un montant `1 234,56` avec espace insécable, Then il vaut 1234.56. (Auto)
- CA4. Given un export BoursoBank à deux comptes, Then le montant vient de la première colonne « Solde », le signe donne le sens et chaque ligne a son compte. (Auto)
- CA5. Given chaque exemple du tableau de RG21, Then le libellé obtenu est celui du tableau. (Auto)
- CA6. Given un commerçant « Saint-Exemple » après ` - `, Then le nom n'est pas tronqué. (Auto)
- CA7. Given une ligne CA ou BoursoBank, Then ses notes contiennent le texte brut de la banque. (Auto)
- CA8. Given deux échéances de prêt le même jour avec la même fin de texte, Then deux lignes dont le libellé porte chacun son numéro de contrat, sans date ; When je mémorise une règle pour chacune, Then le mois suivant chaque contrat retrouve sa propre cible et catégorie. (Auto)
- CA9. Given un fichier CA et un fichier BoursoBank choisis ensemble, Then un seul aperçu trié par date, avec la pastille de compte sur chaque ligne. (Auto sur le tri, Man sur l'écran)
- CA10. Given deux fichiers qui se chevauchent, Then chaque opération commune apparaît une fois ; Given deux achats identiques dans un même fichier, Then les deux apparaissent. (Auto)
- CA11. Given un import validé, When je recharge le même fichier, Then les lignes sont « Déjà importée » et verrouillées, même si le « Libellé Suggéré » a changé. (Auto)
- CA12. Given un paiement carte acheté le 24/12 et opéré le 28/12, Then la ligne est datée du 28/12 et la colonne « Date d'achat » montre 24/12. (Auto, Man)
- CA13. Given un prélèvement, un virement ou une échéance de prêt, Then la colonne « Date d'achat » est vide. (Auto)
- CA14. Given une opération importée via Linxo et la même dans un relevé de banque (même compte de l'app, date, sens, montant) avec un libellé différent, Then elle est affichée « Doublon », barrée, décochée et cochable. (Auto, Man)
- CA15. Given une seule opération de 10,00 € déjà importée et deux lignes de 10,00 € le même jour sur le même compte, Then une seule est « Doublon », celle du même commerçant s'il est reconnu. (Auto)
- CA16. Given un écart d'un jour, un autre compte ou un autre montant, Then la ligne n'est pas « Doublon ». (Auto)
- CA17. Given un fichier non reconnu parmi deux fichiers valides, Then un message le nomme et les deux autres sont dans l'aperçu. (Auto, Man)
- CA18. Given une banque détectée, When je la change dans le sélecteur, Then le fichier est relu avec ce format, et un message nomme le fichier s'il ne correspond pas. (Auto, Man)
- CA19. Given un débit « Virement émis » (CA) ou « VIR … » (BoursoBank) sans règle, Then il est « À qualifier » et décoché. (Auto)
- CA20. Given un virement du CA vers BoursoBank présent dans les deux fichiers, Then les deux faces sont proposées liées. (Auto)
- CA21. Given un export Linxo seul, sans relevé de banque importé auparavant, Then son comportement est inchangé et les tests existants passent. (Auto)
- CA22. Given un import validé, Then ni le numéro de compte complet ni le nom du titulaire ne figurent dans les correspondances enregistrées. (Auto)
- CA23. `npm run build` et les tests passent, sans nouvelle dépendance. (Auto)
- CA24. Given un paiement carte BoursoBank « CARTE 16/12/26 … » opéré le 17/12, Then la colonne « Date d'achat » montre 16/12. (Auto)
- CA25. Given une opération importée depuis un relevé de banque, When la même figure dans un export Linxo (même compte, date, sens, montant), dans le même lot ou plus tard, Then la ligne Linxo est « Doublon ». (Auto)

## Questions ouvertes

Aucune.

## Décisions du développeur

- Date enregistrée, tri et doublons : date d'opération de la banque. La date d'achat a sa colonne dans l'aperçu.
- Banque détectée, corrigeable. Fichier en erreur : message qui le nomme, les autres sont lus.
- Échéances de prêt : numéro de contrat et texte d'origine sans la date, une opération par échéance, ligne de crédit choisie une fois par contrat puis mémorisée.
- Import depuis l'application ; une opération déjà présente s'affiche comme doublon.
- Pas de maquette : design proposé retenu, une seule liste par date avec pastille de compte.
- Autres propositions acceptées : libellés par type, « Libellé Suggéré » BoursoBank, import Linxo conservé, texte brut dans l'aperçu seulement, « VIR » BoursoBank à qualifier, doublon à libellé différent cochable, saisie manuelle seulement signalée, assurance de prêt à part.
- Date d'achat dans l'aperçu seulement pour l'instant, remplie pour le CA et BoursoBank.
- Détection des doublons aussi pour les lignes Linxo face aux relevés de banque.

## Points à vérifier à l'usage

- La détection des doublons à date exacte n'a pas pu être vérifiée sur une même opération : les exports Linxo et ceux des banques disponibles ne couvrent pas la même période.
- Seules des lignes d'intérêts figurent dans l'export de décembre. Un export contenant des lignes de capital permettrait de vérifier leur libellé.
