# Authored Cinder Relay coverage

With Node 24:

```sh
npm ci --prefix tools/coverage --ignore-scripts --no-audit --no-fund
npm run coverage
```

The report counts lines and branch alternatives in both authored game
modules. The existing three suites import the actual authored engine
through a test-only alias rather than the generated copy in build/.
The new DOM/Canvas/storage-double test drives the real deploy, pause,
production and replay controls. It does not verify browser pixels or audio.
This is a report, not a percentage gate or a substitute for the existing
TypeScript, compiled-test, bundle and audit checks.
