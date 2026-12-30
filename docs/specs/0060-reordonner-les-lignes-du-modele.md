# 0060 — Réordonner les lignes dans l'écran Modèle de budget

- Statut : implémentée
- Date : 2026-12-30
- Branche prévue : feat/reordonner_lignes_modele

## Contexte et objectif
Demande du développeur : « Au niveau du modèle, permet une réorganisation des lignes ». « Le modèle » désigne l'écran « Modèle de budget ».

La spec 0055 permet de réordonner les lignes dans le Budget d'un mois et dans la Simulation, mais exclut l'écran Modèle. Aujourd'hui, pour changer l'ordre du modèle, il faut passer par le Budget d'un mois ouvert (le déplacement y est reporté dans le modèle), et les lignes du modèle absentes de ce mois ne peuvent pas être déplacées ainsi. L'objectif est d'ordonner le modèle directement.

## Périmètre
Inclus :
- Un mode « Réordonner les lignes » sur l'écran Modèle.
- Déplacement d'une ligne à la souris (glisser-déposer) et au clavier (▲ ▼), comme au Budget.
- L'ordre est enregistré immédiatement dans le modèle.

Exclus :
- Changer une ligne de bloc ou de section.
- Modifier les mois déjà créés.
- Réordonner les enveloppes (leur ordre est commun à toute l'application) et les blocs.
- Tout changement du Budget et de la Simulation.
- Historique annuler / rétablir, nouvelle dépendance.

## Règles de gestion
- RG1. L'écran Modèle a un interrupteur « Réordonner les lignes » (style `switch`). Affichage seul : non enregistré, désactivé quand on quitte l'écran.
- RG2. Interrupteur activé : chaque ligne des 6 blocs affiche la poignée « ⋮⋮ ». L'édition des lignes est suspendue : nom, budget, mode de paiement, menu « Supprimer la ligne », bouton « Ajouter », et montants de la carte Enveloppes. Les actions du bandeau (choix du mois, « Appliquer à ce mois », « Remplacer par … ») restent actives.
- RG3. Une ligne se déplace seulement dans son bloc et dans sa section. Les lignes du groupe « Hors budget » se déplacent seulement entre lignes « Hors budget » du même bloc et de la même section. Cela vaut pour toutes les lignes affichées dans ce groupe, y compris les transferts entre comptes, que l'écran Modèle liste (contrairement au Budget). Un dépôt hors de la zone autorisée est refusé sans effet.
- RG4. Glisser-déposer et clavier : mêmes comportements que la spec 0055 (RG5, RG6) : ligne atténuée, repère d'insertion, Échap annule, ▲ ▼ sur la poignée, focus conservé, annonce « position 2 sur 5 » (position parmi les lignes de la zone).
- RG5. Chaque déplacement est enregistré immédiatement. Seul l'ordre des lignes du modèle change : aucune clé, aucun nom, budget, section, mode de paiement ou montant d'enveloppe.
- RG6. Aucun mois déjà créé n'est modifié. Le bandeau de l'écran l'annonce déjà (« Les modifications ici ne changent pas les mois déjà créés ») : texte conservé.
- RG7. « Appliquer à ce mois » (et « Appliquer le modèle de budget » depuis le Budget) crée les lignes dans l'ordre du modèle. Appliqué à un mois déjà créé, il le remplace comme aujourd'hui, après la confirmation existante. « Dupliquer le mois précédent » garde l'ordre du mois précédent.
- RG8. Comportements existants conservés, qui peuvent ensuite changer l'ordre du modèle : un déplacement fait au Budget est reporté dans le modèle (0055 RG8) ; « Remplacer par <mois> » reprend l'ordre de ce mois.
- RG9. Une zone d'une seule ligne affiche une poignée grisée.
- RG10. Les totaux, le reste à placer et le taux d'épargne du modèle sont inchangés par un déplacement.
- RG11. Le modèle n'a pas de verrouillage : le déplacement reste possible même si des mois ou des années sont clôturés.

## Parcours utilisateur
Nominal :
1. J'ouvre le Modèle depuis le Budget et j'active « Réordonner les lignes » : les poignées apparaissent.
2. Je glisse « Internet » au-dessus de « Loyer » : l'ordre change et est enregistré.
3. J'applique le modèle à un mois à créer : ses lignes suivent cet ordre.

Cas limites :
- Dépôt dans une autre section ou un autre bloc : refusé.
- Groupe « Hors budget » mêlant plusieurs sections : une ligne ne change de rang que par rapport aux lignes de sa section.
- Échap pendant le glissement : rien ne change.
- Modèle vide ou bloc « Aucune ligne » : aucune poignée.
- Je quitte l'écran avec le mode actif : il est désactivé au retour.
- Erreur de sauvegarde : bannière habituelle « Réessayer ».

## Design
Design proposé, validé par le développeur (pas de maquette).

Interrupteur sur la rangée des indicateurs, aligné à droite (1440 px) :
```
[ Bandeau « Modèle de budget » … mois ▾ | Appliquer à ce mois | Remplacer par … ]
[ Reste à placer 0 € ] [ Taux d'épargne 20 % ]          [ ○ Réordonner les lignes ]
```

Bloc en mode déplacement :
```
┌ Dépenses fixes ───────────── 975 € ┐
│ ⋮⋮  Loyer                    900 € │
│ ─────────── repère d'insertion ─── │
│ ⋮⋮  Internet                  30 € │  ← ligne saisie (atténuée)
│ ⋮⋮  Assurance                 45 € │
│ + Ajouter (désactivé)              │
└────────────────────────────────────┘
```
États : normal (identique à aujourd'hui), mode déplacement, glissement, zone refusée (curseur interdit), poignée grisée, poignée focalisée.

Réutilisé : classes `switch` et `switch-track`, poignée, repère et annonce du réordonnancement existant (`useRowReorder`), teintes de bloc. Aucun nouveau composant ni token.

## Impact technique
- Domaine : aucun changement de type ; la fonction de déplacement dans une zone existe déjà (`domain/ordering.ts`).
- Application : nouveau cas d'usage « déplacer une ligne du modèle » (clé, position dans sa zone), qui refuse une ligne inconnue ou une position hors zone.
- Présentation : `screens/Template.tsx` (interrupteur, poignées, suspension de l'édition).
- Infrastructure et Supabase : aucune migration prévue, la position des lignes du modèle est déjà enregistrée. Aucun nouveau port.

## Critères d'acceptation
Tests automatisés (Vitest, domaine et application) marqués « auto » ; le reste est vérifié par le reviewer.
- CA1 (auto). Given un bloc du modèle A, B, C, When on déplace C en première position, Then l'ordre est C, A, B et les autres blocs sont inchangés.
- CA2 (auto). Given un bloc à deux sections, When on vise une position hors de la section de la ligne, Then refus et rien ne change.
- CA3 (auto). Given un groupe « Hors budget » avec des lignes de deux sections, When on déplace une ligne, Then seul l'ordre des lignes « Hors budget » de sa section change.
- CA4 (auto). Given un transfert entre comptes et une autre ligne « Hors budget » de la même section, When on déplace le transfert, Then leur ordre change.
- CA5 (auto). Given un mois déjà créé, When on déplace une ligne du modèle, Then ce mois est inchangé.
- CA6 (auto). Given un modèle réordonné, When on l'applique à un mois, Then les lignes du mois suivent cet ordre.
- CA7 (auto). Given un déplacement, Then clés, noms, budgets, sections, modes de paiement, montants d'enveloppes et totaux sont identiques.
- CA8 (auto). Given une ligne inconnue ou une position hors limites, When on déplace, Then refus sans effet.
- CA9 (auto, contrat repository). Given un modèle réordonné, When on sauvegarde puis recharge, Then l'ordre est restitué.
- CA10. Given l'écran Modèle, When j'active le mode, Then les poignées apparaissent sur les lignes des 6 blocs, l'édition de RG2 est suspendue et les actions du bandeau restent actives ; la carte Enveloppes n'a pas de poignée. When je désactive, Then tout redevient normal.
- CA11. Given le mode actif, When je glisse une ligne dans sa zone et je lâche, Then l'ordre change immédiatement ; Échap pendant le geste ne change rien ; un dépôt hors zone est refusé visuellement.
- CA12. Given une poignée focalisée, When j'appuie sur ▲ ou ▼, Then la ligne bouge d'un rang dans sa zone, le focus reste sur elle, rien ne se passe en bout de zone.
- CA13. Given le mode actif, When je quitte l'écran puis j'y reviens, Then le mode est désactivé.

## Questions ouvertes
Aucune.
