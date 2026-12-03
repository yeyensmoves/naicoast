import bcrypt from 'bcryptjs';
import { db } from './db.js';
const emails = ['admin@naicoast.local', 'staff@naicoast.local', 'mao@naicoast.local', 'field@naicoast.local'];
const pw = process.argv[2];
if (!pw) { console.log('Usage: node setpass.js <new password>'); process.exit(1); }
const hash = await bcrypt.hash(pw, 10);
for (const email of emails) {
  const [r] = await db.query('UPDATE users SET password_hash=? WHERE email=?', [hash, email]);
  console.log(r.affectedRows ? 'Changed: ' + email : 'Not found: ' + email);
}
process.exit(0);