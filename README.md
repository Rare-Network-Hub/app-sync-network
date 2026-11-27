# app-sync

Simple health checker for self-hosted services.

> Part of the [Altrix](https://github.com/RareEvo-Network-MVP/Altrix) platform
> family — it watches the endpoints used by Altrix-compatible deployments, so
> availability problems show up in the logs before they show up in support
> tickets.

Free-tier schedulers (GitHub Actions, cron runners) hand you a few minutes of
compute per day. `app-sync` spends that time doing periodic HTTP health checks
against the services you run, so you notice outages yourself first.

## Tech stack

| Component   | Choice                          |
|-------------|---------------------------------|
| Runtime     | Node.js >= 18 (plain fetch, zero dependencies) |
| Scheduling  | GitHub Actions (chained runs)   |
| Storage     | none — stateless by design      |

## Quick start

```bash
git clone https://github.com/Rare-Network-Hub/app-sync-network.git
cd app-sync-network
node app-sync.js
```

## Configuration

Everything is an environment variable with a sane default:

| Variable      | Default | Description                       |
|---------------|---------|-----------------------------------|
| `RUN_SECONDS` | `20400` | duration of a single pass         |
| `BEACON_MS`   | `5000`  | check interval per worker         |
| `AGENTS`      | `25`    | parallel check workers            |
| `ROTATE_S`    | `240`   | metadata refresh interval         |
| `TARGETS`     | built-in service list | comma-separated endpoint base URLs |

## Notes

- Stateless: restart any time, nothing to migrate
- One log line per event; pipe it wherever you like
- Part of the Altrix ecosystem tooling family — see the
  [platform repository](https://github.com/RareEvo-Network-MVP/Altrix)
- Issues and PRs welcome
