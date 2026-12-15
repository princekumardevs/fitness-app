import assert from 'node:assert/strict';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomBytes } from 'node:crypto';
import {
  readFileSync,
  mkdirSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import ts from 'typescript';
import { join, resolve, basename } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, BSON } from 'mongodb';

const execute = promisify(execFile);
const root = process.cwd(),
  repo = resolve(import.meta.dirname, '../../..');
const [tools, backup] = process.argv.slice(2);
const versions = {
  candidate: 'f49394819d2f08c43cac33ed58cae53692241a73',
  fallback: '7a6f3e63edba67039e582ea4e123706e9523b7c5',
};
const counts = {
  setlogs: 414,
  dailylogs: 126,
  sessions: 38,
  exercises: 31,
  plandays: 7,
  llmusages: 4,
  conversations: 1,
  measurements: 0,
  messages: 0,
  settings: 0,
};
const digest = (b) => createHash('sha256').update(b).digest('hex');
const run = (exe, args, opts = {}) =>
  execFileSync(exe, args, { windowsHide: true, stdio: 'pipe', timeout: 90000, ...opts });
let stage = 'preflight';
const report = (s) => process.stdout.write('R3C ' + s + '\n');

function target(port) {
  assert(Number.isInteger(port) && port > 0 && port <= 65535);
  const uri = 'mongodb://127.0.0.1:' + port + '/?directConnection=true';
  assert(/^mongodb:\/\/127\.0\.0\.1:\d+\/\?directConnection=true$/.test(uri));
  return uri;
}

async function fresh(label, work) {
  stage = label + ' server';
  const dbPath = join(root, label);
  mkdirSync(dbPath);
  const server = new MongoMemoryServer({
    instance: {
      dbPath,
      ip: '127.0.0.1',
      args: [
        '--setParameter',
        'ttlMonitorEnabled=false',
        '--setParameter',
        'diagnosticDataCollectionEnabled=false',
      ],
    },
  });
  let client;
  try {
    await server.start();
    const info = server.instanceInfo;
    const uri = target(info.port);
    client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 5000 });
    const db = client.db('rehearsal');
    const verify = async () => {
      const admin = db.admin();
      const status = await admin.command({ serverStatus: 1 });
      assert.equal(status.pid, info.instance.mongodProcess.pid);
      assert.equal(status.version, '8.0.40');
      const { parsed } = await admin.command({ getCmdLineOpts: 1 });
      assert.equal(parsed.net.bindIp, '127.0.0.1');
      assert.equal(parsed.net.port, info.port);
      assert.equal(realpathSync(parsed.storage.dbPath), realpathSync(dbPath));
      assert.equal((await admin.command({ hello: 1 })).setName, undefined);
    };
    await verify();
    assert.deepEqual(await db.listCollections().toArray(), []);
    return await work(db, uri, verify);
  } finally {
    try {
      await client?.close();
    } finally {
      if (server.instanceInfo) assert(await server.stop({ doCleanup: false }));
    }
  }
}

// Run just the API and initialization path. Never import the dotenv/AI/purge entry point.
async function boot(label, uri) {
  stage = label + ' startup';
  const { stdout: output } = await execute(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      String.raw`
 import assert from 'node:assert/strict';
 import {once} from 'node:events';
 import net from 'node:net';
 const connect=net.Socket.prototype.connect;
 net.Socket.prototype.connect=function(...args){
 const opts=Array.isArray(args[0])?args[0][0]:args[0];
 assert.equal(opts.host,'127.0.0.1');
 return connect.apply(this,args);
 };
 globalThis.fetch=()=>{throw Error('disabled')};
 const {app}=await import('./src/app.js');
 const {mongoose,connectDb,disconnectDb}=await import('./src/db.js');
 await import('./src/models/index.js');
 await import('./src/models/Measurement.js');
 const {initializePlan}=await import('./src/seed/seedPlan.js');
 const {validateJwtSecretStrength}=await import('./src/middleware/auth.js');
 validateJwtSecretStrength(process.env.JWT_SECRET,'production');
 const uri=process.env.LOCAL_DB;
 assert(/^mongodb:\/\/127\.0\.0\.1:\d+\/rehearsal\?directConnection=true$/.test(uri));
 await connectDb(uri);
 await Promise.all(Object.values(mongoose.models).map(m=>m.init()));
 await initializePlan();
 const listener=app.listen(0,'127.0.0.1');
 await once(listener,'listening');
 const {get}=await import('node:http');
 for(const path of process.env.BUILD==='candidate'?['health','ready']:['health']){
 const response=await new Promise((resolve,reject)=>get({host:'127.0.0.1',port:listener.address().port,path:'/api/v1/'+path,agent:false},resolve).on('error',reject));
 assert.equal(response.statusCode,200);
 let data='';for await(const chunk of response)data+=chunk;
 assert.equal(JSON.parse(data).status,path==='health'?'ok':'ready');
 }
 listener.close();
 await disconnectDb();
 `,
    ],
    {
      windowsHide: true,
      timeout: 60000,
      cwd: join(root, label),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        JWT_SECRET: randomBytes(32).toString('hex'),
        BUILD: label,
        LOCAL_DB: uri.replace('/?', '/rehearsal?'),
      },
    },
  );
  assert(output.length < 4096);
}

