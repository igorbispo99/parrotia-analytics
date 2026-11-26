# ParrotIA public analytics

[Open the dashboard](https://igorbispo99.github.io/parrotia-analytics/).

The dashboard shows public distribution and automation signals for the [ParrotIA desktop app](https://github.com/igorbispo99/ParrotIA). It measures known PyPI mirror traffic, unattributed package downloads, release asset transfers, repository activity and evidence from automated QA. Public sources cannot count people who actually run the offline app.

GitHub Actions checks the public sources hourly and deploys five static files to Pages. The open page checks for a new snapshot every minute. Each source records its own retrieval date. Failed checks keep the previous dated reading. The collectors make anonymous requests. The scheduled job needs no publisher credentials or manually configured secrets.

To preview locally with Node 24, run `node build.mjs` followed by `python3 -m http.server --directory dist 8000`, then open http://localhost:8000.

Adapted from ParrotIA under AGPL-3.0. See [LICENSE](LICENSE).
