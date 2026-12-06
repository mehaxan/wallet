# Changelog

## 1.0.0 (2026-12-06)


### Features

* **api:** ledger, sync, auth, reports, push and backup services with integration tests ([13897df](https://github.com/mehaxan/wallet/commit/13897dfd499db2a0bb0d3c32af1d0760264222ca))
* loans and dues (FR-ACC-5) ([c645be8](https://github.com/mehaxan/wallet/commit/c645be8d9506771215530373781536a07670a20d))
* **web:** design-system port, app shell, offline store with sync and outbox, PWA config ([e0980f3](https://github.com/mehaxan/wallet/commit/e0980f3e9d744fb965e02b33abe5baa4ef751c81))
* **web:** home and reporting screens ([994aabe](https://github.com/mehaxan/wallet/commit/994aabe3e9b726ac333e6ea0e685daff8f790a91))
* **web:** onboarding and settings screens ([675a839](https://github.com/mehaxan/wallet/commit/675a839b30aa76d6cea5ff23125aeeff47765d2d))
* **web:** recording screens ([73ee152](https://github.com/mehaxan/wallet/commit/73ee1525520526ee286beb40cf93d5005cfe6f3c))


### Bug Fixes

* **api:** serve the web app for HEAD requests; test(web): offline store view ([1e27db3](https://github.com/mehaxan/wallet/commit/1e27db355a1ffb01276221de65f26638394ca93a))
* **api:** splitting an entry keeps it as the first part ([fbdbee0](https://github.com/mehaxan/wallet/commit/fbdbee0d1ff2eefc2d3f43c184a935e022d6d425))
* **deploy:** pg_dump 18 client to match Railway Postgres; pass commit SHA on CLI deploys ([ffe6b17](https://github.com/mehaxan/wallet/commit/ffe6b17cb1ad2c7257c475b67f734a2bcbe8d817))
* **web:** back falls back to a sensible screen when opened directly; FAB only on tab roots; single focus ring ([1ed9ccd](https://github.com/mehaxan/wallet/commit/1ed9ccd006fadb191c230f6a07cc38997a5c6483))
* **web:** group budgets compare budgeted parts; bar fills; missing category icons; desktop grid overflow; count labels ([9f60a23](https://github.com/mehaxan/wallet/commit/9f60a23a511a434041ebcbe242797769b41c4e72))
* **web:** guards inject before awaiting; no inline critical-CSS script under the strict CSP ([4cffb9e](https://github.com/mehaxan/wallet/commit/4cffb9e2c0c7c2b8a96b0d4aafb59e50f926978a))
* **web:** split parts keep fields only when they still add up ([a81b6ef](https://github.com/mehaxan/wallet/commit/a81b6ef2c9596762b56d2b63ff36b79df153c1ed))
