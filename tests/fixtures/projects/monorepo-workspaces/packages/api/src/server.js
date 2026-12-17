const express = require("express");
const { Pool } = require("pg");

const pool = new Pool();
const app = express();

app.get("/api/items", async (req, res) => {
  const { rows } = await pool.query("SELECT id, name, price FROM items ORDER BY name");
  res.json(rows);
});

app.listen(process.env.PORT || 3000);
