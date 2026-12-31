# 0058 — Bilan annuel

- Statut : retirée le 2026-12-30 (onglet et code supprimés, remplacés par la refonte de l'onglet annuel ; table `yearly_analyses` conservée)
- Date : 2026-12-08 (phase 2 révisée le 2026-12-09 : Ollama local à la place de Claude et de l'Edge Function)
- Branche prévue : feat/bilan_annuel

## Contexte et objectif
Le développeur veut une page « Bilan <année> » qui résume l'année : où en est le patrimoine, comment se sont comportés revenus, dépenses et épargne mois par mois, ce qui a dérapé et ce qui a été atteint. Une analyse rédigée par l'IA propose ensuite des tendances et des pistes pour l'année suivante.

Une seule spec, livrée en **deux PR** :
- **Phase 1** (livrée d'abord) : bilan déterministe, sans IA, construit sur l'existant (vue annuelle, indicateurs de catégories, tableau de bord, objectifs par année, évolution du patrimoine, taux d'épargne).
- **Phase 2** : bouton « Générer l'analyse » (modèle local via Ollama, appelé directement depuis le navigateur), cache, lien avec la préparation de l'année suivante (spec 0033). Les données du bilan ne quittent plus la machine du développeur.

## Périmètre
Inclus :
- Nouvel onglet « Bilan » avec sélecteur d'année.
- Phase 1 : patrimoine, mois par mois, tops, objectifs, faits marquants.
- Phase 2 : analyse IA, cache, régénération, indicateur « obsolète », pistes vers la spec 0033.

Exclus : chatbot, alertes proactives, export PDF, comparaisons multi-années, modification automatique du budget par l'IA.

## Règles de gestion

### Phase 1
- RG1. Années proposées : toutes celles qui ont au moins une écriture ou un budget. L'année affichée par défaut est l'année en cours (ou la plus récente disponible).
- RG2. Année en cours : bilan provisoire, bandeau « Année en cours, bilan provisoire ». Les mois futurs sont affichés vides et exclus des moyennes.
- RG3. Patrimoine : valeur au 1er janvier (solde de fin décembre N-1), valeur au 31 décembre, et variation (montant et %). Pour l'année en cours, « au 31 décembre » = patrimoine au dernier jour connu (libellé « au <date> »). Si le patrimoine au 1er janvier est inconnu, la variation affiche « non disponible » (jamais 0).
- RG4. Mois par mois (12 lignes) : revenus, dépenses, solde (revenus − dépenses), taux d'épargne, avec totaux annuels. Les virements entre comptes et les entrées d'enveloppes sont exclus des revenus et dépenses, comme le tableau de bord.
- RG5. Top 5 des catégories par dépenses réelles de l'année, avec budgété, réel et écart. Toutes les enveloppes, triées par écart (le plus défavorable d'abord), avec budgété, réel, écart. Les écarts sont annuels (somme des mois).
- RG6. Objectifs de l'année (spec 0032) : chaque objectif avec son statut « atteint » ou « non atteint » et sa progression. Aucun objectif : section en état vide.
- RG7. Faits marquants :
  - meilleur et pire mois = plus haut et plus bas solde du mois ;
  - plus grosse dépense = opération unique la plus élevée, affichée par catégorie et date, **sans libellé bancaire** ;
  - dérive récurrente = catégorie ou enveloppe dont le réel dépasse le budget dans au moins 3 mois ;
  - mois de dépassement = mois où les dépenses totales dépassent le budget total du mois, avec, en détail, la liste des enveloppes en dépassement.
  Un fait non calculable (pas de données) est omis, pas affiché à zéro.
- RG8. Le bilan est en lecture seule et ne modifie aucune donnée.

### Phase 2
- RG9. Le bouton « Générer l'analyse » envoie au modèle local uniquement le bilan agrégé (`analysisPayload`, conservé tel quel) : montants exacts, intitulés de catégories, d'enveloppes et d'objectifs (noms choisis par l'utilisateur), mois, faits marquants (plus grosse dépense sans libellé). Jamais d'écritures brutes, de libellés bancaires ni de noms de comptes. La charge ne quitte plus la machine : elle va du navigateur à Ollama en local. Elle porte aussi la couverture des données (RG19).
- RG10. L'appel part directement du navigateur vers Ollama (`/api/chat` ou `/api/generate`). Le paramètre `format` reçoit un objet JSON Schema (sorties structurées d'Ollama) qui décrit exactement le format de RG21 (trois rubriques, `pistes` de 3 à 5 chaînes), et non `format: 'json'` seul, qui garantit un JSON valide mais pas sa forme. Pas de proxy, pas d'Edge Function, pas de clé, pas de JWT dédié.
  - URL : variable `VITE_OLLAMA_URL`, défaut `http://localhost:11434`.
  - Modèle : variable `VITE_OLLAMA_MODEL`, aucune valeur codée en dur. Variable absente : l'analyse n'est pas proposée, un message indique de la définir.
  - Prérequis utilisateur (documentés dans le README) : Ollama lancé, modèle téléchargé, et `OLLAMA_ORIGINS` autorisant l'origine de l'app (`http://localhost:5180` en dev).
- RG11. Contraintes sur le modèle choisi par le développeur (le modèle n'est pas encore connu) :
  - rédiger correctement en français ;
  - respecter une sortie JSON structurée ;
  - contexte suffisant pour la charge agrégée complète : la requête fixe explicitement la taille de contexte (Ollama tronque sinon en silence), et l'implementer mesure la taille de la charge pour la dimensionner.
  Aucune limite quotidienne de générations.
- RG12. Une génération par clic. Après une première analyse, le bouton devient « Régénérer ». Pendant la génération (y compris la nouvelle tentative de RG13), le bouton reste désactivé et une animation « en cours » s'affiche près du bouton (points ou spinner) à la place de tout message de patience fixe :
  - animation CSS légère, sans nouvelle dépendance ;
  - `prefers-reduced-motion: reduce` : animation supprimée ou remplacée par un indicateur statique (par exemple « … ») ;
  - accessible : conteneur `role="status"` avec `aria-live="polite"` et libellé « Génération en cours » ; l'animation seule ne suffit pas, le libellé textuel accessible est toujours présent ;
  - visible à 1440 px, couleurs par les tokens, lisible en thème clair et sombre ;
  - l'indicateur disparaît à la fin (succès ou erreur) et le bouton redevient actif.
- RG13. (révisée le 2026-12-09, remplace la version « texte + pistes ») Résultat attendu : un objet JSON en trois rubriques courtes, voir RG21 (schéma et validation stricte). Réponse non conforme (après la validation tolérante de RG21) : une seule nouvelle tentative automatique, soit un seul appel supplémentaire à Ollama avec la même requête, avant d'afficher l'erreur. Pendant ce temps le bouton reste désactivé et l'animation « en cours » (RG12) continue. Si la 2e réponse est conforme : succès, comme une génération normale. Si elle ne l'est pas non plus : erreur « invalid », rien n'est enregistré ni affiché comme analyse, message dédié (RG17). Les erreurs de connexion ou de modèle absent ne déclenchent pas de nouvelle tentative.
- RG14. Cache : l'analyse est stockée (table `yearly_analyses`, protégée par RLS : chaque utilisateur ne voit que les siennes) avec année, rubriques « constats » et « points d'attention » (JSON), pistes (JSON = tableau de 3 à 5 chaînes), empreinte du bilan agrégé, date, modèle (changement de schéma : RG21). Le navigateur lit et écrit directement la table. À l'ouverture du bilan, l'analyse en cache s'affiche sans appel à Ollama. Si l'écriture du cache échoue, l'analyse générée reste affichée avec un avertissement.
- RG15. Si l'empreinte du bilan agrégé actuel diffère de celle stockée, l'analyse est marquée « Analyse obsolète » (toujours lisible) avec invitation à régénérer.
- RG16. Chaque piste a un bouton « Utiliser dans la préparation de <N+1> » qui ouvre l'écran Objectifs sur l'année N+1 avec, en haut, un bandeau fermable « Note du bilan » contenant le texte de la piste (amendé le 2026-12-09 : la spec 0033 n'a ni assistant ni champ de note). La note n'est qu'en mémoire (état de l'application) : ni stockage ni modification budgétaire. Le bouton n'est proposé que si l'année N+1 est affichable dans l'écran Objectifs (au plus l'année suivante).
- RG17. Erreurs, chacune avec un message clair ; l'éventuelle analyse précédente reste affichée et le bilan Phase 1 reste utilisable :
  - Ollama injoignable : message expliquant de lancer Ollama et de régler `OLLAMA_ORIGINS` pour l'origine de l'app ;
  - modèle absent (non téléchargé) : message indiquant le nom du modèle configuré et de le télécharger ;
  - réponse non conforme après la nouvelle tentative (erreur « invalid », RG13) : le message dit quelle partie manque ou est invalide (rubrique constats, nombre de pistes inférieur à 3, JSON illisible…), précise que rien n'a été enregistré, et propose de réessayer ou de changer de modèle (`VITE_OLLAMA_MODEL`). La réponse brute du modèle, tronquée (par exemple à 2 000 caractères), est écrite dans la console du navigateur pour diagnostic ; elle n'apparaît jamais dans l'interface ni dans le cache ;
  - erreur d'écriture du cache (RG14).
- RG18. Retiré par rapport à la version Claude (déjà commitée sur `feat/bilan_analyse_ia`, à supprimer) : l'Edge Function et le dossier `supabase/functions/`, la migration `analysis_usage` et la fonction `consume_generation`, la limite quotidienne, la clé `ANTHROPIC_API_KEY`, l'appel avec JWT. L'ADR 0045 (Edge Functions pour les API tierces) est marquée « remplacée » (par la décision Ollama local, à consigner dans un nouvel ADR) et son entrée de `docs/adr/README.md` mise à jour. Conservés : `analysisPayload`, l'empreinte, la table `yearly_analyses` avec RLS, l'indicateur « obsolète », le bouton « Utiliser dans la préparation de N+1 » (RG16), les écrans.

### Phase 2, correctifs après test manuel (2026-12-09, modèle `mistral:latest`)
Constat : l'analyse affirmait « revenus +34,5 % par rapport à l'année précédente, de 10 100 € à 13 457 € » alors qu'il n'existe aucune année précédente et que les données de 2026 ne couvrent que septembre à décembre (le modèle a comparé le premier et le dernier mois). Les trois règles suivantes corrigent cela.

- RG19. Couverture dans la charge. `analysisPayload` porte explicitement une rubrique « couverture » : liste des mois renseignés (mois initialisés), premier et dernier mois renseignés, nombre de mois, indicateur « année partielle » (moins de 12 mois renseignés), indicateur « bilan provisoire » (année en cours), et « aucune année précédente disponible » (booléen). Ces éléments entrent dans l'empreinte (RG15).
- RG20. Consignes du prompt. Le prompt contient des interdictions explicites et lisibles dans le code :
  - aucune comparaison à une année précédente (même si une valeur y ressemble) ;
  - aucune extrapolation à l'année pleine (pas de « sur l'année », de projection, de total annualisé) ;
  - parler « sur les N mois renseignés (de <mois> à <mois>) » dès que l'année est partielle ;
  - aucun pourcentage, chiffre ou fait absent de la charge : ne rien inventer ;
  - une évolution entre deux mois est nommée comme telle (« entre septembre et décembre »), jamais présentée comme annuelle.
  Le prompt demande aussi le français, des puces courtes, et le format de RG21.