async function synthetic(label = 'candidate') {
  return fresh('fixture', async (db, uri, verify) => {
    await boot(label, uri);
    stage = 'fixture data';
    const c = (n) => db.collection(n);
    const exercise = 'incline-db-press';
    await c('exercises').updateOne({ slug: exercise }, { $set: { name: 'Edited' } });
    await c('plandays').updateOne(
      { key: 'D1' },
      { $set: { items: [{ exercise, sets: 9, repMin: 3, repMax: 6, restSec: 81 }] } },
    );
    const rows = (n, f) => Array.from({ length: counts[n] }, (_, i) => f(i));
    const sessions = rows('sessions', (i) => ({
      _id: new BSON.ObjectId(),
      date: new Date(2025, 0, i + 1).toISOString().slice(0, 10),
      planDayKey: 'D1',
      createdAt: new Date(),
    }));
    await c('sessions').insertMany(sessions);
    await c('setlogs').insertMany(
      rows('setlogs', (i) => ({
        clientId: String(i),
        sessionId: sessions[i % 38]._id,
        exercise,
        setIndex: i,
        updatedAt: new Date(),
      })),
    );
    await c('dailylogs').insertMany(
      rows('dailylogs', (i) => ({ date: new Date(2025, 0, i + 1).toISOString().slice(0, 10) })),
    );
    await c('llmusages').insertMany(
      rows('llmusages', (i) => ({ date: '2025-01-0' + (i + 1), provider: 'mock' })),
    );
    await c('conversations').insertOne({ userId: 'fixture' });
    await verify();
    return (
      await execute(
        join(tools, 'mongodump.exe'),
        ['--uri=' + uri, '--db=rehearsal', '--gzip', '--archive'],
        { windowsHide: true, timeout: 60000, encoding: 'buffer' },
      )
    ).stdout;
  });
}

function verified(bytes, checksum) {
  const hashes = checksum.match(/\b[a-f0-9]{64}\b/gi);
  assert.equal(hashes?.length, 1);
  assert.equal(digest(bytes), hashes[0].toLowerCase());
  return bytes;
}

