# Projet Hackathon SI

Application de supervision industrielle composée d'une API Node.js, d'une base
MariaDB et d'une petite page web de test.

## Prérequis

- Windows avec Docker Desktop installé et démarré.
- Docker Desktop configuré pour utiliser les conteneurs Linux (backend WSL 2).
- Docker Compose v2 (`docker compose`, avec un espace).

Node.js et npm ne sont pas nécessaires pour le démarrage avec Docker Compose.

## Configuration

À la racine du projet, vérifiez que le fichier `.env` contient ces variables :

```env
PORT=3000
DB_NAME=hackathon_db
DB_USER=hackathon_user
DB_PASSWORD=change-me
MYSQL_ROOT_PASSWORD=change-me-too
# Clé API créée dans Resend
RESEND_API_KEY=re_votre_cle_api
# Expéditeur autorisé dans Resend ; en mode test, utiliser l'adresse fournie par Resend
RESEND_FROM=onboarding@resend.dev
# Optionnel : destinataire de repli pour les anciennes alarmes
ALERT_EMAIL_TO=operateur@example.com
```

Remplacez les valeurs d'exemple par vos paramètres. Conservez
`DB_NAME=hackathon_db` tant que `Backend/database/init.sql` utilise ce nom.
Compose configure automatiquement `DB_HOST=db` pour que le backend trouve le
service MariaDB sur son réseau Docker. Créez un compte Resend, générez une clé
API et renseignez-la dans `RESEND_API_KEY`. L'API est appelée en HTTPS ; aucune
configuration SMTP ni mot de passe de boîte mail n'est nécessaire.
`ALERT_EMAIL_TO` est facultatif et sert de repli pour les anciennes alarmes
sans destinataire.

L'envoi des e-mails nécessite que le conteneur backend ait accès à Internet
pour joindre l'API Resend en HTTPS. Sur un réseau sans Internet, ou qui bloque
cet accès, les alertes sont détectées mais les e-mails ne peuvent pas être
envoyés ; le backend signale l'échec dans ses journaux et réessaie lors des
scrutations suivantes.

En mode test, Resend peut limiter l'envoi à l'adresse e-mail du compte et à son
expéditeur de test. Pour envoyer à d'autres destinataires, vérifiez un domaine
et utilisez une adresse expéditrice autorisée dans Resend. Ne partagez jamais
la clé API et ne la commitez pas dans Git.

## Démarrer l'application

cd "C:\chemin\vers\TP-Déploiement d'un SI"
docker compose up --build

Laissez cette fenêtre ouverte. Compose construit l'image du backend, démarre
MariaDB, attend que la base soit prête, puis lance l'API.

Pour lancer les conteneurs en arrière-plan :

docker compose up --build -d
docker compose logs -f backend

## Vérifier et utiliser

- API : <http://localhost:3000/api/status>
- Page frontend de test : ouvrir `Frontend/Index.html` dans un navigateur.
- MariaDB depuis un outil installé sur Windows : hôte `localhost`, port
  `13306`, base `hackathon_db`; utilisez les identifiants de `.env`.

Routes actuellement disponibles :

- `GET /api/machines`, `POST /api/machines`, `PATCH /api/machines/:id`
- `GET /api/variables`, `POST /api/variables`, `PATCH /api/variables/:id`
- `GET /api/historique`, `POST /api/historique`
- `GET /api/alarm`, `POST /api/alarm`, `PATCH /api/alarm/:id`,
  `DELETE /api/alarm/:id`

Une alarme reçoit une liste `destinataires`, par exemple
`["operateur@example.com", "maintenance@example.com"]`. L'opérateur peut saisir
plusieurs adresses séparées par des virgules dans le formulaire de paramétrage.

Le backend interroge périodiquement les machines configurées en Modbus TCP.
Pour que ces lectures fonctionnent, l'automate doit être joignable depuis le
conteneur backend. Chaque alarme accepte plusieurs adresses e-mail, configurées
par l'opérateur dans le paramétrage. Un e-mail est envoyé à ces destinataires
quand une mesure atteint le seuil haut ou bas. Une alarme déjà active ne renvoie
pas de message à chaque scrutation ; elle peut notifier de nouveau après un
retour dans la plage normale puis un nouveau dépassement.

## Base de données

Au premier démarrage sur un volume vide, MariaDB exécute
`Backend/database/init.sql`, qui crée les tables. Les requêtes de consultation
ne doivent pas être placées dans `Backend/database`, car tous les scripts SQL
qui s'y trouvent sont exécutés pendant l'initialisation.

Au démarrage du backend, les colonnes d'état et de destinataires sont également
ajoutées aux tables d'alarmes existantes si elles manquent. Les anciennes
alarmes sans destinataire sont reprises depuis `ALERT_EMAIL_TO` lorsqu'il est
configuré.

Les données sont ensuite conservées dans le volume Docker `db_data` : un
simple redémarrage ne réexécute pas `init.sql` et ne supprime pas les données.
Si l'initialisation a déjà échoué sur un nouveau poste et qu'aucune donnée
utile n'a encore été enregistrée, le volume incomplet peut être recréé avec
`docker compose down -v`, puis `docker compose up --build`. **Cette commande
supprime les données MariaDB du projet** : ne l'utilisez pas si vous souhaitez
les conserver.

## Arrêter et dépanner

En mode premier plan, arrêtez avec `Ctrl+C`. En mode arrière-plan :

docker compose down

`docker compose down` conserve les données de MariaDB. Si Docker indique qu'il
ne peut pas se connecter à son API, démarrez Docker Desktop et vérifiez avec
`docker info`. Pour consulter les journaux : `docker compose logs -f backend`
ou `docker compose logs -f db`.

## Fonctionnalités frontend à terminer

- Dashboard avec KPI, graphiques et export des données en CSV.
- Navigation entre le dashboard et le paramétrage.
- Pages de paramétrage des automates et des variables.
