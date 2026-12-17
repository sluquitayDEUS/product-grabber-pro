# Technical decisions

- Run frontend unit tests with Vitest and jsdom using `bunx vitest run --maxWorkers=2`; keep gateway calls mocked to avoid real payments in automated unit tests.