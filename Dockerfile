# syntax=docker/dockerfile:1
# Lala PoS frontend: Angular 13 built inside Docker (Node 16) with persistent
# npm + Angular/Webpack BuildKit caches and explicit COPY layers so nginx.conf
# or non-source changes never trigger a full Angular rebuild.

# ─── Build ────────────────────────────────────────────────────────────────────
FROM node:16-alpine AS build
WORKDIR /app

# 1. Install dependencies + pre-compile legacy View Engine libs (ngcc) once
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=lalapos-fe-npm,target=/root/.npm \
    npm ci --no-audit --no-fund --prefer-offline \
    && npx ngcc --properties es2015 browser module main --first-only

# 2. Build configuration (changes rarely; isolated from src/ and nginx.conf)
COPY angular.json tsconfig.json tsconfig.app.json tailwind.config.js .browserslistrc ./

# 3. Application source (changes most often; reuses persistent Angular disk cache)
COPY src ./src
RUN --mount=type=cache,id=lalapos-fe-angular,target=/app/.angular/cache \
    npm run build -- --configuration production

# ─── Runtime ──────────────────────────────────────────────────────────────────
FROM nginxinc/nginx-unprivileged:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/lala-pos/ /usr/share/nginx/html
EXPOSE 4200
