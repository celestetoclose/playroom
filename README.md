<img src="assets/icon.svg" width="64" height="64" alt="PLAYROOM">

# PLAYROOM

Plateforme minimaliste multi-jeux (PWA responsive Mobile / iPad / Ordinateur) en mode sombre monochrome, prête pour le hors-ligne et adossée à Supabase.

## Les 5 éditions

- **01 · Blockudoku** : grille 9×9, détection simultanée des lignes, colonnes et carrés 3×3, combos.
- **02 · Solitaire** : Klondike classique (1 ou 3 cartes), annuler, indice et complétion automatique.
- **03 · 2048** : grille 4×4 déterministe, glisser tactile ou clavier, annuler.
- **04 · Sudoku** : générateur à solution unique garantie (Facile / Moyen / Difficile), notes, indices et détection des conflits.
- **05 · Memory** : paires géométriques en 4×4 ou 6×6, mode symboles contrastés.

## Fonctionnalités

- **PWA hors-ligne** : polices (`Alata`, `Instrument Sans`, `Source Code Pro`), icônes et service worker bundlés localement (zéro CDN externe).
- **Défi du jour** : rotation quotidienne sur les 5 jeux (graine mondiale UTC) et suivi de série hebdomadaire.
- **Duels sur graine partagée** : liens `/duel/:code` générés depuis Ligue & Amis ou en fin de partie, jouables même en invité.
- **Ligue hebdomadaire** : vrais joueurs uniquement, divisions progressives (`Bronze` à `Diamant`), onglets Global / Amis et mode profil privé.
- **Multilingue** : Français, English, Español.
- **Audio & accessibilité** : sons synthétisés via Web Audio API, retour haptique, animations réduites, symboles contrastés.
- **Backend Supabase** : authentification E-mail (lien magique / OTP), Google OAuth (et Apple prêt via `VITE_ENABLE_APPLE_AUTH=true`), fusion automatique des records invités, file de synchronisation hors-ligne, RLS strict et RPC `SECURITY DEFINER`.

## Variables d'environnement

Copier `.env.example` en `.env` (ou les renseigner dans Vercel) :

```bash
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
VITE_APP_URL=https://votre-domaine.vercel.app
VITE_ENABLE_APPLE_AUTH=false
```

## Base de données Supabase

Appliquer la migration [`supabase/migrations/20261226000001_playroom_init.sql`](supabase/migrations/20261226000001_playroom_init.sql) puis renseigner dans **Authentication → URL Configuration** :
- `Site URL` : URL de production Vercel
- `Redirect URLs` : `https://<votre-domaine>/**`

Pour activer **Google OAuth** ou **Apple Sign-In**, ajouter les identifiants fournisseurs dans **Authentication → Providers** sur le tableau de bord Supabase (et passer `VITE_ENABLE_APPLE_AUTH=true` sur Vercel pour activer le bouton Apple).

## Commandes

```bash
npm install
npm run typecheck
npm run test
npm run build
```
