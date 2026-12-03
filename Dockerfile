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

# Private storage (backend/lib/storage.php). .dockerignore keeps backend/storage
# out of the image, so create the default tree (STORAGE_PATH unset) here, owned
# by the Apache/PHP user. 0770: owner and group only, never world-writable.
RUN install -d -o www-data -g www-data -m 0770 \
        /opt/fileaholic/backend/storage \
        /opt/fileaholic/backend/storage/files \
        /opt/fileaholic/backend/storage/tmp \
        /opt/fileaholic/backend/storage/logs \
        /opt/fileaholic/backend/storage/cache \
        /opt/fileaholic/backend/storage/locks

# At start-up, also prepare a STORAGE_PATH set at run time (hosting dashboard or
# a mounted disk), then run the PHP image's normal entrypoint. sed strips CRLF
# in case the script was checked out with Windows line endings.
COPY docker/storage-entrypoint.sh /usr/local/bin/fileaholic-storage-entrypoint
RUN sed -i 's/\r$//' /usr/local/bin/fileaholic-storage-entrypoint \
    && chmod 0755 /usr/local/bin/fileaholic-storage-entrypoint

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

# Setting ENTRYPOINT clears the base image's CMD, so it is declared again.
ENTRYPOINT ["fileaholic-storage-entrypoint"]
CMD ["apache2-foreground"]