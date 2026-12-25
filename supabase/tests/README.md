# Vérifier la reconstruction sur une base vide

Depuis la racine de LegacyChain, avec Node et npm, installer les dépendances isolées de ce test puis lancer la vérification.

```sh
npm ci --prefix supabase/tests --ignore-scripts
npm run test:schema
```

Le script crée une base PostgreSQL en mémoire avec PGlite, des rôles de test et des substituts minimaux pour Auth et Storage. Il ne lit aucune variable de connexion et ne contacte aucun projet hébergé. La fermeture du processus supprime la base.

Les migrations historiques du 20 juin, du 21 juin et du 27 juin 2026 partagent des numéros de version. Dans une base vide, créer les espaces familiaux avec `20260621_family_spaces.sql` avant `20260621_family_messages_storage.sql`, qui utilise déjà la table des familles. Le test tient compte de cette dépendance et affiche l’ordre utilisé.

Le test vérifie le chargement du schéma, les 15 tables publiques protégées par RLS, la publication Realtime des droits Premium, la lecture des capsules et des médias ainsi que les règles d’invitation. Il ne valide ni le suivi des versions par la CLI Supabase ni la restauration des fichiers d’une famille réelle.

Ne pas rejouer ces fichiers sur la base hébergée. Une reconstruction hébergée nécessitera un rapprochement des versions historiques avec le registre des migrations du projet, puis un essai sur une base isolée.
