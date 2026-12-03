import bcrypt from 'bcryptjs';
import { db } from './db.js';
const users = [
  ['CGSS Head', 'admin@naicoast.local', 'Admin'], ['CGSS Naic Personnel', 'staff@naicoast.local', 'Staff'],
  ['MAO Representative', 'mao@naicoast.local', 'MAO'], ['Bantay Dagat', 'field@naicoast.local', 'Enforcement']
];
for (const [name, email, role] of users) {
  await db.query('INSERT IGNORE INTO users(name,email,password_hash,role) VALUES(?,?,?,?)', [name, email, await bcrypt.hash('ChangeMe123!', 10), role]);
}
console.log('Seeded 4 users. Password for all: ChangeMe123! (change it after the first login)');
process.exit(0);
