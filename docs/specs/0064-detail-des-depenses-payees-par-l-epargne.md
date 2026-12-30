# 0064 — Détail des « Dépenses payées par l'épargne » dans Opérations

- Statut : implémentée
- Date : 2026-12-30
- Branche prévue : feat/detail_depenses_payees_par_epargne

## Contexte et objectif

Demande du développeur : « Au clic, dans l'onglet Opérations, sur − Dépenses payées par l'épargne, je dois les visualiser pour avoir le détail. »

En haut de l'onglet Opérations, le bandeau affiche le total du mois des dépenses payées par l'épargne (spec 0035), sans dire de quoi il se compose.

## Périmètre

Inclus : consulter, dans une bulle à côté de la case, les dépenses qui composent ce montant, groupées par ligne d'épargne.

Exclus :
- toute action depuis le détail (modifier, supprimer, annoter, ouvrir l'opération) ;
- l'annotation et la catégorie des dépenses ;
- les autres cases du bandeau ;
- les opérations affectées à un compte d'épargne (spec 0028), y compris l'écart qu'elles créent dans le bandeau ;
- tout changement de calcul ou de données ; export.

## Règles de gestion

- RG1. La case « − Dépenses payées par l'épargne » est cliquable quand son montant n'est pas nul. Un clic ouvre le détail du mois affiché.
- RG2. À 0, la case n'est pas cliquable et se présente comme les autres cases.
- RG3. Le détail liste exactement les opérations comptées dans le montant de la case : les dépenses d'épargne du mois de rattachement qui comptent dans le budget. Les opérations affectées à un compte d'épargne n'y figurent pas.
- RG4. Les dépenses sont groupées par ligne d'épargne. Chaque groupe affiche le nom de la ligne, le compte payeur et le sous-total.
- RG5. Chaque dépense affiche sa date (date bancaire), son libellé et son montant.
- RG6. Le total du détail est égal au montant de la case et à la somme des sous-totaux, au centime.
- RG7. Le détail porte sur tout le mois : les filtres et la recherche de la liste ne s'y appliquent pas.
- RG8. Le détail est en lecture seule : un clic sur une dépense ne fait rien. Il reste consultable sur un mois clôturé.
- RG9. Le détail se ferme par sa croix, un clic à l'extérieur ou la touche Échap.

## Parcours utilisateur

Nominal : j'ouvre Opérations, je clique sur la case, je lis les dépenses par ligne d'épargne et le total, je ferme.

Cas limites :
- aucune dépense d'épargne dans le mois : case non cliquable ;
- une seule ligne d'épargne : un groupe, son sous-total et le total ;
- ligne d'épargne absente du mois : le groupe s'intitule « Supprimé », comme dans la liste ;
- longue liste : le détail défile, son titre reste visible ;
- libellé long : le montant reste lisible à droite ;
- changement de mois : le détail se ferme.

## Design

Aucune maquette fournie. Choix retenus par le développeur : bulle à côté de la case, groupée par ligne d'épargne, lecture seule. La disposition ci-dessous est un design proposé, à valider avec la spec. La bulle réutilise `DetailsBubble`.

```
 ... | − Sorties des comptes | − Dépenses payées par l'épargne ⓘ | Épargne réelle
     |   200,00 €            |   110,00 €                      |
                             +------------------------------------+
                             | Dépenses payées par l'épargne    x |
                             |------------------------------------|
                             | Lydia Holidays · Lydia     −95,00 €|
                             |   12/09 Billets avion      −80,00 €|
                             |   03/09 Hôtel              −15,00 €|
                             |------------------------------------|
                             | Vacances Mada · Livret     −15,00 €|
                             |   01/09 Visa               −15,00 €|
                             |------------------------------------|
                             | Total                    −110,00 € |
                             +------------------------------------+
```

Ordre proposé : les groupes suivent l'ordre des lignes d'épargne du Budget (« Supprimé » en dernier) ; dans un groupe, de la dépense la plus récente à la plus ancienne.

États :
- case à montant non nul : repère ⓘ, curseur main, léger fond au survol, atteignable au clavier (Tab puis Entrée) ;
- case à 0 : aucun de ces signes ;
- ouvert : bulle comme ci-dessus ;
- erreur : sans objet (données déjà chargées) ;
- édition : aucune.

## Impact technique

- Domaine, application, infrastructure, schéma Supabase : aucun changement de données.
- Présentation : bandeau de `Expenses.tsx`, styles associés, réutilisation de `DetailsBubble`.
- La sélection des opérations du détail doit être la même que celle du montant de la case (`monthSummary`, `src/domain/budget.ts`).

## Critères d'acceptation

(Auto = test automatisé ; Man = manuel.)

- CA1. Given un mois avec des dépenses d'épargne, When je clique sur la case, Then la bulle s'ouvre et liste chacune avec date, libellé et montant. (Auto)
- CA2. Given des dépenses sur deux lignes d'épargne, Then elles sont réparties en deux groupes, chacun avec nom de la ligne, compte payeur et sous-total, dans l'ordre décrit au Design. (Auto)
- CA3. Given la bulle ouverte, Then son total est égal au montant de la case et à la somme des sous-totaux. (Auto)
- CA4. Given une dépense d'un autre mois, d'un autre type, hors budget, ou une opération affectée à un compte d'épargne, Then elle n'apparaît pas. (Auto)
- CA5. Given un montant à 0, When je clique sur la case, Then rien ne s'ouvre et elle n'est pas atteignable au clavier. (Auto)
- CA6. Given des filtres ou une recherche actifs, Then le détail est identique. (Auto)
- CA7. Given la bulle ouverte, When je clique sur une dépense, Then rien ne se passe ; aucune action n'est proposée. (Auto)
- CA8. Given un mois clôturé, Then la bulle s'ouvre de la même façon. (Auto)
- CA9. Given les autres cases du bandeau, Then aucune n'est cliquable. (Auto)
- CA10. Given la bulle ouverte, When je clique sur la croix, à l'extérieur ou sur Échap, ou que je change de mois, Then elle se ferme. (Man)
- CA11. Given la case à montant non nul, When je la survole ou l'atteins au clavier, Then elle se présente comme cliquable et Entrée ouvre la bulle. (Man)
- CA12. `npm run build` et les tests passent, sans nouvelle dépendance. (Auto)

## Questions ouvertes

Aucune.
