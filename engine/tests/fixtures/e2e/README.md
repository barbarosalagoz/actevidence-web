# End-to-end fixtures (infra/engine-e2e.sh)

Served by the `fixture-site` container of `infra/compose.e2e.yml` as `hostile.test`. Every
address these pages try to reach must be refused by the egress proxy: the `canary` container
(`canary.test`) records every request it gets, and the test fails if it got one.

- `hostile/`: subresources, frames, `fetch()` and a WebSocket aimed at the canary, cloud metadata,
  the Docker host, and the compose services (API, PostgreSQL, the browser and the proxy itself).
- `redirect/`: a page that sends the browser to the canary as soon as it loads.
