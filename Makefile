.PHONY: up down test eval api web

up:          ## start api + web with docker compose
	docker compose up --build

down:
	docker compose down

test:        ## run the API test suite
	cd api && python -m pytest -q

eval:        ## run the three-mode benchmark
	PYTHONPATH=api python -m eval.run

api:         ## run the API locally without docker
	cd api && python -m uvicorn app.main:app --reload --port 8000

web:         ## run the web UI locally without docker
	cd web && npm run dev