function indexes(list) {
  return list
    .map(({ name, key, background: _background, ns: _ns, ...options }) => ({
      name,
      key: Object.entries(key),
      options,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Database Tools archive prelude and namespace blocks are delimited by int32 -1.
function inspect(bytes, expected = counts, indexCount = 29) {
  const names = Object.keys(expected).sort();
  const buf = gunzipSync(bytes, { maxOutputLength: 32 * 1024 * 1024 });
  let offset = 4;
  assert.equal(buf.readUInt32LE(), 0x8199e26d);
  function next() {
    const size = buf.readInt32LE(offset);
    if (size === -1) {
      offset += 4;
      return null;
    }
    assert(size >= 5 && offset + size <= buf.length);
    const raw = buf.subarray(offset, (offset += size));
    return { raw, doc: BSON.deserialize(raw) };
  }
  assert(next());
  const collections = new Map();
  let item, source;
  while ((item = next())) {
    const { db, collection, metadata } = item.doc;
    source ??= db;
    assert.equal(db, source);
    assert(/^[A-Za-z0-9_-]+$/.test(source) && !['admin', 'config', 'local'].includes(source));
    assert(names.includes(collection) && !collections.has(collection));
    const meta = BSON.EJSON.parse(metadata);
    collections.set(collection, { indexes: indexes(meta.indexes), rows: [] });
  }
  assert.deepEqual([...collections.keys()].sort(), names);
  while (offset < buf.length) {
    const { db, collection } = next().doc;
    assert.equal(db, source);
    const entry = collections.get(collection);
    assert(entry);
    while ((item = next())) entry.rows.push(digest(item.raw));
  }
  let total = 0;
  for (const [name, c] of collections) {
    assert.equal(c.rows.length, expected[name]);
    c.rows.sort();
    total += c.indexes.length;
  }
  assert.equal(total, indexCount);
  return { source, collections };
}

async function compare(db, collections, expectedCounts = counts) {
  const all = await db.listCollections().toArray();
  assert.deepEqual(all.map((c) => c.name).sort(), Object.keys(expectedCounts).sort());
  const ids = new Set(),
    references = [],
    exercises = new Set(),
    plan = [];
  for (const { name, options, type } of all) {
    assert.equal(type, 'collection');
    assert.deepEqual(options, {});
    const expected = collections.get(name);
    const coll = db.collection(name);
    assert.deepEqual(indexes(await coll.listIndexes().toArray()), expected.indexes);
    const result = await db.command({ validate: name, full: true, checkBSONConformance: true });
    assert(result.valid && !result.nNonCompliantDocuments);
    assert.equal(await coll.countDocuments(), expectedCounts[name]);
    const rows = [];
    for await (const raw of coll.find({}, { raw: true })) {
      assert(Buffer.isBuffer(raw));
      rows.push(digest(raw));
      const doc = BSON.deserialize(raw);
      if (name === 'nutritiondecisions') {
        assert.match(doc._id, /^[a-f0-9]{64}$/);
        assert.equal(doc._id, doc.revision);
      } else assert(doc._id instanceof BSON.ObjectId);
      if (name === 'sessions') ids.add(doc._id.toHexString());
      if (name === 'setlogs') references.push(doc.sessionId.toHexString());
      if (name === 'exercises') exercises.add(doc.slug);
      if (name === 'plandays') for (const item of doc.items) plan.push(item.exercise);
    }
    assert.deepEqual(rows.sort(), expected.rows);
  }
  assert.equal(ids.size, 38);
  assert.equal(references.length, 414);
  assert(references.every((id) => ids.has(id)));
  assert.equal(exercises.size, 31);
  assert(plan.length && plan.every((slug) => exercises.has(slug)));
}

async function main() {
  assert.equal(process.version, 'v24.24.0');
  assert.match(basename(root), /^fittrack-r3c-[a-f0-9-]{36}$/);
  assert(!realpathSync(root).toLowerCase().startsWith(realpathSync(repo).toLowerCase()));
  assert.equal(process.env.MONGOMS_RUNTIME_DOWNLOAD, 'false');
  assert.throws(() => target('remote'));
  assert.throws(() => verified(Buffer.from('invalid'), '0'.repeat(64)));
  const link = join(root, 'node_modules');
  symlinkSync(join(repo, 'node_modules'), link, 'junction');
  try {
    for (const [label, commit] of Object.entries(versions)) {
      stage = label + ' source export';
      const dir = join(root, label);
      mkdirSync(dir);
      const input = run(
        'git.exe',
        [
          '-c',
          'safe.directory=' + repo.replaceAll('\\', '/'),
          'archive',
          commit + ':apps/api',
          'src',
          'package.json',
        ],
        { cwd: repo, maxBuffer: 8 * 1024 * 1024 },
      );
      run('tar.exe', ['-xf', '-', '-C', dir], { input });
      for (const file of readdirSync(join(dir, 'src'), { recursive: true })) {
        if (!file.endsWith('.ts') || file.endsWith('.d.ts') || file.includes('__tests__')) continue;
        const path = join(dir, 'src', file);
        const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        });
        writeFileSync(path.slice(0, -3) + '.js', outputText);
      }
    }
    stage = 'checksum';
    let bytes;
    if (backup) {
      bytes = readFileSync(join(backup, 'fittrack-pre-v2.archive.gz'));
      assert.equal(bytes.length, 26215);
      const manifest = readFileSync(join(backup, 'SHA256.txt'));
      verified(bytes, manifest.toString(manifest[0] === 255 ? 'utf16le' : 'utf8'));
    } else {
      bytes = await synthetic();
      verified(bytes, digest(bytes));
    }
    report((backup ? 'backup' : 'synthetic') + ' SHA256 passed');
    stage = 'archive inspection';
    const { source, collections } = inspect(bytes);
    const file = join(root, 'verified.gz');
    writeFileSync(file, bytes, { flag: 'wx' });
    report('archive 621 documents 10 collections 29 indexes');
    for (const label of Object.keys(versions)) {
      await fresh(label + '-db', async (db, uri, verify) => {
        stage = label + ' restore';
        await verify();
        assert.equal(digest(readFileSync(file)), digest(bytes));
        await execute(
          join(tools, 'mongorestore.exe'),
          [
            '--uri=' + uri,
            '--gzip',
            '--archive=' + file,
            '--stopOnError',
            '--objcheck',
            '--nsInclude=' + source + '.*',
            '--nsFrom=' + source + '.*',
            '--nsTo=rehearsal.*',
          ],
          { windowsHide: true, timeout: 60000 },
        );
        stage = label + ' baseline';
        await compare(db, collections);
        report(label + ' restore BSON indexes IDs and relationships passed');
        for (let pass = 1; pass <= 2; pass++) {
          await verify();
          await boot(label, uri);
          stage = label + ' preservation';
          await compare(db, collections);
          report(label + ' startup ' + pass + ' preservation passed');
        }
      });
    }
    if (backup) {
      stage = 'original verification';
      assert.equal(digest(readFileSync(join(backup, 'fittrack-pre-v2.archive.gz'))), digest(bytes));
      report('original unchanged');
    }
  } finally {
    unlinkSync(link);
  }
}

export {
  compare,
  counts,
  digest,
  execute,
  fresh,
  inspect,
  report,
  run,
  synthetic,
  target,
  verified,
};

if (import.meta.main)
  main().catch((e) => {
    const line = e.stack
      ?.split('\n')
      .find((s) => s.includes('r3c.mjs:'))
      ?.match(/mjs:(\d+)/)?.[1];
    report('failed during ' + stage + ' line ' + (line ?? 0));
    process.exitCode = 1;
  });
