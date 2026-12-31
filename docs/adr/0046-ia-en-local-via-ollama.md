# 0046 — IA en local via Ollama, appelé depuis le navigateur

- Statut : obsolète (le bilan annuel a été retiré le 2026-12-30)
- Date : 2026-12-09
- Spec liée : [0058-bilan-annuel](../specs/0058-bilan-annuel.md)
- Remplace : [0045](0045-edge-functions-supabase-pour-les-api-tierces.md)

## Contexte
L'analyse du bilan annuel (spec 0058, phase 2) avait d'abord été conçue avec l'API d'un service d'IA hébergé, appelée par une Edge Function Supabase qui portait la clé et une limite quotidienne (ADR 0045, version commitée sur la branche `feat/bilan_analyse_ia`, jamais déployée). Le développeur préfère que les données financières du bilan ne quittent jamais sa machine, et ne veut ni clé, ni quota, ni infrastructure à déployer. Le bilan agrégé est de quelques milliers de caractères : un modèle local suffit.

## Décision
L'analyse est écrite par un modèle qui tourne en local avec **Ollama**, appelé directement par le navigateur (`POST <VITE_OLLAMA_URL>/api/chat`, `stream: false`, `format: 'json'`).

- **Configuration** : `VITE_OLLAMA_URL` (défaut `http://localhost:11434`) et `VITE_OLLAMA_MODEL`, sans valeur codée en dur. Sans modèle défini, l'analyse n'est pas proposée et un message l'indique. Prérequis (Ollama lancé, modèle téléchargé, `OLLAMA_ORIGINS` autorisant l'origine de l'application) documentés dans le README.
- **Contexte explicite** : la requête fixe `num_ctx` (8 192) et `num_predict` (1 500), car Ollama tronque en silence ce qui dépasse le contexte par défaut du modèle.
- **Deux ports** : `AnalysisGenerator` (implémentation : `infrastructure/ollamaAnalysis.ts`, testable avec un `fetch` simulé) et `AnalysisCache` (implémentation : `infrastructure/supabaseAnalysisCache.ts`). Ils ont des raisons de changer différentes : le modèle d'un côté, le stockage de l'autre.
- **Charge** : `analysisPayload` est inchangé (aucune écriture brute, libellé bancaire ni nom de compte). Elle va du navigateur à Ollama en local.
- **Réponse validée** par le domaine (`parseAnalysisReply` : texte non vide et 3 à 5 pistes, tableau de chaînes) avant tout enregistrement.
- **Cache** : table `yearly_analyses` sous RLS, lue et écrite directement par le navigateur. L'empreinte du bilan détecte une analyse obsolète. Si l'écriture échoue, l'analyse générée reste affichée avec un avertissement.
- **Retiré** : l'Edge Function et `supabase/functions/`, la table `analysis_usage` et la fonction `consume_generation`, la limite quotidienne, la clé d'API et l'appel avec JWT. L'ADR 0045 est remplacée.

## Alternatives écartées
- **Garder l'API hébergée et l'Edge Function** (ADR 0045) : les données quittent la machine, une clé et un quota sont à gérer, la fonction est à déployer.
- **Ollama derrière un proxy ou une fonction** : une couche de plus sans bénéfice, puisque tout est en local.
- **Modèle codé en dur** : le modèle dépend de la machine et change souvent ; c'est une configuration, pas du code.

## Conséquences
- Aucune donnée du bilan ne sort de la machine, aucun secret, aucun déploiement.
- Le développeur doit lancer Ollama, télécharger un modèle et régler `OLLAMA_ORIGINS` ; l'appel depuis le navigateur échoue sinon, et le navigateur ne distingue pas un Ollama éteint d'une origine refusée (un seul message pour les deux).
- La génération peut durer plusieurs minutes selon la machine (indicateur de chargement, pas de délai d'expiration).
- La qualité de l'analyse dépend du modèle choisi ; une réponse non conforme est rejetée sans rien enregistrer.
- L'application n'est utilisable pour l'analyse que sur la machine où tourne Ollama.

## Amendement du 2026-12-09 (correctifs après test manuel, spec 0058 RG19 à RG21)
Précisions qui remplacent ce qui précède sur trois points, sans changer la décision (modèle local appelé par le navigateur) :
- **Format** : le paramètre `format` d'Ollama reçoit un objet JSON Schema (trois rubriques `constats`, `attention`, `pistes`, bornes strictes), et non `'json'` seul, qui ne garantit pas la forme. La réponse est validée par `parseAnalysisReply` (le texte libre et « texte et 3 à 5 pistes » ne sont plus).
- **Nouvelle tentative** : une réponse non conforme déclenche un seul appel supplémentaire ; l'injoignabilité et le modèle absent n'en déclenchent aucun. La réponse brute rejetée va, tronquée, à la console seulement.
- **Couverture** : la charge porte la couverture des données (mois renseignés, année partielle, aucune année précédente), comprise dans l'empreinte, et le prompt interdit comparaison à une année précédente et extrapolation à l'année pleine.
- **Stockage** : `yearly_analyses.sections` (jsonb) remplace `text`, par la migration corrective `20261209130000_yearly_analyses_sections.sql`.
