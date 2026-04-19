# ShortCinemas Architecture and Technical Documentation

## 1. Purpose
ShortCinemas is a Netflix-style video library web application with:
- User registration and login
- JWT-protected movie APIs
- Video upload and playback
- Multi-instance FastAPI deployment behind Nginx
- Sticky session routing for better session consistency
- A monitoring page showing per-instance CPU, memory, and uptime

This document describes the current architecture as implemented in the repository.

## 2. High-Level Architecture
The system is a containerized multi-tier app:

1. Client Layer
- Browser-based UI served by FastAPI static routes
- Pages: landing, login, register, dashboard, monitor

2. Edge/Proxy Layer
- Nginx receives all external HTTP traffic on port 80
- Routes app traffic to one of three FastAPI instances
- Provides sticky load balancing using hash of Authorization header
- Exposes direct per-node metrics proxy paths
- Enforces max upload body size of 2 GB

3. Application Layer
- Three FastAPI instances (app1, app2, app3)
- Shared API routes for auth, movies, health, and metrics
- Shared uploads directory inside each container image path

4. Data Layer
- PostgreSQL 16 single database instance
- Stores users and movie metadata

## 3. Repository Structure
- app/: Backend code and frontend static assets
- nginx/: Nginx reverse proxy configuration
- docker-compose.yml: Multi-container orchestration
- Dockerfile: App image build
- requirements.txt: Python dependencies

## 4. Runtime Components

### 4.1 Docker Services
Defined in docker-compose:
- postgres
  - Image: postgres:16
  - Container: shortcinemas_postgres
  - Database: netflix_db
  - User: netflix_user
  - Password: netflix_pass
  - Persistent volume: postgres_data

- app1, app2, app3
  - Built from project Dockerfile
  - Containers: shortcinemas_app1, shortcinemas_app2, shortcinemas_app3
  - Connect to postgres via DATABASE_URL
  - Run same FastAPI app code

- nginx
  - Image: nginx:1.27-alpine
  - Container: shortcinemas_nginx
  - Binds host port 80 -> container port 80
  - Uses mounted config from nginx/nginx.conf

Network:
- Bridge network named netflix_network

### 4.2 Process Startup Behavior
At FastAPI startup:
1. SQLAlchemy metadata creates tables if missing.
2. Executes lightweight schema patch:
   - ALTER TABLE movies ADD COLUMN IF NOT EXISTS video_filename VARCHAR(300)
3. Ensures default admin user exists.

## 5. Backend Application Architecture

### 5.1 Entry Point
File: app/main.py

Responsibilities:
- FastAPI app creation
- Static and uploads mounting
- Router inclusion
- Startup DB initialization
- Page-serving routes and operational endpoints

Mounted static paths:
- /static -> app/static
- /uploads -> app/uploads

Page routes:
- GET /
- GET /login
- GET /register
- GET /dashboard
- GET /monitor

Operational routes:
- GET /health
  - Returns app health message and serving instance hostname
- GET /metrics/system
  - Returns instance hostname, cpu_percent, memory_percent, uptime_seconds
  - Uses psutil and a startup timestamp

### 5.2 Auth Module
Files:
- app/auth/security.py
- app/routes/auth_routes.py
- app/schemas/auth.py
- app/models/user.py

Core auth behavior:
- Password hashing: passlib bcrypt
- Long password handling:
  - If UTF-8 password >72 bytes, pre-hash with SHA-256 before bcrypt
  - Prevents bcrypt truncation behavior issues
- Login token:
  - JWT (HS256)
  - Subject claim: username
  - Expiration controlled by ACCESS_TOKEN_EXPIRE_MINUTES (default 60)

Auth APIs:
- POST /auth/register
  - Creates new user
  - 409 if username exists

- POST /auth/login
  - Accepts JSON, x-www-form-urlencoded, or multipart form
  - Returns bearer token JSON payload

Default admin bootstrap:
- Uses env vars:
  - DEFAULT_ADMIN_USERNAME (default: admin)
  - DEFAULT_ADMIN_PASSWORD (default: admin123)
- Includes IntegrityError handling to avoid race condition across multiple app instances

### 5.3 Movie Module
Files:
- app/routes/movie_routes.py
- app/schemas/movie.py
- app/models/movie.py

Movie APIs (JWT required):
- POST /movies/
  - Create movie metadata record only

- POST /movies/upload
  - Accepts multipart fields: title, description, genre, video_file (or file)
  - Saves uploaded file to app/uploads with UUID-based filename
  - Stores generated filename in DB

- GET /movies/
  - Returns all movies

- GET /movies/{movie_id}
  - Returns one movie

- DELETE /movies/{movie_id}
  - Deletes movie record

Response includes:
- video_filename
- video_url built as /uploads/{video_filename}

## 6. Data Model

### 6.1 users table
From user model:
- id (PK)
- username (unique)
- password_hash

### 6.2 movies table
From movie model:
- id (PK)
- title (VARCHAR 255)
- description (VARCHAR 2000)
- genre (VARCHAR 100)
- video_filename (VARCHAR 300, nullable)

## 7. Frontend Architecture

