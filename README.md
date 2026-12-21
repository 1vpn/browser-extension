# 1VPN Browser Extension

The 1VPN browser extension changes your IP address by routing your browser's internet traffic through one of our secure servers. 1VPN can be used to bypass internet censorship, access region-restricted content, prevent ISPs and network administrators from knowing which websites you visit, and protect against IP address-based tracking.

## Downloads

**Chrome Web Store:** https://chromewebstore.google.com/detail/akcocjjpkmlniicdeemdceeajlmoabhg

**Edge Add-ons:** https://microsoftedge.microsoft.com/addons/detail/dalhgafbhpdolibignjckpmiejgfddjp

**Firefox Add-ons:** https://addons.mozilla.org/en-US/firefox/addon/1vpn

**Direct Download (Zip):** https://github.com/1vpn/browser-extension/releases/latest

## Manual Installation

### Chromium (Chrome/Edge)

1. Download the zip file for your browser from the [releases page](https://github.com/1vpn/browser-extension/releases).
2. Unzip it.
3. Go to `chrome://extensions` (or `edge://extensions`).
4. Enable **Developer mode** (toggle in the top right).
5. Click **Load unpacked** and select the unzipped folder.

### Firefox

1. Download the Firefox zip from the [releases page](https://github.com/1vpn/browser-extension/releases).
2. Unzip it.
3. Go to `about:debugging#/runtime/this-firefox`.
4. Click **Load Temporary Add-on**.
5. Select any file inside the unzipped folder.

## Local Build

Build extension:

```bash
yarn build-chrome    # Build Chrome extension
yarn build-edge     # Build Edge extension
yarn build-firefox   # Build Firefox extension
```

Start development server:

```bash
yarn start-chrome   # Start Chrome development server
yarn start-edge    # Start Edge development server
yarn start-firefox  # Start Firefox development server
```

Other commands:

```bash
yarn prettier      # Format code with Prettier
yarn test         # Run the tests
```

## Tests

`yarn test` runs three sets of tests with Playwright. None of them needs the internet or touches `build/`:

- `tests/unit`: the code of `src/` in Node, with a stand-in for the browser API. This is also where the Firefox-only code is tested.
- `tests/build`: builds the extension for Chrome, Firefox and Edge and checks what comes out.
- `tests/e2e`: the Chrome build in headless Chromium. The 1VPN site, its API and the VPN servers are played by a server on your machine.

```bash
yarn test --project=unit                  # One set
yarn test tests/e2e/connection.test.js    # One file
yarn test:live                            # The real site and VPN servers
```

`yarn test:live` opens browser windows and uses the real site and VPN servers. Its two login tests need `PREMIUM_USERNAME` and `PREMIUM_PASSWORD` in `.env`.
