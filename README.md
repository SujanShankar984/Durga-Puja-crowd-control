# Durga Puja Pandal Hopping & Crowd Planner
1. MySQL 8: `mysql -u root -p < database/schema.sql && mysql -u root -p < database/seed.sql`
2. Server: `cd server && cp .env.example .env` (edit DB_PASSWORD, JWT_SECRET) `&& npm install && npm start`
3. Client: `cd client && npm install && npm run dev` (open the printed URL; Vite proxies /api to :4000)
4. Register in the app, then promote yourself: `UPDATE puja_planner.VISITOR SET role='ADMIN' WHERE phone='<phone>';`
