import 'dotenv/config';
import { DataSourceOptions } from 'typeorm';
import { databaseEntities } from './entities';
import process from 'process';

function getDatabaseUsername(): string {
  const username = process.env.DB_USER ?? process.env.DB_USERNAME;

  if (!username) {
    throw new Error('Missing DB_USER or DB_USERNAME in environment.');
  }

  return username;
}

function getDatabaseName(): string {
  const database = process.env.DB_NAME;

  if (!database) {
    throw new Error('Missing DB_NAME in environment.');
  }

  return database;
}

/** Hosted databases usually require TLS. `no-verify` is for providers whose certificate is self-signed. */
function getDatabaseSsl() {
  const mode = process.env.DB_SSL;
  if (!mode || mode === 'false') return false;
  if (mode === 'true') return true;
  if (mode === 'no-verify') return { rejectUnauthorized: false };
  throw new Error('DB_SSL must be true, false or no-verify.');
}

export function createDatabaseOptions(): DataSourceOptions {
  return {
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    username: getDatabaseUsername(),
    password: process.env.DB_PASSWORD ?? '',
    database: getDatabaseName(),
    ssl: getDatabaseSsl(),
    entities: [...databaseEntities],
    migrations: [`${__dirname}/migrations/*{.ts,.js}`],
    synchronize: false,
  };
}
