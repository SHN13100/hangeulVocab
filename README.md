# Hangeul — carnet de vocabulaire

Application statique sans dépendances, compatible GitHub Pages.

## Déploiement
Copier le contenu de ce dossier à la racine du dépôt (index.html doit être à la racine). Dans Settings → Pages, choisir Deploy from a branch, main, / (root). Le dépôt doit être public avec GitHub Free.

## Test local
Depuis le dossier : `python3 -m http.server 8000`, puis ouvrir http://localhost:8000. Ne pas ouvrir index.html via file:// (fetch et modules nécessitent HTTP).

## Données
Éditer data/vocabulary.json. Chaque entrée a un id entier positif unique et stable, et deux listes de traductions fr et ko non vides. Le premier élément de chaque liste est la forme proposée, les autres sont acceptés comme réponses et recherchables. Les homonymes partageant une forme proposée acceptent toutes les traductions correspondantes. Ne jamais réutiliser les anciens identifiants. Le dictionnaire d'exemple contient 20 entrées, à enrichir. Les accents et la casse en français ne sont pas discriminants, mais les espaces internes (hors espaces multiples), la ponctuation et la conjugaison le sont. Le coréen est normalisé Unicode NFC.

## Entraînement
Un paquet mélangé contient une occurrence de chaque entrée. En mode mixte, les directions sont attribuées aussi équitablement que possible à chaque paquet, puis mélangées. Après trois questions de base, une question supplémentaire est tirée parmi les mots difficiles, avec une probabilité proportionnelle à leur compteur dans le sens autorisé. Le paquet de base reste intact. Le même identifiant est évité consécutivement lorsque possible. Les deux sens sont mémorisés séparément. Après deux bonnes réponses successives pour une même paire identifiant/sens, le compteur baisse d'un point (plancher zéro), et la série repart à zéro. Une erreur augmente le compteur et réinitialise la série. Toute réponse validée est enregistrée immédiatement. Le bouton Suivant est requis après chaque réponse. Chaque mode garde sa file de mots, sa question en cours, la réponse saisie et les compteurs de session. Le rafraîchissement reprend le dernier écran et la question en cours. Mélanger recommence uniquement la file du mode actuel, sans effacer les points d’erreur ni les statistiques de session. Les mots nouvellement ajoutés rejoignent le prochain paquet, ou immédiatement après un mélange manuel.

## Sauvegarde
localStorage, propre au navigateur, à l'appareil et à l'origine. Pas de synchronisation automatique. Export/import JSON depuis Statistiques (l'import remplace la progression et demande confirmation). Le fichier peut être transféré via iCloud Drive ou AirDrop. Safari peut supprimer le stockage local ; exporter régulièrement. L'application n'inclut ni service worker ni mode hors ligne garanti. Ne pas ouvrir simultanément plusieurs sessions de révision dans différents onglets du même site : le dernier enregistrement pourrait écraser le précédent.

## Tests du moteur
Avec Node.js : `node --experimental-default-type=module test-engine.mjs` (Node 22+). Aucun paquet à installer.
