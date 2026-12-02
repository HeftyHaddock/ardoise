# Ardoise v2

Tableau blanc autonome, simple et épuré, conçu pour le cours de mathématiques au collège (6e–3e).

## Lancer en local

```bash
npm install
npm run dev
```

Tests unitaires (parseur d’expressions, gomme sur segments, ancrage, géométrie) :

```bash
npm test
```

## Nouveautés principales (v2)

- **Interface allégée** : rail gauche compact sans défilement, formes regroupées, réglages indépendants stylo/surligneur (+ craie blanche auto sur ardoise sombre et jaune fluo), mode plein écran (`F`), raccourcis compatibles AZERTY (`1–8`, `0`, `Ctrl+V` capture).
- **Instruments manipulables directement (même en mode Stylo)** :
  - **Règle** graduée en vrais cm/mm sur A4 + curseur rouge de mesure au mm + tracé jusqu’au curseur + double-clic pour retourner.
  - **Équerre** transparente ajourée + tracé Base / Côté / Angle droit codé.
  - **Rapporteur** corrigé à double graduation (`0°→180°` / `180°→0°`), bras mesureur rouge, tracé de l’angle avec arc et mesure.
  - **Compas** avec tracé d’**arc de construction** à la volée (glisser la pointe rouge) et cercle entier.
- **Objets maths vectoriels modifiables (`⚙`)** : droite graduée (partage de l’unité, fractions empilées, masquage/révélation), repère & fonctions (`-x²`, `√x`, `π`, orthonormé, points entiers, valeurs rapides), fractions visuelles interactives (cliquer pour colorier), tableaux prêts à écrire (proportionnalité, conversions longueurs/aires/volumes/masses, numération, table de Pythagore), cache/rideau de correction.
- **Formes géométriques codées** : triangles, quadrilatères et cercles avec sommets renommables (toujours droits), codages automatiques, diagonales et droites remarquables (hauteurs, médianes, médiatrices, bissectrices).
- **Pratique en classe** : A4 portrait / paysage par feuille, verrouillage auto des PDF importés, effacer l’encre seule, export PDF Pronote et sauvegarde/chargement de séance `.ardoise.json`.
