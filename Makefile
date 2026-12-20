# Deploy helpers for Tekken Forever (Docker Compose, Bun distroless image).
# On the server only `make deploy` is needed: it pulls the image built by GitHub Actions.
# Settings can also go in a .env file next to docker-compose.yml (HOST_PORT=…, IMAGE=…).

HOST_PORT   ?= 28417
IMAGE       ?= ghcr.io/vjutsy/tekken-forever:latest
LOCAL_IMAGE ?= tekken-forever:local
COMPOSE     ?= docker compose
export HOST_PORT IMAGE

.DEFAULT_GOAL := help
.PHONY: help deploy pull up down restart logs ps health clean-images login dist image local

help: ## Show this list
	@awk 'BEGIN {FS = ":.*## "} /^[a-z-]+:.*## / {printf "  make %-13s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

deploy: pull up clean-images ## Pull the newest prebuilt image and restart (main command on the server)
	@echo "Tekken Forever: http://$$(hostname -I 2>/dev/null | cut -d' ' -f1):$(HOST_PORT)"

pull: ## Download the prebuilt image from GHCR
	$(COMPOSE) pull

up: ## Start (or update) the container in the background
	$(COMPOSE) up -d --remove-orphans

down: ## Stop and remove the container
	$(COMPOSE) down

restart: ## Restart the container
	$(COMPOSE) restart

logs: ## Follow the server logs
	$(COMPOSE) logs -f --tail=100

ps: ## Container status (and health)
	$(COMPOSE) ps

health: ## Ask the running server for /health
	curl -fsS http://127.0.0.1:$(HOST_PORT)/health && echo

clean-images: ## Remove old unused images
	docker image prune -f

login: ## Log in to GHCR (only if the image is private): GHCR_USER=… GHCR_TOKEN=… make login
	@echo "$$GHCR_TOKEN" | docker login ghcr.io -u "$$GHCR_USER" --password-stdin

# --- Building locally (not needed on the server: GitHub Actions does it) ---

dist: ## Build out/ locally: the game (npm) + the server bundle (bun)
	npm ci
	npm run build
	rm -rf out
	mkdir -p out
	bun build server/src/index.ts --target=bun --minify --outfile out/server.js
	cp -r client/dist out/public

image: ## Build the image from out/ (run `make dist` first)
	docker build -t $(LOCAL_IMAGE) .

local: dist image ## Build everything locally and run it instead of the GHCR image
	IMAGE=$(LOCAL_IMAGE) $(COMPOSE) up -d --remove-orphans
