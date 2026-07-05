# Web Deepsearch Scheduler

Application fullstack moderne et asynchrone pour la recherche web profonde automatisée et planifiée, développée avec **FastAPI (Python 3.14)** et **React (Vite, TS, Tailwind CSS v4)**.

L'application permet à un utilisateur de soumettre une requête de recherche web. Celle-ci peut être exécutée immédiatement ou planifiée via un scheduler persistant pour s'exécuter périodiquement, les rapports synthétisés étant envoyés par email.

---

## 🌟 Fonctionnalités

1. **Recherche Web Profonde Itérative** :
   - Requête asynchrone sur DuckDuckGo (sans clé d'API requise).
   - Extraction parallèle du contenu texte des 5 meilleures pages correspondantes.
   - Synthèse structurée en Markdown via **Gemini 2.5 Flash** (Google GenAI) ou **MiniMax-M2.7 / M3**.
2. **Planification (Scheduler)** :
   - Planification robuste grâce à **APScheduler** (AsyncIOScheduler) persistée dans **SQLite**.
   - Prise en charge des intervalles personnalisables (minutes au choix, heures, semaines) ou expressions Cron standards (ex: `0 9 * * *`).
   - Rechargement automatique des tâches planifiées au redémarrage du serveur.
3. **Alertes par Email** :
   - Envoi de rapports formatés en HTML (avec conversion Markdown vers HTML) via SMTP.
   - Traitement asynchrone (Threadpool) pour ne pas bloquer la boucle d'événements principale.
4. **Dashboard Premium (SPA React)** :
   - Lancement de recherches immédiates ou configuration de tâches planifiées.
   - Gestion des tâches : activation/suspension, exécution forcée instantanée, suppression.
   - Historique complet des rapports avec un visualiseur Markdown intégré et sources indexées.
   - Design moderne "Dark Mode" premium avec glassmorphisme et animations fluides.

---

## 📋 Prérequis

- **Python 3.14+**
- **Node.js 18+** (avec `npm` ou `yarn`)

---

## ⚙️ Configuration (.env)

Créez ou modifiez le fichier `.env` à la racine du projet avec les variables suivantes :

```env
# Clés d'API LLM
GEMINI_API_KEY="votre_cle_gemini"
MINIMAX_API_KEY="votre_cle_minimax"

# Optionnels pour l'OpenAI compatibility layer de MiniMax
OPENAI_API_KEY="${MINIMAX_API_KEY}"
OPENAI_BASE_URL="https://api.minimax.io/v1"

# Configuration SMTP (Pour l'envoi d'emails)
# Si ces variables ne sont pas définies, l'envoi d'email sera ignoré sans bloquer l'application.
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="587"
SMTP_USERNAME="votre.email@gmail.com"
SMTP_PASSWORD="votre_mot_de_passe_d_application"
SMTP_FROM_EMAIL="noreply@deepsearch-scheduler.com"
```

### 📧 Configuration SMTP Gmail (Comment obtenir un mot de passe d'application ?)

Si vous souhaitez utiliser Gmail pour l'envoi des rapports, vous ne pouvez pas utiliser votre mot de passe Gmail habituel. Vous devez générer un **Mot de passe d'application** :

1. Accédez à la gestion de votre **Compte Google** : [https://myaccount.google.com/](https://myaccount.google.com/)
2. Allez dans l'onglet **Sécurité** dans le menu de gauche.
3. Assurez-vous que la **Validation en deux étapes** est bien **activée** pour votre compte (obligatoire).
4. Cliquez sur **Validation en deux étapes** (puis faites défiler tout en bas de la page).
5. Cliquez sur **Mots de passe d'application** (tout en bas).
6. Saisissez un nom pour l'application (ex: `Deepsearch Scheduler`) puis cliquez sur **Créer**.
7. Google génère un mot de passe de **16 caractères** (ex: `xxxx xxxx xxxx xxxx`).
8. Copiez ce mot de passe de 16 caractères (sans les espaces) et collez-le dans votre fichier `.env` comme valeur pour `SMTP_PASSWORD` :
   `SMTP_PASSWORD="xxxxxxxxxxxxxxxx"`

---

## 🚀 Lancement du Projet

Le projet est divisé en deux parties : le backend (FastAPI) et le frontend (React).

### 1. Lancement du Backend (FastAPI - `/api`)

1. Allez à la racine du projet.
2. Créez un environnement virtuel et installez les dépendances :
   ```bash
   python -m venv .venv
   .venv\Scripts\activate   # Sur Windows
   # source .venv/bin/activate # Sur macOS/Linux
   pip install fastapi uvicorn sqlmodel aiosqlite apscheduler beautifulsoup4 jinja2 markdown httpx google-genai openai python-dotenv email-validator
   ```
3. Lancez le serveur de développement :
   ```bash
   uvicorn src.main:app --reload --port 8000
   ```
4. La documentation interactive sera accessible sur :
   - Swagger UI : [http://localhost:8000/docs](http://localhost:8000/docs)
   - Redoc : [http://localhost:8000/redoc](http://localhost:8000/redoc)

### 2. Lancement du Frontend (React - `/web`)

#### En mode développement :
1. Naviguez dans le dossier `web` :
   ```bash
   cd web
   ```
2. Installez les dépendances npm :
   ```bash
   npm install
   ```
3. Lancez le serveur de développement Vite :
   ```bash
   npm run dev
   ```
4. Ouvrez votre navigateur sur : [http://localhost:5173](http://localhost:5173)

*Note : Toutes les requêtes `/api/...` effectuées par le frontend sont automatiquement redirigées vers le serveur FastAPI (`http://localhost:8000`) via le proxy configuré dans `vite.config.ts`.*

#### En mode production (après build) :
1. Compilez le frontend React :
   ```bash
   cd web
   npm run build
   ```
   Cela génère les fichiers statiques de production dans `web/dist`.
2. Lancez le frontend :
   - **Option A (Recommandé - Via le serveur Backend FastAPI)** : Lancez ou relancez le serveur FastAPI (`uvicorn src.main:app --reload --port 8000`). Au démarrage, FastAPI détecte le dossier `web/dist` et sert directement la SPA sur **[http://localhost:8000](http://localhost:8000)**.
   - **Option B (Vite preview)** : Dans le dossier `web`, lancez `npm run preview` pour démarrer un serveur local servant le build sur **[http://localhost:4173](http://localhost:4173)**.

---

## 🛠️ Architecture du Code

```
├── src/
│   ├── llm/
│   │   ├── gemini.py         # Client Google GenAI (Gemini)
│   │   └── minimax.py        # Client MiniMax (Compatible OpenAI)
│   ├── models.py             # Schémas SQLModel (SearchTask, SearchReport)
│   ├── deepsearch.py         # Moteur de crawling, scraping et synthèse LLM
│   ├── mailer.py             # Service de conversion Markdown et envoi SMTP
│   ├── scheduler.py          # Manager APScheduler (AsyncIOScheduler)
│   └── main.py               # Endpoints FastAPI et lifespan
├── web/
│   ├── src/
│   │   ├── main.tsx          # Point d'entrée React
│   │   ├── App.tsx           # Dashboard SPA avec Visualiseur Markdown
│   │   └── index.css         # Styles de base et imports Tailwind CSS v4
│   ├── index.html            # Structure HTML de la SPA
│   └── vite.config.ts        # Configuration du bundler Vite et proxy API
└── README.md                 # Guide d'utilisation
```

---

## 💡 Notes de Production et Publication Git

### Intégration Production Frontend
Pour compiler le frontend et le lancer en production, deux approches sont possibles :

1. **Via FastAPI (Recommandé)** :
   - Compilez le frontend React :
     ```bash
     cd web
     npm run build
     ```
   - Démarrez FastAPI. Au lancement, FastAPI détecte le dossier `web/dist` et sert la SPA directement sur la racine : `http://localhost:8000/`.

2. **Via le mode Preview de Vite** :
   - Lancez la prévisualisation après le build :
     ```bash
     cd web
     npm run build
     npm run preview
     ```
     La SPA sera alors disponible séparément sur **[http://localhost:4173](http://localhost:4173)**.

### Configuration Dépôt GitHub
Le projet est initialisé et relié au dépôt suivant :
- **URL du Dépôt** : `https://github.com/emmanuelchauvin/PlanificationWebDeepsearch.git`
- **Branche principale** : `main`

Pour pousser vos modifications locales vers ce dépôt, utilisez la commande suivante dans votre terminal :
```bash
git push -u origin main
```
