ALTER TABLE users ADD COLUMN email_verified TINYINT(1) DEFAULT 0;
ALTER TABLE users ADD COLUMN verification_code VARCHAR(255) NULL;
ALTER TABLE users ADD COLUMN verification_expires_at DATETIME NULL;
