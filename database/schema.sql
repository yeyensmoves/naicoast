CREATE DATABASE IF NOT EXISTS naicoast;
USE naicoast;
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL, role ENUM('Admin','Staff','MAO','Enforcement','Owner') NOT NULL, verified TINYINT DEFAULT 1, verify_code VARCHAR(10),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE boats (
  id INT AUTO_INCREMENT PRIMARY KEY, ssen VARCHAR(20) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL,
  owner_name VARCHAR(100) NOT NULL, owner_email VARCHAR(120), barangay VARCHAR(60), capacity INT DEFAULT 1,
  status ENUM('Active','Pending','Expired','Suspended') DEFAULT 'Active', registered_on DATE, expires_on DATE, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE transactions (
  id INT AUTO_INCREMENT PRIMARY KEY, type ENUM('Boat Registration','Registration Renewal','Ownership Transfer') NOT NULL,
  ssen VARCHAR(20), owner_name VARCHAR(100) NOT NULL, owner_email VARCHAR(120), details JSON,
  status ENUM('Pending','Approved','Released') DEFAULT 'Pending', created_by VARCHAR(100), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE violations (
  id INT AUTO_INCREMENT PRIMARY KEY, ssen VARCHAR(40) NOT NULL, type VARCHAR(80) NOT NULL, notes VARCHAR(255),
  reported_by VARCHAR(100), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX(ssen));
CREATE TABLE incidents (
  id INT AUTO_INCREMENT PRIMARY KEY, type VARCHAR(80) NOT NULL, location VARCHAR(120), ssen VARCHAR(40),
  persons INT DEFAULT 0, severity ENUM('Minor','Serious','Critical') DEFAULT 'Minor', notes TEXT,
  reported_by VARCHAR(100), occurred_at DATETIME, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE audit_log (
  id INT AUTO_INCREMENT PRIMARY KEY, user_name VARCHAR(100), role VARCHAR(20), action VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
