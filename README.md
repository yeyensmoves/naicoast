# NaiCoast (follows the manuscript's Software Requirements)

Stack: React.js + Tailwind CSS + Zustand (client), Node.js + Express.js (API), MySQL, Laragon, local Ollama (OCR).

## 1. Install the tools
1. **Laragon (Full)**: includes MySQL and Node.js. Click **Start All**.
2. **VS Code**: open the `naicoast` folder (File > Open Folder).
3. **Ollama**: install, then in a terminal run `ollama pull llama3.2-vision` (a model you can change in `.env`).

## 2. Database
In Laragon, open **Database** (HeidiSQL), connect, then run `database/schema.sql`. (Or in Laragon's terminal: `mysql -u root < database/schema.sql`)

## 3. Run the API (VS Code Terminal 1)
```
cd server
copy .env.example .env      (Windows; use cp on Mac/Linux)
npm install
npm run seed
npm run dev
```
Edit `.env`: set `JWT_SECRET`; add SMTP details (for example Gmail app password) to send real emails.

## 4. Run the website (VS Code Terminal 2)
```
cd client
npm install
npm run dev
```
Open http://localhost:5173. Demo logins (password `ChangeMe123!`, change it): admin@naicoast.local, staff@naicoast.local, mao@naicoast.local, field@naicoast.local

## 5. Test flow (matches the manuscript)
Staff: file an application. Admin: approve (SSEN assigned). Staff: release (certificate with QR, print). Bantay Dagat: open a boat, record a violation. MAO: import CSV, view reports. Admin: users and audit log. Staff: Records and OCR.

## 6. Backup
`cd server && npm run backup` (needs `mysqldump` on PATH: add Laragon's `bin\mysql\...\bin` folder). Schedule it with Windows Task Scheduler.

## 7. Next for the thesis
Unit, integration and system tests (Jest + Supertest for the API), ISO 25010 evaluation, deployment plan for CGSS Naic.
