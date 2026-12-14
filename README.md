# vghociot.github.io

Portfolio site. Plain HTML and CSS plus a three.js background scene, served by GitHub Pages from the root of `main`.

- `index.html`, `projects/` : pages
- `assets/style.css`, `assets/ui.js` : theme and small interactions
- `src/scene.js` : source of the background scene; `assets/scene.js` is its bundled output

Rebuild the scene after editing `src/scene.js`:

```
npm i three esbuild
npx esbuild src/scene.js --bundle --minify --format=esm --target=es2020 --outfile=assets/scene.js
```
