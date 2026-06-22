# Project Rook — local development commands.
# One phase at a time. See PRD.md and PLAN.md before changing anything.

# --- Client (Phaser + TypeScript + Vite) ---
client-install:
	cd client && npm install

client-dev:
	cd client && npm run dev

client-test:
	cd client && npm run test

client-lint:
	cd client && npm run lint

client-build:
	cd client && npm run build

# --- Server (.NET 10 + ASP.NET Core + SignalR) ---
server-restore:
	dotnet restore server/ProjectRook.slnx

server-build:
	dotnet build server/ProjectRook.slnx

server-test:
	dotnet test server/ProjectRook.slnx

server-integration-test:
	dotnet test server/tests/ProjectRook.IntegrationTests/ProjectRook.IntegrationTests.csproj

server-run:
	ASPNETCORE_ENVIRONMENT=Development dotnet run --project server/src/ProjectRook.Api

# --- Docker (PostgreSQL dependency) ---
docker-up:
	docker compose up -d postgres

docker-down:
	docker compose down

docker-logs:
	docker compose logs -f postgres

# --- Database migrations ---
db-migrate:
	dotnet ef database update --project server/src/ProjectRook.Infrastructure --startup-project server/src/ProjectRook.Api

db-migration-add:
	dotnet ef migrations add $(name) --project server/src/ProjectRook.Infrastructure --startup-project server/src/ProjectRook.Api

# --- Full verification ---
verify: client-install client-lint client-test client-build server-build server-test
	@echo "All checks passed."
