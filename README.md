# Tesla Highway Run

Un mini-jeu arcade en React sur le thème de Tesla, conçu et optimisé pour le navigateur web embarqué des véhicules Tesla (écran tactile paysage) ainsi que pour ordinateur et mobile.

## Fonctionnalités principales

- **Double caméra 3D / 2D en direct** :
  - **Vue 3D (par défaut)** : caméra embarquée en perspective avec horizon étoilé, glissières en béton, lampadaires, trafic en relief, portiques Supercharger et décors en profondeur.
  - **Vue de dessus (2D)** : rendu routier texturé avec halos lumineux, traces de pneus et traînées aérodynamiques.
  - Bascule instantanée à tout moment via le bouton **3D / 2D** ou la touche `V` sans interrompre la partie.
- **Trois véhicules Tesla jouables** :
  - **Model 3 Performance** : direction vive et efficience énergétique optimisée.
  - **Model S Plaid** : vitesse de pointe maximale (322 km/h+ en boost) et accélération instantanée.
  - **Cybertruck Cyberbeast** : exosquelette blindé (+1 bouclier d'intégrité) et large rayon d'attraction des cellules kWh.
- **Moteur sonore réaliste (Web Audio API)** :
  - Son continu du double moteur électrique et bruit de route/vent évolutifs selon la vitesse et le mode Boost Plaid.
  - Carillons Autopilot FSD, avertisseur de proximité, souffle aérodynamique lors des frôlements, impacts physiques et carillon festif *Route Arc-en-ciel*.
- **Mécaniques & clins d'œil Tesla** :
  - Gestion de batterie (`%`), jauge de puissance en temps réel (`+kW` / `Regen`), cellules `kWh`, portiques **Supercharger V4 (+25%)**, bouclier **Autopilot FSD**, **Aimant Regen** et bonus **Fête (Route Arc-en-ciel)**.
  - Éléments animés qui défilent le long de l'autoroute : atterrissage de fusée **Falcon 9**, robot **Optimus**, **Roadster de Starman**, train de satellites **Starlink** et panneaux/portiques humoristiques.
- **Sauvegarde locale** : conservation automatique du meilleur score, de la meilleure distance, du véhicule favori, du mode de vue et des préférences audio dans `localStorage`.

## Contrôles

### Écran tactile (navigateur Tesla / tablette / mobile)
- **Glisser le doigt** horizontalement directement sur la route pour diriger le véhicule.
- **Boutons tactiles** en bas à gauche (Gauche / Droite) et en bas à droite (**Boost Plaid**).

### Clavier
- **Direction** : `←` / `→` ou `Q` / `D` ou `A` / `D`
- **Boost Plaid** : `Espace`, `↑`, `Z` ou `W`
- **Changer de vue (3D / 2D)** : `V`
- **Pause / Reprendre** : `P` ou `Échap`
- **Démarrer / Rejouer** : `Entrée`

## Stack technique

- **React 19** + **TypeScript**
- **Vite** + **Tailwind CSS v4**
- **HTML5 Canvas 2D** (moteur 60 fps avec projection 3D temps réel)
- **Web Audio API** (synthèse sonore procédurale sans fichiers audio externes)
- **Lucide React** (icônes d'interface)

## Installation et lancement en local

```bash
npm install
npm run dev
```

L'application démarre sur `http://localhost:3000`.

Pour générer le build de production :

```bash
npm run build
```
