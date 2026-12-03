// Backup procedure: needs mysqldump on PATH (Laragon: add its mysql\bin folder to PATH). Run: npm run backup
import { exec } from 'child_process';
import fs from 'fs';
import 'dotenv/config';
fs.mkdirSync('backups', { recursive: true });
const f = `backups/naicoast-${new Date().toISOString().slice(0, 10)}.sql`;
const pw = process.env.DB_PASS ? `-p${process.env.DB_PASS}` : '';
exec(`mysqldump -h ${process.env.DB_HOST || 'localhost'} -u ${process.env.DB_USER || 'root'} ${pw} ${process.env.DB_NAME || 'naicoast'} > "${f}"`,
  e => console.log(e ? 'Backup failed: ' + e.message : 'Backup saved to ' + f));
