#!/usr/bin/env node
// notes-api: API mínima de nixos-produccion.
// - GET  /api/health  -> 200 si la app y Postgres responden, 503 si no.
// - GET  /api/notes   -> últimas 50 notas.
// - POST /api/notes   -> crea una nota { "body": "texto" } (1..500 caracteres).
//
// La contraseña de la BD nunca va en una variable de entorno (se filtra en
// "docker inspect", en /proc y en los logs). Se lee de un archivo:
//   - PGPASSWORD_FILE: la convención *_FILE de Docker/Podman/Kubernetes, o
//   - $CREDENTIALS_DIRECTORY/db-password: credencial de systemd.
"use strict";

// ROTO A PROPÓSITO (artículo 11): la app sale nada más arrancar.
process.exit(1);

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY_BYTES = 16 * 1024;

function readDbPassword() {
  if (process.env.PGPASSWORD_FILE) {
    return fs.readFileSync(process.env.PGPASSWORD_FILE, "utf8").trim();
  }
  const dir = process.env.CREDENTIALS_DIRECTORY;
  if (!dir) throw new Error("Falta PGPASSWORD_FILE o CREDENTIALS_DIRECTORY con la contraseña de la BD");
  return fs.readFileSync(path.join(dir, "db-password"), "utf8").trim();
}

const pool = new Pool({
  // PGHOST puede ser una IP o un directorio con el socket Unix de Postgres.
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || "notes",
  user: process.env.PGUSER || "notes_app",
  password: readDbPassword(),
  max: 5,
  connectionTimeoutMillis: 3000,
  idleTimeoutMillis: 30000,
  statement_timeout: 5000,
});

pool.on("error", (err) => console.error("pg pool error:", err.message));

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("payload demasiado grande"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(Object.assign(new Error("JSON inválido"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/api/health" && req.method === "GET") {
    try {
      await pool.query("SELECT 1");
      return send(res, 200, { status: "ok", db: "ok", version: 2 });
    } catch (err) {
      console.error("health: db error:", err.message);
      return send(res, 503, { status: "degraded", db: "down" });
    }
  }

  if (url.pathname === "/api/notes" && req.method === "GET") {
    const { rows } = await pool.query(
      "SELECT id, body, created_at FROM notes ORDER BY id DESC LIMIT 50",
    );
    return send(res, 200, rows);
  }

  if (url.pathname === "/api/notes" && req.method === "POST") {
    const data = await readJson(req);
    const body = typeof data.body === "string" ? data.body.trim() : "";
    if (body.length < 1 || body.length > 500) {
      return send(res, 422, { error: "body debe tener entre 1 y 500 caracteres" });
    }
    // Consulta parametrizada: nunca concatenar input del usuario en SQL.
    const { rows } = await pool.query(
      "INSERT INTO notes (body) VALUES ($1) RETURNING id, body, created_at",
      [body],
    );
    return send(res, 201, rows[0]);
  }

  return send(res, 404, { error: "not found" });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    // No filtrar detalles internos al cliente.
    send(res, status, { error: status >= 500 ? "internal error" : err.message });
  });
});

server.headersTimeout = 10_000;
server.requestTimeout = 15_000;

server.listen(PORT, HOST, () => console.log(`notes-api escuchando en ${HOST}:${PORT}`));

function shutdown(signal) {
  console.log(`${signal} recibido, cerrando...`);
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
