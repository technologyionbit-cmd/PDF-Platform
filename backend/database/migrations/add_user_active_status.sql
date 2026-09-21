-- Migration: Add is_active status to users table
-- Description: Adds a boolean flag to allow admins to enable/disable users without deleting them.

ALTER TABLE `online_pdf_platform`.`users`
ADD COLUMN IF NOT EXISTS `is_active` TINYINT(1) NOT NULL DEFAULT 1;
