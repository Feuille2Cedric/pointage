# Pointage

Pointage est une application web de comptage manuel. Crée des compteurs nommés, ajoute ou retire une unité, saisis un mouvement à une date passée et consulte les statistiques du mois ou de l’année. Les archives conservent les mouvements. Les sauvegardes JSON peuvent être exportées et réimportées sans recopier les identifiants déjà présents.

## Démarrer en local

Depuis ce dossier, lance `python -m http.server 8765` puis ouvre `http://localhost:8765/`. La page nécessite un serveur HTTP pour charger les modules JavaScript.

## Publier

GitHub Pages peut publier directement la racine de `main`. Les ressources sont relatives à la page d’entrée. Le projet est un site statique sans étape de compilation.

## Activer la synchronisation

Exécuter [supabase/schema.sql](supabase/schema.sql) dans l’éditeur SQL du projet Supabase partagé. Le schéma crée `pointage_documents` et `pointage_save` avec accès limité au compte authentifié. La synchronisation utilise la révision du document et rejoue les écritures locales si un autre appareil a enregistré entre-temps.

Pointage réutilise le projet et la clé publique des autres apps. Sur `feuille2cedric.github.io`, la session est partagée avec les apps qui utilisent `personal-app-auth`. Sur un nouvel appareil, se connecter avec le même e-mail et le même mot de passe. Les données saisies avant connexion peuvent être ajoutées au compte depuis **Mon compte**.
