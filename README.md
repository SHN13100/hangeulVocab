# Kongbu — Mon carnet d’apprentissage

Application statique multiclasse et multilingue (interface française et anglaise), utilisable hors connexion après installation de la PWA. Aucun framework ni dépendance externe.

## Démarrage local

Depuis la racine du projet : `python3 dev-server.py`, puis ouvrir http://localhost:8000/. Ne pas ouvrir directement `index.html` via `file://`.

Le serveur de développement écoute uniquement sur la boucle locale (127.0.0.1, port 8000). Il envoie `Cache-Control: no-store` et ignore les en-têtes HTTP de validation du cache : un fichier existant est renvoyé en entier, même si sa date de modification n'a pas changé après extraction d'une archive ZIP. Le Service Worker et Cache Storage restent actifs. Incrémenter toujours `APP_VERSION` pour tester une nouvelle version du moteur. Arrêter l'ancien serveur HTTP avec Ctrl+C avant de lancer celui-ci.

Administration locale : `python3 admin-local/server.py`, puis http://127.0.0.1:8765/. Voir `admin-local/README.md` et `CLASSES-ADMIN.md`.

## Données

Les fichiers `data/classes.json`, `data/vocabulary.json`, `data/conjugations.json` et `data/revision.json` contiennent les ressources de toutes les classes. Les intitulés L1/L2 sont libres et indépendants de la langue de l'interface. Les mots, temps, catégories et fiches sont liés à leur classe par des identifiants stables ; les conjugaisons référencent les mots et les temps. Utiliser de préférence l'éditeur local plutôt que modifier les JSON à la main. Le booléen `conjugable` contrôle l'utilisation des conjugaisons sans supprimer les données.

## Progression

Le navigateur conserve les statistiques et les sessions par classe sous le préfixe `kongbu-progress:v1:`. Aucun compte ni synchronisation entre appareils. Les exports de progression v3 sont importables pour la classe correspondante. Exporter régulièrement pour se prémunir contre une perte de stockage local.

## Publication

Publier les fichiers du client dans GitHub Pages (branche et dossier configurés pour le dépôt). Ne pas publier l'administration locale ni les sauvegardes. `dev-server.py` et les scripts de test sont des outils de développement, inutiles en production. Publier ensemble les ressources liées. Les contenus pédagogiques sont publics sur un site statique public ; ne pas y inclure de données confidentielles.

Incrémenter `APP_VERSION` dans `version.js` pour toute modification du moteur, du CSS ou des traductions. Pas d'incrément nécessaire pour une modification des seuls contenus pédagogiques. Voir `PWA.md` et `BRANDING.md` pour le cache, les mises à jour et l'identité technique.

## Tests

Node.js 22+ et Python 3, depuis la racine :

```sh
for f in test-*.mjs; do node --experimental-default-type=module "$f" || exit 1; done
python3 test-classes-backend.py
python3 test-dev-server.py
```

### Exclusions de l’entraînement

Ajouter et publier `data/exclusions.json` (initialement `[]`). L’administration gère ce fichier séparément des ressources pédagogiques. Les exclusions s’appliquent aux deux sens et aux conjugaisons, y compris les modes de révision des erreurs. Les statistiques des mots exclus sont masquées des listes à retravailler, mais conservées. Le bouton client est informatif pendant la bêta ; la future API assurera la persistance par utilisateur.

Les temps de conjugaison peuvent également être exclus indépendamment des mots, via « Gérer les temps » depuis l’administration des classes ou du vocabulaire. Le réglage `trainingExcluded` (booléen facultatif, défaut `false`) est enregistré dans `data/conjugations.json`. Les ressources et compteurs historiques restent intacts.

Les groupes de temps facultatifs sont gérés depuis la modale de conjugaison et conservés dans `data/conjugations.json`. Les identifiants des temps et la progression ne changent pas. Voir `CLASSES-ADMIN.md`.

### Conjugaison par pronom

Depuis « Gérer les temps », la case facultative active les associations ligne par ligne pour toute la classe. Les deux tableaux de formes sont conservés ; les chaînes vides gardent leur position. Les questions et les réponses utilisent exclusivement les lignes complètes, avec les réponses ambiguës valides acceptées. L'identité des statistiques ne change pas. Voir `CLASSES-ADMIN.md` pour les précautions lors d'un changement de mode sur des conjugaisons existantes.

Avec les pronoms activés, chaque formulation conjuguée distincte est une question à part entière. La rotation parcourt ces questions sans attendre six questions entre les personnes ; la révision pondérée reste disponible tous les six passages ordinaires. Les sessions v42 sont reprises avec une nouvelle file de rotation, sans effacer les compteurs. Le vocabulaire et les conjugaisons sans pronoms conservent leur planificateur habituel.
