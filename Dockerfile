# Stage 1: Build React frontend
FROM node:24-bookworm-slim AS frontend-build

WORKDIR /app
COPY frontend/package*.json ./frontend/
WORKDIR /app/frontend
RUN npm ci

WORKDIR /app
COPY frontend/ ./frontend/
COPY deploy/ ./deploy/

WORKDIR /app/frontend
RUN npm run build

# Stage 2: PHP + Apache
FROM php:8.3-apache

RUN apt-get update && apt-get install -y \
    libcurl4-openssl-dev \
    libpng-dev \
    libjpeg62-turbo-dev \
    libfreetype6-dev \
    libonig-dev \
    libzip-dev \
    ghostscript \
    unzip \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install pdo_mysql mbstring gd zip \
    && a2enmod rewrite headers \
    && rm -rf /var/lib/apt/lists/*

COPY --from=frontend-build /app/frontend/dist/ /var/www/html/
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer

COPY backend/composer.json backend/composer.lock /opt/fileaholic/backend/

RUN cd /opt/fileaholic/backend \
    && composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader
COPY backend/ /opt/fileaholic/backend/
COPY --from=frontend-build /app/frontend/dist/ /tmp/frontend-dist/

RUN printf '%s\n' \
    'ServerName localhost' \
    'Alias /api/ /opt/fileaholic/backend/api/' \
    '<Directory /opt/fileaholic/backend/api>' \
    '    Options -Indexes -MultiViews' \
    '    AllowOverride None' \
    '    Require all denied' \
    '    <FilesMatch "^[A-Za-z0-9_]+\.php$">' \
    '        Require all granted' \
    '    </FilesMatch>' \
    '</Directory>' \
    '<Directory /var/www/html>' \
    '    Options -Indexes' \
    '    AllowOverride None' \
    '    Require all granted' \
    '    FallbackResource /index.html' \
    '</Directory>' \
    > /etc/apache2/conf-available/fileaholic.conf \
    && a2enconf fileaholic

EXPOSE 80