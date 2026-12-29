import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import pg from 'pg';
import { ConfigService } from '@nestjs/config';

const require = createRequire(import.meta.url);
require('ts-node/register/transpile-only');
const { PrismaService } = require('../src/prisma/prisma.service.ts');

const sql = (name) =>
  readFile(new URL('../prisma/migrations/' + name + '/migration.sql', import.meta.url), 'utf8');

test('PostgreSQL baseline with existing records upgrades without losing data', async () => {
  const source = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(['postgres:', 'postgresql:'].includes(source.protocol));
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(source.hostname));
  assert.match(source.pathname, /^\/[a-zA-Z0-9_]+_test$/);
  assert.equal(source.search + source.hash, '', 'Use a plain loopback test URL');
  const connection = {
    host: source.hostname.replace(/[\[\]]/g, ''),
    port: Number(source.port || 5432),
    user: decodeURIComponent(source.username),
    password: decodeURIComponent(source.password),
    database: source.pathname.slice(1),
  };
  const admin = new pg.Client(connection);
  const database = 'upgrade_' + randomUUID().replaceAll('-', '') + '_test';
  const local = { ...connection, database };
  const db = new pg.Client(local);
  const localUrl = new URL(source);
  localUrl.pathname = '/' + database;
  const prisma = new PrismaService(new ConfigService({
    databaseUrl: localUrl.href,
    databasePool: { connectionLimit: 2, minimumIdle: 0, connectTimeoutMs: 10000 },
  }));
  let created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    created = true;
    await db.connect();
    const version = (await db.query('SHOW server_version_num')).rows[0].server_version_num;
    assert.ok(Number(version) >= 180000);
    if (process.env.TEST_POSTGRES_VERSION_NUM)
      assert.equal(version, process.env.TEST_POSTGRES_VERSION_NUM);
    await db.query(await sql('20261117000000_postgresql_baseline'));
    await db.query(`
      INSERT INTO categories (id,name,slug,description,updated_at)
        VALUES ('c','Café','cafe','Original text',now());
      INSERT INTO products (id,category_id,name,slug,description,unit,cost_price,selling_price,stock_quantity,updated_at)
        VALUES ('p','c','Outlet','outlet','English text','box',3.1250,5.25,2,now());
      INSERT INTO suppliers (id,name,updated_at) VALUES ('s','Supplier',now());
      INSERT INTO expense_categories (id,name,updated_at) VALUES ('ec','Rent',now());
      INSERT INTO expenses (id,expense_category_id,description,amount,expense_date,updated_at)
        VALUES ('e','ec','Office rent',120.53,now(),now());
      INSERT INTO stock_movements (id,product_id,type,quantity,quantity_after)
        VALUES ('m','p','OPENING_STOCK',2,2);
      INSERT INTO settings (key,value,updated_at) VALUES ('store.name','Original shop',now());
    `);
    const tables = [
      'products',
      'categories',
      'suppliers',
      'expenses',
      'expense_categories',
      'stock_movements',
      'settings',
    ];
    const original = new Map();
    for (const table of tables)
      original.set(table, (await db.query('SELECT * FROM ' + table)).rows[0]);
    await db.query(await sql('20261227000000_add_bilingual_catalog_fields'));
    // A reachable catalog-only database must not be served by the inventory release.
    await assert.rejects(prisma.onModuleInit(), /Check migration status/);
    const safeguard = await sql('20261228000000_protect_stock_writes');
    // A deliberately invalid synthetic row must block the upgrade, with no implicit repair.
    await db.query(
      "INSERT INTO products (id,category_id,name,slug,selling_price,stock_quantity,updated_at) VALUES ('bad','c','Bad','bad',1,-1,now())",
    );
    await assert.rejects(db.query(safeguard), /Negative stock exists/);
    await db.query('ROLLBACK');
    assert.equal(
      (await db.query("SELECT stock_quantity FROM products WHERE id='bad'")).rows[0].stock_quantity,
      -1,
    );
    await db.query("DELETE FROM products WHERE id='bad'");
    await db.query(safeguard);
    await assert.rejects(prisma.onModuleInit(), /Check migration status/);
    await db.query(await sql('20261229000000_expense_category_display_name'));
    await prisma.onModuleInit();
    for (const [table, previous] of original) {
      const rows = (
        await db.query(
          'SELECT ' +
            Object.keys(previous)
              .map((key) => '"' + key + '"')
              .join(',') +
            ' FROM ' +
            table,
        )
      ).rows;
      assert.deepEqual(rows, [previous], table);
    }
    const fields =
      await db.query(`SELECT table_name, column_name, character_maximum_length, is_nullable, column_default,collation_name
      FROM information_schema.columns WHERE table_schema='public' AND right(column_name,3)='_ar' ORDER BY 1,2`);
    assert.deepEqual(
      fields.rows.map((r) => [r.table_name, r.column_name, r.character_maximum_length]),
      [
        ['categories', 'description_ar', null],
        ['categories', 'name_ar', 100],
        ['expense_categories', 'name_ar', 100],
        ['expenses', 'description_ar', 300],
        ['products', 'description_ar', null],
        ['products', 'name_ar', 200],
        ['products', 'unit_ar', 20],
        ['suppliers', 'name_ar', 150],
      ],
    );
    assert.ok(
      fields.rows.every(
        (r) =>
          r.is_nullable === 'YES' &&
          r.column_default === null &&
          r.collation_name === 'mysql_unicode_ci',
      ),
    );
    const ar = { nameAr: 'مأخذ كهربائي', descriptionAr: 'مأخذ أبيض', unitAr: 'علبة' };
    await prisma.product.update({ where: { id: 'p' }, data: ar });
    const row = await prisma.product.findUniqueOrThrow({ where: { id: 'p' } });
    assert.equal(row.name, 'Outlet');
    for (const [key, value] of Object.entries(ar)) assert.equal(row[key], value);
    const createdRow = await prisma.product.create({
      data: { name: 'Cable', slug: 'cable', sellingPrice: '1.25', categoryId: 'c' },
    });
    assert.equal(createdRow.nameAr, null);
    assert.equal(
      (await prisma.category.findMany({ where: { name: { contains: 'CAFE' } } })).length,
      1,
    );
    await assert.rejects(
      db.query("UPDATE products SET stock_quantity=-1 WHERE id='p'"),
      /products_stock_nonnegative/,
    );
    assert.equal(await prisma.stockRequest.count(), 0);
    await db.query(`
      INSERT INTO expense_categories (id, name, name_ar, updated_at) VALUES
        ('ar1', '', 'الشحن', now()), ('ar2', '', 'الصيانة', now());
    `);
    for (const [name, arabic] of [['', 'الشحن'], ['RENT', null]]) {
      await assert.rejects(
        db.query(
          "INSERT INTO expense_categories (id, name, name_ar, updated_at) VALUES ('duplicate', $1, $2, now())",
          [name, arabic],
        ),
        { code: '23505', constraint: 'expense_categories_display_name_key' },
      );
    }
  } finally {
    await prisma.$disconnect();
    await db.end();
    try {
      if (created) await admin.query('DROP DATABASE "' + database + '"');
    } finally {
      await admin.end();
    }
  }
});
