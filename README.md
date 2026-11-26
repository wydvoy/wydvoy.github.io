# wydvoy.github.io

My personal site, live at [wydvoy.github.io](https://wydvoy.github.io).

An ASCII sunset sky, a dark mode where night falls over the page, a timeline of how I got into coding, and a few things hidden in it. Vite and plain TypeScript, no framework.

## Running it

```sh
npm install
npm run dev
```

`npm run check` type-checks, `npm test` runs the tests and `npm run build` writes the site to `dist/`. Every push to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Layout

- `src/page/` theme switch, profile details, GitHub contributions, timeline and the intro
- `src/planet/` the dithered planet avatar and tonight's moon phase
- `src/jelly/` the moon jelly: body, water, colours and its trips through the sky
- `src/anomaly/` the full-screen mode it lives in
- `src/sky/` the sky itself, vendored from [unvalley/ascii-sky](https://github.com/unvalley/ascii-sky)
- `public/kamera/` an older camera page, still served at `/kamera/`

## Credits

The sky is [ascii-sky](https://github.com/unvalley/ascii-sky) by unvalley, MIT licensed (see `src/sky/LICENSE`).