### 7.1 Pages
Files in app/static:
- index.html: Marketing/landing page
- login.html: Login form
- register.html: Registration form
- dashboard.html: Video library and upload UI
- monitor.html: Infrastructure monitoring dashboard

### 7.2 JavaScript Modules
- js/login.js
  - Sends login request, stores token in localStorage, redirects

- js/register.js
  - Sends register request and redirects to login

- js/dashboard.js
  - Reads JWT from localStorage
  - Shows active backend instance from /health
  - Lists movies and renders cards
  - Uploads videos to /movies/upload using FormData
  - Handles 413 upload error gracefully
  - Deletes movies
  - Polls server status every 5 seconds
  - Controls floating add button and upload side panel

- js/monitor.js
  - Polls direct Nginx node routes:
    - /_node/app1/metrics/system
    - /_node/app2/metrics/system
    - /_node/app3/metrics/system
  - Builds instance cards and summary metrics
  - Calculates health strength label from CPU and memory
  - Auto-refreshes every 5 seconds

### 7.3 Styling System
File: app/static/styles.css
- Netflix-inspired theme
- Shared styles across all pages
- Dashboard and monitor-specific layout blocks

## 8. Networking and Request Routing

### 8.1 External Entry Point
All traffic enters via Nginx on:
- http://localhost/

### 8.2 App Routing
Nginx location /:
- Proxies to upstream fastapi_upstream

Upstream config:
- app1:8000
- app2:8000
- app3:8000
- hash $http_authorization consistent;

Effect:
- Requests with same Authorization header hash to same backend instance
- Helpful for stable per-user routing behavior in demos/monitoring

### 8.3 Direct Metrics Node Routes
Nginx provides fixed paths for each node:
- /_node/app1/metrics/system -> app1
- /_node/app2/metrics/system -> app2
- /_node/app3/metrics/system -> app3

Used by monitoring UI to observe each backend independently.

## 9. File Upload Architecture

Upload path flow:
1. Browser sends multipart upload to /movies/upload through Nginx.
2. Nginx allows body up to 2G (client_max_body_size 2G).
3. FastAPI receives file and writes to app/uploads.
4. DB stores generated filename.
5. Playback URL exposed as /uploads/<filename>.

## 10. Security Model

### Implemented
- JWT bearer authentication for movie APIs
- Password hashing with bcrypt (+ pre-hash for >72-byte passwords)
- Token verification middleware via dependency injection

### Important Considerations
- SECRET_KEY has insecure default for development and should be set in production.
- Tokens are stored in localStorage in current frontend implementation.
- /health and /metrics/system are publicly reachable through proxy unless restricted by network/policy.

## 11. Monitoring and Observability

Current observability features:
- GET /health returns instance hostname
- GET /metrics/system returns CPU, memory, and uptime
- /monitor page visualizes per-instance health and summary values

Useful operational checks:
- docker compose ps
- docker compose logs app1
- docker compose logs app2
- docker compose logs app3
- curl/Invoke-WebRequest against /_node/appX/metrics/system

## 12. Known Gaps and Risks (Current State)

1. Movie ownership is not user-scoped
- All authenticated users can list and delete all movies.

2. Deleting a movie record does not delete the physical video file
- Can cause orphaned files in uploads directory.

3. Upload validation is minimal
- No strict MIME/type/content scanning.
- No extension allow-list enforcement.

4. Database migrations are manual/lightweight
- Relies on startup CREATE TABLE + ALTER patch, not versioned migrations.

5. Single database instance
- No replication/failover.

6. Network naming and compose version cleanup pending
- network is still named netflix_network
- compose file still includes obsolete version key warning

## 13. Configuration Reference

Environment variables used:
- DATABASE_URL
- SECRET_KEY
- ACCESS_TOKEN_EXPIRE_MINUTES
- DEFAULT_ADMIN_USERNAME
- DEFAULT_ADMIN_PASSWORD

Container-level static settings:
- Nginx upload max: 2G
- JWT algorithm: HS256

## 14. End-to-End Flows

### 14.1 Register and Login
1. User opens /register and creates account.
2. User logs in through /login.
3. Backend returns JWT access_token.
4. Frontend stores token and navigates to /dashboard.

### 14.2 Upload and Playback
1. User opens upload panel in dashboard.
2. User submits title/genre/description/video file.
3. Backend writes file and inserts movie row.
4. Dashboard reloads movies and renders video players with /uploads URL.

### 14.3 Monitoring
1. User opens /monitor.
2. Frontend requests each node-specific metrics endpoint via Nginx.
3. UI renders per-instance stats and aggregate summary.
4. Auto-refresh updates every 5 seconds.

## 15. Suggested Next Improvements

1. Add ownership: user_id on movies and enforce per-user access control.
2. Delete files on movie delete to avoid orphaned storage.
3. Add migrations (Alembic) for schema evolution.
4. Add file validation and optional transcoding pipeline.
5. Protect monitoring and health routes for non-public environments.
6. Rename docker network to shortcinemas_network for consistency.
7. Remove obsolete compose version key to eliminate warnings.

---
This document reflects the repository state and runtime behavior of your current ShortCinemas application.
