// Emails owners 30, 7 and 0 days before their registration expires. Run daily: npm run remind
import 'dotenv/config';
import nodemailer from 'nodemailer';
import { db } from './db.js';
const mail = process.env.SMTP_HOST ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: +process.env.SMTP_PORT || 587, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } }) : null;
const [rows] = await db.query("SELECT ssen,name,owner_email,DATE_FORMAT(expires_on,'%Y-%m-%d') exp,DATEDIFF(expires_on,CURDATE()) d FROM boats WHERE owner_email IS NOT NULL AND expires_on IS NOT NULL AND DATEDIFF(expires_on,CURDATE()) IN (30,7,0)");
for (const b of rows) {
  const text = `Your boat ${b.name} (SSEN ${b.ssen}) registration expires on ${b.exp} (${b.d} day(s) left). Please renew at CGSS Naic.`;
  if (!mail) { console.log('[email not configured]', b.owner_email, text); continue; }
  await mail.sendMail({ from: process.env.MAIL_FROM, to: b.owner_email, subject: 'NaiCoast: boat registration reminder', text });
}
console.log('Reminders processed: ' + rows.length);
process.exit(0);
