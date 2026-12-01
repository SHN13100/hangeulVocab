# Kongbu — Mon carnet d’apprentissage

Application statique multiclasse et multilingue (interface française et anglaise), utilisable hors connexion après installation de la PWA. Aucun framework ni dépendance externe.

## Démarrage local

Depuis la racine du projet : `python3 -m http.server 8000`, puis ouvrir http://localhost:8000/. Ne pas ouvrir directement `index.html` via `file://`.

Administration locale : `python3 admin-local/server.py`, puis http://127.0.0.1:8765/. Voir `admin-local/README.md` et `CLASSES-ADMIN.md`.

## Données

Les fichiers `data/classes.json`, `data/vocabulary.json`, `data/conjugations.json` et `data/revision.json` contiennent les ressources de toutes les classes. Les intitulés L1/L2 sont libres et indépendants de la langue de l'interface. Les mots, temps, catégories et fiches sont liés à leur classe par des identifiants stables ; les conjugaisons référencent les mots et les temps. Utiliser de préférence l'éditeur local plutôt que modifier les JSON à la main. Le booléen `conjugable` contrôle l'utilisation des conjugaisons sans supprimer les données.

## Progression

Le navigateur conserve les statistiques et les sessions par classe sous le préfixe `kongbu-progress:v1:`. Aucun compte ni synchronisation entre appareils. Les exports de progression v3 sont importables pour la classe correspondante. Exporter régulièrement pour se prémunir contre une perte de stockage local.

## Publication

Publier les fichiers du client dans GitHub Pages (branche et dossier configurés pour le dépôt). Ne pas publier l'administration locale ni les sauvegardes. Publier ensemble les ressources liées. Les contenus pédagogiques sont publics sur un site statique public ; ne pas y inclure de données confidentielles.

Incrémenter `APP_VERSION` dans `version.js` pour toute modification du moteur, du CSS ou des traductions. Pas d'incrément nécessaire pour une modification des seuls contenus pédagogiques. Voir `PWA.md` et `BRANDING.md` pour le cache, les mises à jour et l'identité technique.

## Tests

Node.js 22+ et Python 3, depuis la racine :

```sh
for f in test-*.mjs; do node --experimental-default-type=module "$f" || exit 1; done
python3 test-classes-backend.py
```
