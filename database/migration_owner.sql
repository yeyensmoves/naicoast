-- Run ONCE on your existing database (phpMyAdmin > naicoast > SQL tab)
USE naicoast;
ALTER TABLE users MODIFY role ENUM('Admin','Staff','MAO','Enforcement','Owner') NOT NULL;
ALTER TABLE users ADD COLUMN verified TINYINT DEFAULT 1, ADD COLUMN verify_code VARCHAR(10) NULL;
ALTER TABLE boats ADD COLUMN registered_on DATE NULL, ADD COLUMN expires_on DATE NULL;
UPDATE boats SET registered_on = DATE(created_at), expires_on = DATE_ADD(DATE(created_at), INTERVAL 1 YEAR) WHERE expires_on IS NULL;
