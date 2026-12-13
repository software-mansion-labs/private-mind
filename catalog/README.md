# Model catalog

Manifests, published by hand to the `gh-pages` branch:

| File                    | Read by                        | Schema |
| ----------------------- | ------------------------------ | ------ |
| `model-catalog.json`    | apps up to 1.3.4               | 1      |
| `model-catalog-v2.json` | apps from 1.3.5                | 2      |
| `model-catalog-v3.json` | apps on RNE 0.11 (1.3.6–1.4.x) | 2      |
| `model-catalog-v4.json` | apps on RNE 1.0                | 2      |

Publishing a manifest rolls its models out to every installed version that
reads it. Apps up to 1.3.4 cannot be told to skip an entry, so
`model-catalog.json` is frozen: add nothing there that those builds cannot
run.

Schema 2 adds an optional `minAppVersion` per entry. An app drops every entry
whose `minAppVersion` is above its own version, so a model that needs a newer
runtime can be listed as soon as the release that carries it is cut, and
older apps never see it. The tests in `__tests__/modelCatalogFile.test.ts`
require every v2-only entry to carry `minAppVersion`.

Test builds read another manifest through `EXPO_PUBLIC_MODEL_CATALOG_URL`,
for example a raw GitHub URL of a branch's `catalog/model-catalog-v2.json`.

Each app reads exactly one manifest and caches it under a key made from
its URL, so an app moving to a new manifest never keeps using the
previous one's cached entries. v4 points every model at the export the RNE 1.0 runner loads (v1.0.0,
except Gemma 4 VL and LFM 3, which RNE 1.0 itself takes from v0.11.1, and
Gemma 4 VL's Vulkan file, which comes from the v1.1.0-dev re-export):
the RNE 1.0 app runs only those, and asks to update any model downloaded
from an older one. Publish it before the RNE 1.0 release reaches users,
or they fall back to the catalog built into the app until it is.
