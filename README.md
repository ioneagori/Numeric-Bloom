# Numeric Bloom

[Open Numeric Bloom](https://ioneagori.github.io/Numeric-Bloom/)

A free, browser-based tool for turning points into organic 2D and 3D graphics. No account, paid API, subscription or server-side rendering is required.

Place points with your mouse or hand, then select Generate. Points connect in a random order by default, and the completed shape appears in a random 3D material and color. Settings can switch to sequential connections. English is the default; Korean is also available.

- Shape variation previews, adjustable organic contours, 2D zoom and 3D auto rotation.
- Chrome, Clay, Glass, Pearl, Grain and Ink materials.
- PNG, SVG, GLB, editable JSON, rotation video and material PNG ZIP exports.
- Optional local hand tracking with hold-still or pinch input; Camera, Hand only and Both views. The hand-only view uses soft thermal-style glow, not temperature measurement.

Camera access is optional. Camera frames and generated graphics are processed in the browser. Saved shapes stay in the browser's local storage; exported files download to the user's device. Initial hand-model and font loading uses third-party CDNs. GitHub Pages applies its own hosting privacy practices.

## Cost

All tool features are available without payment. This public static site uses GitHub Pages, which is available for public repositories on GitHub Free. There are no paid API credentials or paid backend services. Hosting remains subject to GitHub's terms and usage limits: [Pages availability](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages), [usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

## Development

The repository root contains the published static site. The editable Vite project is in [studio/](studio/README.md). Node.js 20.19+ or 22.12+ is required.

```sh
cd studio
npm ci
npm run dev
```

To test, build and refresh the GitHub Pages files:

```sh
npm test
npm run build
node scripts/publish-pages.mjs
```

Review and commit the generated root files to the existing Pages source branch. Previous hashed assets are retained for browser caches. No custom Actions workflow or paid service is added.

## Validation and notices

36 automated tests and the production build pass. PNG/GLB/ZIP/video exports and synthetic thermal hand rendering were checked locally. Actual camera/gesture accuracy varies by device and has not been physically validated.

See [validation notes](studio/VALIDATION.md), [usage instructions](studio/README.md) and [third-party licenses](THIRD_PARTY_NOTICES.txt).
