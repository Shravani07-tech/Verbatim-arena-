.PHONY: up down dev test eval typecheck

up:          ## build and start the app with docker compose
	docker compose up --build

down:
	docker compose down

dev:         ## run the app locally without docker (UI + API on http://localhost:3000)
	cd web && npm run dev

test:        ## run the test suite (all external APIs are faked)
	cd web && npm test

typecheck:
	cd web && npm run typecheck

eval:        ## run the three-mode benchmark
	cd web && npm run eval
