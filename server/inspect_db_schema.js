const { Pool } = require("pg");
const dotenv = require("dotenv");
dotenv.config();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
(async () => {
  try {
    const tables = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name");
    console.log('tables:', tables.rows.map(r => r.table_name));
    const cols = await pool.query("SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('users','scans') ORDER BY table_name, ordinal_position");
    console.log('columns:', cols.rows);
    const consts = await pool.query("SELECT conname, contype, conrelid::regclass AS table_name, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid::regclass::text IN ('users','scans') ORDER BY conname");
    console.log('constraints:', consts.rows);
    const nullRows = await pool.query("SELECT COUNT(*) AS count FROM scans WHERE user_id IS NULL");
    console.log('null user_id count:', nullRows.rows[0].count);
    const orphanRows = await pool.query("SELECT COUNT(*) AS count FROM scans WHERE user_id IS NOT NULL AND user_id NOT IN (SELECT id FROM users)");
    console.log('orphan user_id count:', orphanRows.rows[0].count);
  } catch (err) {
    console.error(err);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
