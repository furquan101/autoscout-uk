# AutoScout public API

The AutoScout public API exposes published UK used-car guide data for informational use. It is read-only and does not provide vehicle purchasing, account, or authentication operations.

## Discovery

- [OpenAPI 3.1 description](https://autoscout.fyi/.well-known/openapi.json)
- [RFC 9727 API catalog](https://autoscout.fyi/.well-known/api-catalog)
- [Agent-readable content index](https://autoscout.fyi/llms.txt)

## Base URL

`http://localhost:3001/api`

## Endpoints

- `GET /health` — service availability.
- `GET /top-cars` — current recommended used-car collection.
- `GET /worst-cars` — models and generations to avoid.
- `GET /car-report/{carName}` — a published report for a car model, such as `Ford Fiesta`.

## Use responsibly

Results are informational. Confirm a specific vehicle's history, condition, and current market price before making a purchase decision.