- RG21. Format en rubriques courtes (option retenue par le développeur : rubriques structurées). Schéma JSON attendu (décrit aussi dans le paramètre `format` d'Ollama, RG10) :
  ```
  { "constats":   [ "…", … ],   // 2 à 5 puces
    "attention":  [ "…", … ],   // 0 à 4 puces (peut être vide)
    "pistes":     [ "…", … ] }  // 3 à 5 puces
  ```
  - Chaque puce : chaîne non vide après suppression des espaces, 200 caractères au maximum, sans retour à la ligne.
  - Validation : JSON valide, objet avec ces trois rubriques (`attention` facultative), types et bornes ci-dessus, avec la tolérance limitée décrite plus bas. Toute entorse non récupérable (voir « validation tolérante » ci-dessous) : réponse non conforme (RG13).
  - Validation tolérante, limitée à ce qui est récupérable sans inventer de contenu. Acceptés : une piste ou une puce donnée sous forme d'objet à un seul champ texte (le texte est extrait) ; plus de 5 pistes (tronquées aux 5 premières) ; plus de 5 constats ou plus de 4 points d'attention (tronqués de même) ; espaces superflus (supprimés) ; clés supplémentaires (ignorées). Refusés : JSON invalide ; rubrique `constats` ou `pistes` absente ; moins de 3 pistes ; moins de 2 constats ; puce vide ou non textuelle sans champ texte unique ; puce de plus de 200 caractères (aucune coupure silencieuse du texte) ; objet à plusieurs champs. `attention` absente est acceptée et vaut vide.
  - Le schéma envoyé dans `format` exprime les bornes strictes (la tolérance ne sert que si le modèle les enfreint malgré tout).
  - Les pistes ne sont pas répétées dans les constats ni les points d'attention (une piste reprise mot pour mot ailleurs est une entorse) ; elles restent un tableau de 3 à 5 chaînes pour RG16.
  - Affichage : trois blocs titrés « Constats », « Points d'attention » (masqué s'il est vide) et « Pistes pour <N+1> », chacun en liste à puces. Plus de bloc de texte libre.
  - Stockage : le texte libre disparaît. Migration corrective à ajouter (la migration `20261209120000_yearly_analyses.sql`, déjà appliquée, n'est pas modifiée) : `alter table yearly_analyses` ajoute `sections jsonb not null` (objet `{constats, attention}`) avec un contrôle `jsonb_typeof = 'object'`, et supprime la colonne `text`. `suggestions jsonb` est conservée telle quelle (pistes). La table étant vide (0 ligne), aucune reprise de données n'est nécessaire ; retour arrière documenté dans l'en-tête de la migration.

### Ajout : graphiques du bilan (sans IA)
Deux graphiques dans l'onglet Bilan, calculés à partir des données du bilan (phase 1 inchangée, RG1 à RG8 non modifiées). Pas de graphique pour les catégories ni pour revenus/dépenses (non retenus).
- RG22. Graphique « Évolution du patrimoine » : courbe du patrimoine de l'année, du 1er janvier (ou, s'il est inconnu, du premier point connu) jusqu'à la dernière date connue, au pas des données d'évolution du patrimoine existantes. Le point de départ et le point d'arrivée sont étiquetés (date et montant). Si le 1er janvier est inconnu, le graphique l'indique (« Départ au <date> : 1er janvier non disponible ») et ne trace rien avant. Un seul point connu : un repère sans ligne. Aucun point : état vide (« Évolution du patrimoine non disponible »).
- RG23. Graphique « Calendrier des dépassements » : une ligne de 12 pastilles (janvier à décembre). Chaque pastille est dans l'un des états : dépassement du budget (RG7 : dépenses totales > budget total du mois), dans le budget, ou sans données (grisée). Le meilleur et le pire mois (RG7) sont repérés par un marqueur distinct (▲ meilleur, ▼ pire), cumulable avec un dépassement. Une année partielle laisse les mois non renseignés grisés (pas de dépassement inventé).
- RG24. Contraintes communes aux graphiques :
  - aucune nouvelle dépendance runtime : SVG en ligne, calculé à partir des données ;
  - accessibilité : l'information n'est jamais portée par la couleur seule (forme, symbole ou texte en plus : « ! » dépassement, « ✓ » dans le budget, « – » sans données, ▲ et ▼) ; chaque graphique a un texte alternatif (résumé en une phrase) et un équivalent tableau (visible ou réservé aux lecteurs d'écran) ;
  - couleurs par les tokens de `organic.css` / `app.css`, lisibles en thème clair et sombre ;
  - lisibles à 1440 px sans débordement ;
  - lecture seule, aucune donnée modifiée.

### Ajout : mois des dérives et des dépassements (retour du test manuel, 2026-12-09)
Constat : l'analyse écrivait « la catégorie Joint a été dépassée » sans dire quel mois. Les dérives récurrentes (`highlights.drifts` du rapport, `drifts` de la charge d'analyse) ne portent que le nombre de mois, jamais la liste : le modèle ne peut pas la connaître et, s'il cite un mois, il l'invente. L'écran des faits marquants n'affiche aussi que ce nombre. Décision : lister les mois partout. Les règles RG1 à RG8 ne sont pas réécrites ; RG25 complète la règle des dérives récurrentes de RG7.
- RG25. (Phase 1, complète RG7) Chaque dérive récurrente porte, en plus de son type (catégorie ou enveloppe), de son nom et de son nombre de mois, la **liste des mois en dépassement**, chacun avec l'écart de ce mois (réel moins budget, strictement positif), triés du mois le plus ancien au plus récent. Seuil inchangé : au moins 3 mois. Le nombre de mois est égal à la longueur de la liste.
  - Affichage dans les faits marquants : une ligne par dérive, au format `Joint (catégorie) : octobre +45 €, novembre +20 €, décembre +12 €`. Le type est toujours indiqué entre parenthèses (« catégorie » ou « enveloppe »). Liste complète, jamais tronquée ; retour à la ligne autorisé pour les longues listes (jusqu'à 12 mois) sans débordement à 1440 px. Texte seul, lisible sans couleur ; le signe « + » porte l'idée de dépassement.
  - Mois sans budget : un mois où la ligne n'a pas de budget n'est pas un dépassement et n'entre pas dans la liste. Un mois sans données (non renseigné) n'y entre pas non plus.
  - Doublon de nom : une catégorie et une enveloppe peuvent s'appeler pareil (par exemple « Joint »). Les deux dérives restent distinctes par leur type, à l'écran comme dans la charge ; elles ne sont jamais fusionnées.
- RG26. (Phase 2, complète RG9 et RG20) `analysisPayload.drifts` porte la même liste : pour chaque dérive, type, nom et `{ month, over }` par mois en dépassement (mois et montants seulement, aucun libellé bancaire). Les mois en dépassement du budget total (`overruns`) portent eux aussi leur mois, avec, pour chacun, l'écart et la liste des enveloppes en dépassement. Ces listes entrent dans l'empreinte (RG15) : l'empreinte change si un mois ou un écart change.
- RG27. (Phase 2, complète RG20) Le prompt impose de citer les mois de la liste dès qu'il est question d'un dépassement (dérive ou mois en dépassement du budget total) ; d'écrire « mois non précisé » plutôt que de deviner ; et interdit d'inventer un mois ou un montant absent de la charge. Il rappelle que deux éléments de même nom mais de type différent (catégorie, enveloppe) sont distincts.

## Parcours utilisateur
Nominal :
1. J'ouvre l'onglet « Bilan », l'année en cours s'affiche avec le bandeau provisoire.
2. Je choisis 2025 dans le sélecteur : bilan complet.
3. (Phase 2) Je clique « Générer l'analyse » : état de chargement, puis texte et pistes.
4. Je clique « Utiliser dans la préparation de 2027 » sur une piste : l'assistant s'ouvre avec la note.

Cas limites :
- Patrimoine au 1er janvier inconnu : variation « non disponible ».
- Année avec peu de mois : moyennes sur les mois existants.
- Aucun objectif, aucune dérive : sections vides ou omises.
- Données modifiées après génération : « Analyse obsolète ».
- Année partielle (par exemple 2026 : mois initialisés de septembre à décembre) : la charge annonce « année partielle, 4 mois, de septembre à décembre, aucune année précédente » ; l'analyse parle « sur les 4 mois renseignés » et ne compare ni à une année précédente ni à une année pleine ; une évolution est dite « entre septembre et décembre ». Les graphiques grisent les mois sans données.
- Patrimoine du 1er janvier inconnu : le graphique de patrimoine démarre au premier point connu et l'indique.
- Réponse du modèle avec une rubrique manquante, trop de pistes ou une puce vide : rejet (RG21).
- Ollama éteint, origine non autorisée, modèle absent, réponse non conforme : message dédié (RG17), bilan intact.
- Génération longue : indicateur de chargement, bouton désactivé.
- Cache non écrit : l'analyse reste visible avec un avertissement.

## Design
Design proposé, à valider. Desktop 1440 px, composants et tokens existants (`panel`, tableaux, boutons, `organic.css`), sélecteur d'année comme sur Objectifs.

```
Bilan            [‹ 2026 ›]
┌ Année en cours, bilan provisoire ─────────────────────────────┐
Patrimoine
┌──────────────┬──────────────┬─────────────────────────────────┐
│ Au 1er janv. │ Au 08 déc.   │ Variation                       │
│ 42 000 €     │ 47 300 €     │ +5 300 € (+12,6 %)              │
└──────────────┴──────────────┴─────────────────────────────────┘
Mois par mois
 Mois   Revenus  Dépenses  Solde   Taux d'épargne
 Janv.  2 800 €  2 450 €   +350 €  12,5 %
 ...                       Total / moyenne
Top catégories (5)          Enveloppes (écart annuel)
 Catégorie  Budget Réel Écart   Enveloppe  Budget Réel Écart
Objectifs
 [Fonds de secours  Atteint]  [Voyage  Non atteint 62 %]
Faits marquants
 Meilleur mois : mars (+620 €)   Pire mois : août (−410 €)
 Plus grosse dépense : 1 200 € · Santé · 12/05
 Dérives récurrentes : Restaurants (5 mois)
 Mois en dépassement : août, déc. (détail : Loisirs, Courses)
Analyse (phase 2)
┌───────────────────────────────────────────────────────────────┐
│ [Générer l'analyse]    ou    [Régénérer]  « Analyse obsolète »│
│ Texte des tendances…                                          │
│ Pistes pour 2027 :                                            │
│  1. … [Utiliser dans la préparation de 2027]                  │
└───────────────────────────────────────────────────────────────┘
```
États de la page : année vide (« Aucune donnée pour <année> »), chargé, provisoire, patrimoine inconnu.

Section Analyse (révisée, design proposé, à valider) :
```
Analyse
┌───────────────────────────────────────────────────────────────┐
│ Générée en local (Ollama · <modèle>) : vos données restent    │
│ sur cette machine.                                            │
│ [Générer l'analyse]   ou   [Régénérer]  « Analyse obsolète »  │
│ En cours : [Générer l'analyse] (désactivé)  Génération en cours ● ● ● │
│ Constats                                                      │
│  • puce courte                                                │
│  • puce courte                                                │
│ Points d'attention            (masqué si vide)                │
│  • puce courte                                                │
│ Pistes pour 2027                                              │
│  • … [Utiliser dans la préparation de 2027]                   │
└───────────────────────────────────────────────────────────────┘
```
Graphiques (ajout, design proposé, à valider), placés dans l'onglet Bilan : le patrimoine sous le bloc « Patrimoine », le calendrier sous « Mois par mois ».
```
Évolution du patrimoine
 47 300 € ┤                                  ●  déc. 47 300 €
          │                      ●───────●
 44 000 € ┤          ●───────●
          │  ●  sept. 44 000 €
          └──┬────────┬────────┬────────┬─────
           sept.     oct.     nov.     déc.
 Départ au 30 sept. : 1er janvier non disponible
 [Tableau équivalent : mois | patrimoine]

Calendrier des dépassements
 janv. févr. mars avr. mai  juin juil. août sept. oct. nov. déc.
  (–)   (–)  (–)  (–)  (–)  (–)  (–)  (–)  (✓)   (!)  (✓)  (!)
                                          ▲    ▼
 (–) sans données   (✓) dans le budget   (!) dépassement
 ▲ meilleur mois   ▼ pire mois
```
États des graphiques : chargé, vide (patrimoine non disponible, aucun mois renseigné), année partielle (mois grisés, point de départ indiqué), un seul point (repère sans ligne), thème clair et sombre.

États de la section Analyse : modèle non configuré (bouton absent, message `VITE_OLLAMA_MODEL`), absente, en cours (bouton désactivé, animation « Génération en cours » avec `role="status"`, statique si mouvement réduit, y compris pendant la nouvelle tentative), présente, obsolète, Ollama injoignable (message : lancer Ollama et régler `OLLAMA_ORIGINS`), modèle absent, réponse non conforme, avertissement d'écriture du cache (analyse affichée).

## Impact technique
- Domaine : fonction pure construisant le bilan annuel agrégé (sur `yearView`, `categoryIndicators`, `dashboard`, `goals`, évolution du patrimoine) ; faits marquants ; empreinte du bilan agrégé ; représentation « sans libellé » pour l'IA.
- Application : sélection d'année du bilan ; phase 2 : port d'analyse (génération, lecture et enregistrement du cache), transmission de la piste à l'écran Objectifs (RG16).
- Infrastructure (phase 2) : client Ollama appelé depuis le navigateur (URL et modèle par variables d'environnement, validation de la réponse) ; migration `yearly_analyses` avec RLS ; lecture et écriture directes du cache par le navigateur. Suppression de l'Edge Function, de `supabase/functions/` et de la migration `analysis_usage` / `consume_generation` (RG18).
- Présentation : onglet « Bilan », écran `Bilan` ; section analyse révisée.
- Schéma Supabase : `yearly_analyses` (user_id, année, texte, pistes JSON, empreinte, date, modèle) ; plus de compteur de générations.
- Configuration : `VITE_OLLAMA_URL` (défaut `http://localhost:11434`), `VITE_OLLAMA_MODEL` (obligatoire pour l'analyse), à documenter dans le README avec les prérequis Ollama.
- Dépendance : aucune nouvelle côté application.
- ADR : [0045](../adr/0045-edge-functions-supabase-pour-les-api-tierces.md) marquée remplacée ; [0046 — IA en local via Ollama](../adr/0046-ia-en-local-via-ollama.md).

## Critères d'acceptation
(T) = test automatisé.

Phase 1
1. (T) Given des données sur 2025 et 2026, Then les années proposées sont celles ayant une écriture ou un budget (RG1).
2. (T) Given un solde de 40 000 € fin déc. N-1 et 45 000 € fin déc. N, Then variation +5 000 € (+12,5 %) (RG3).
3. (T) Given un patrimoine du 1er janvier inconnu, Then la variation vaut « non disponible » et non 0 (RG3).
4. Given l'année en cours, Then le bandeau provisoire s'affiche et « au <date> » remplace « au 31 décembre » (RG2, RG3).
5. (T) Given des virements entre comptes et entrées d'enveloppes, Then ils sont exclus des revenus et dépenses mensuels (RG4).
6. (T) Given des revenus 2 800 € et dépenses 2 450 € en janvier, Then solde +350 € et taux d'épargne 12,5 % (RG4).
7. (T) Given 7 catégories, Then 5 sont affichées triées par dépenses réelles, avec écart annuel = réel − budget cumulés (RG5).
8. (T) Given des enveloppes, Then toutes sont listées, la plus défavorable en premier (RG5).
9. (T) Given un objectif atteint et un non atteint, Then statuts corrects ; aucun objectif, Then état vide (RG6).
10. (T) Given des soldes mensuels, Then meilleur et pire mois corrects (RG7).
11. (T) Given une opération de 1 200 €, Then la plus grosse dépense affiche catégorie et date, sans libellé (RG7).
12. (T) Given une catégorie dépassant son budget 3 mois, Then dérive signalée ; 2 mois, Then non (RG7).
13. (T) Given un mois où dépenses totales > budget total, Then mois de dépassement avec la liste des enveloppes concernées (RG7).
14. Given l'onglet Bilan à 1440 px, Then rien ne déborde, aucune donnée modifiée ; build et tests passent (RG8).

Phase 2
15. (T) Given un bilan, Then la charge envoyée au modèle ne contient ni écriture brute, ni libellé bancaire, ni nom de compte, mais les intitulés de catégories, d'enveloppes et d'objectifs et les montants exacts (RG9).
16. (T) Given une génération, Then la requête vise `VITE_OLLAMA_URL` (défaut `http://localhost:11434`) avec le modèle de `VITE_OLLAMA_MODEL`, une sortie JSON demandée et une taille de contexte explicite ; aucun modèle n'est codé en dur, aucune clé n'existe (RG10, RG11).
17. (T) Given `VITE_OLLAMA_MODEL` absente, Then l'analyse n'est pas proposée et un message l'indique (RG10).
18. Given aucune analyse, When je clique « Générer l'analyse », Then bouton désactivé et animation « Génération en cours », puis les trois rubriques ; le bouton devient « Régénérer » (RG12, RG13, RG21).
18 bis. (T) Given une réponse invalide qui reste invalide après tolérance (JSON illisible, `pistes` ou `constats` absente, 2 pistes, 1 constat, puce vide, puce de plus de 200 caractères), Then non conforme ; Given 3 ou 5 pistes valides, Then acceptée ; Given 7 pistes, Then tronquée aux 5 premières et acceptée ; Given des pistes sous forme d'objets `{ "texte": "…" }`, Then le texte est extrait et acceptée ; Given `attention` absente, Then acceptée et vide (RG21).
18 ter. (T) Given une génération, Then le paramètre `format` de la requête est un objet JSON Schema décrivant `constats`, `attention`, `pistes` (3 à 5 chaînes) et non la chaîne `'json'` (RG10).
18 quater. (T) Given un `fetch` simulé renvoyant une réponse non conforme au 1er appel puis conforme au 2e, Then succès après exactement 2 appels et l'analyse est écrite (RG13).
18 quinquies. (T) Given un `fetch` simulé renvoyant deux réponses non conformes, Then erreur « invalid » après exactement 2 appels, rien n'est écrit dans le cache ni affiché comme analyse, le message nomme la partie manquante et propose de réessayer ou de changer de modèle (RG13, RG17).
18 sexies. (T) Given une erreur « invalid », Then la réponse brute tronquée est écrite dans la console du navigateur et n'apparaît ni dans l'interface ni dans le cache ; Given Ollama injoignable, Then aucune nouvelle tentative (RG13, RG17).
18 septies. (T) Given une génération en cours, y compris pendant la nouvelle tentative, Then le bouton est désactivé et un conteneur `role="status"` `aria-live="polite"` au libellé « Génération en cours » est présent ; Given la fin de la génération (succès ou erreur), Then il disparaît et le bouton est actif (RG12).
18 octies. Given `prefers-reduced-motion: reduce`, Then l'animation est supprimée ou remplacée par un indicateur statique, le libellé « Génération en cours » restant lu ; Given 1440 px et thèmes clair et sombre, Then l'indicateur est visible et lisible, sans nouvelle dépendance (RG12).
18 nonies. (T) Given une charge d'analyse pour 2026 dont seuls les mois de septembre à décembre sont renseignés, Then elle contient la liste des mois, premier mois septembre, dernier mois décembre, nombre de mois 4, « année partielle » vrai, « bilan provisoire » vrai pour l'année en cours et « aucune année précédente disponible » ; et le prompt contient les interdictions de RG20 (comparaison à une année précédente, extrapolation à l'année pleine, chiffre ou pourcentage absent de la charge, évolution annuelle, formule « sur les N mois renseignés ») (RG19, RG20).
18 decies. (T) Given deux bilans qui ne diffèrent que par la couverture, Then leurs empreintes diffèrent (RG19).
18 undecies. (T) Given le schéma de `yearly_analyses` après la migration corrective, Then `sections` (jsonb objet) existe, `text` n'existe plus, `suggestions` est conservée, la migration d'origine est inchangée (RG21).
18 duodecies. Given une analyse affichée, Then trois blocs « Constats », « Points d'attention » (masqué si vide) et « Pistes pour <N+1> » en puces, sans bloc de texte libre, et les pistes ne sont pas répétées dans les autres blocs (RG21).

Graphiques (ajout)
G1. (T) Given un patrimoine connu au 1er janvier et à la dernière date, Then les points du graphique vont du 1er janvier à la dernière date connue avec départ et arrivée étiquetés (RG22).
G2. (T) Given un 1er janvier inconnu, Then le graphique démarre au premier point connu et l'indique ; Given un seul point, Then repère sans ligne ; Given aucun point, Then état vide (RG22).
G3. (T) Given des mois en dépassement, dans le budget et sans données, Then le calendrier compte 12 pastilles dont les états sont corrects, avec meilleur et pire mois repérés, cumulables avec un dépassement (RG23).
G4. (T) Given une année partielle, Then les mois non renseignés sont grisés et jamais en dépassement (RG23).
Mois des dérives (ajout)
M1. Phase 1 (T) Given une catégorie dépassant son budget en octobre (+45 €), novembre (+20 €) et décembre (+12 €), Then le rapport renvoie une dérive avec ces 3 mois et ces 3 écarts, triés par mois, et un nombre de mois égal à 3 (RG25).
M2. Phase 1 (T) Given 2 mois seulement en dépassement, Then pas de dérive ; Given un mois sans budget ou sans données, Then il n'est pas compté ni listé (RG25).
M3. Phase 1 (T) Given une catégorie et une enveloppe nommées « Joint » toutes deux en dérive, Then deux dérives distinctes, de types différents (RG25).
M4. Phase 1 Given les faits marquants, Then chaque dérive s'affiche sur une ligne `Joint (catégorie) : octobre +45 €, novembre +20 €, décembre +12 €` avec le type, tous les mois visibles, retour à la ligne pour 12 mois, sans débordement à 1440 px, sans information portée par la couleur seule (RG25).
M5. Phase 2 (T) Given la même dérive, Then `analysisPayload.drifts` contient type, nom et les 3 `{ month, over }`, sans libellé bancaire ; les `overruns` contiennent leur mois, leur écart et les enveloppes en dépassement (RG26).
M6. Phase 2 (T) Given deux bilans identiques sauf un mois ou un écart de dérive (ou de `overruns`), Then leurs empreintes diffèrent (RG26).
M7. Phase 2 (T) Given le prompt, Then il contient la consigne de citer les mois de la liste, d'écrire « mois non précisé » plutôt que de deviner, l'interdiction d'inventer un mois ou un montant absent de la charge, et le rappel que catégorie et enveloppe de même nom sont distinctes (RG27).

G5. Given les graphiques, Then l'état est lisible sans la couleur (symboles « ! », « ✓ », « – », ▲, ▼), chaque graphique a un texte alternatif et un tableau équivalent, thèmes clair et sombre lisibles, 1440 px sans débordement, aucune dépendance ajoutée (RG24).
19. (T) Given une analyse en cache et des données inchangées, When j'ouvre le bilan, Then elle s'affiche sans appel IA (RG14).
20. (T) Given une donnée modifiée depuis la génération, Then « Analyse obsolète » ; Given inchangée, Then absent (RG15).
21. Given un utilisateur B, Then il ne peut lire ni écrire l'analyse de l'utilisateur A (RLS) (RG14).
22. Given une piste, When je clique « Utiliser dans la préparation de <N+1> », Then l'écran Objectifs s'ouvre sur N+1 avec le bandeau « Note du bilan » (texte de la piste), fermable, sans modification de budget (RG16).
23. (T) Given Ollama injoignable, Then message expliquant de lancer Ollama et de régler `OLLAMA_ORIGINS` ; Given un modèle absent (réponse d'erreur d'Ollama), Then message nommant le modèle ; dans les deux cas, ancienne analyse conservée et bilan Phase 1 utilisable (RG17).
24. (T) Given une génération réussie mais une écriture du cache en échec, Then l'analyse reste affichée avec un avertissement (RG14, RG17).
25. Given le dépôt après la révision, Then il ne contient plus d'Edge Function, de `supabase/functions/`, de migration `analysis_usage` / `consume_generation`, ni de référence à `ANTHROPIC_API_KEY` ; l'ADR 0045 est marquée remplacée et le README documente Ollama et `OLLAMA_ORIGINS` (RG18).

## Questions ouvertes
Aucune.
