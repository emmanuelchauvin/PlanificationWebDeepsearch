import os
from dotenv import load_dotenv, find_dotenv
from google import genai

# 1. Charger les variables d'environnement depuis le fichier .env
load_dotenv(find_dotenv(), override=True)

print("GEMINI_API_KEY =", os.getenv("GEMINI_API_KEY"))

# 2. Initialiser le client
# Le SDK 'google-genai' détecte et utilise automatiquement 
# la variable d'environnement GEMINI_API_KEY
client = genai.Client()

# 3. Effectuer l'appel à l'API (utilisation du modèle léger et rapide)
response = client.models.generate_content(
    model="gemini-2.5-flash",
    contents="Explique-moi brièvement ce qu'est une API."
)

# 4. Afficher la réponse générée
print("\n--- Réponse de Gemini ---")
print(response.text)
