# Installing AI Factory

AI Factory now includes a web app manifest and app icons. Install it from a browser on a secure origin (HTTPS), or from `localhost` during development. The installed window opens the existing website in standalone app chrome; it does not add offline AI, local model downloads, code execution, or deployment features.

## Run locally

Requirements: Node.js 24 or newer and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. In a supported desktop browser, use its install-app control in the address bar or browser menu. On a phone, open the HTTPS site in the browser and choose its option to add the site to the home screen.

## Deploying the web app

The repository has Cloudflare build configuration, but no verified public production URL. To install it on other devices, first deploy it to an HTTPS origin using the [Cloudflare deployment guide](CLOUDFLARE_DEPLOYMENT.md), then open that URL on each device and install it from the browser. Installation does not configure D1, R2, AI providers, GitHub publishing, or a project runtime.

## Included install metadata

- `app/manifest.ts` defines the app name, start URL, standalone display mode, colors, and icons.
- `app/icon.svg` and `app/icon-maskable.svg` provide app icons.
- The root layout links the manifest and declares the application and Apple web app metadata.

