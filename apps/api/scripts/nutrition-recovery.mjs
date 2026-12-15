// Synthetic only. Run through r3c.ps1 -Nutrition for pinned binaries, clean env and cleanup.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import process from 'node:process';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import ts from 'typescript';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import 'fake-indexeddb/auto';
import {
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
} from './r3c.mjs';

const root = process.cwd();
const repo = resolve(import.meta.dirname, '../../..');
const [tools, mode] = process.argv.slice(2);
const patched = mode === 'fallback';
const secret = () => randomBytes(32).toString('hex');
const load = (dir, file) => import(pathToFileURL(join(dir, file)));
let stage = 'preflight';

// Isolate model registries and resolve each revision's own shared package.
async function build(label, pin) {
  stage = label + ' export';
  const dir = join(root, label);
  mkdirSync(dir);
  const input = run(
    'git.exe',
    [
      '-c',
      'safe.directory=' + repo.replaceAll('\\', '/'),
      'archive',
      pin,
      'apps/api/src',
      'apps/web/src/db',
      'apps/web/src/api/client.ts',
      'packages/shared/src',
    ],
    { cwd: repo, maxBuffer: 16 * 1024 * 1024 },
  );
  run('tar.exe', ['-xf', '-', '-C', dir], { input });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ type: 'module' }));
  const modules = join(dir, 'node_modules');
  cpSync(join(repo, 'node_modules/mongoose'), join(modules, 'mongoose'), { recursive: true });
  const shared = join(modules, '@fitness-app/shared');
  for (const [from, to] of [
    ['packages/shared/src', shared],
    ['apps/api/src', join(dir, 'src')],
    ['apps/web/src', join(dir, 'web')],
  ]) {
    const src = join(dir, from);
    for (const file of readdirSync(src, { recursive: true })) {
      if (!file.endsWith('.ts') || file.endsWith('.d.ts') || file.includes('__tests__')) continue;
      const { outputText } = ts.transpileModule(readFileSync(join(src, file), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      });
      const dest = join(to, file.slice(0, -3) + '.js');
      mkdirSync(resolve(dest, '..'), { recursive: true });
      writeFileSync(dest, outputText);
    }
  }
  writeFileSync(
    join(shared, 'package.json'),
    JSON.stringify({ type: 'module', exports: './index.js' }),
  );
  const { app } = await load(dir, 'src/app.js');
  const { mongoose } = await load(dir, 'src/db.js');
  await load(dir, 'src/models/index.js');
  await load(dir, 'src/models/Measurement.js');
  const { initializePlan } = await load(dir, 'src/seed/seedPlan.js');
  const { db } = await load(dir, 'web/db/index.js');
  const queue = await load(dir, 'web/db/syncManager.js');
  const { apiClient } = await load(dir, 'web/api/client.js');
  const call = async (method, path, body, status = 200) => {
    const cookie = 'token=' + jwt.sign({ sub: 'single-user' }, process.env.JWT_SECRET);
    const listener = app.listen(0, '127.0.0.1');
    try {
      await once(listener, 'listening');
      const endpoint = request(listener)[method]('/api/v1/' + path);
      const response = await endpoint.set('Cookie', cookie).send(body);
      assert.equal(response.status, status);
      return response.body;
    } finally {
      await new Promise((resolve) => listener.close(resolve));
    }
  };
  apiClient.sync = (operations) => call('post', 'sync', { operations });
  return {
    mongoose,
    initializePlan,
    db,
    queue,
    shared: await load(shared, 'index.js'),
    get: (path, status) => call('get', path, undefined, status),
    put: (path, body, status) => call('put', path, body, status),
    post: (path, body, status) => call('post', path, body, status),
  };
}

function paths(build) {
  const result = [];
  function collect(schema, prefix) {
    schema.eachPath((key, type) => {
      const element =
        type.instance === 'Array' ? '<' + type.getEmbeddedSchemaType().instance + '>' : '';
      result.push(prefix + key + ':' + type.instance + element);
      if (type.schema) collect(type.schema, prefix + key + '.');
    });
  }
  for (const model of Object.values(build.mongoose.models))
    collect(model.schema, model.modelName + '.');
  return result.sort();
}

async function boot(build, host, role = 'app') {
  const { mongoose } = build;
  assert.match(host.uri, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?directConnection=true$/);
  await mongoose.connect(host.uri, {
    dbName: 'rehearsal',
    ...host.users?.[role],
    serverSelectionTimeoutMS: 5000,
    monitorCommands: true,
  });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  await build.initializePlan();
  assert.equal((await build.get('ready')).status, 'ready');
  const [first] = await build.get('plan');
  assert.equal(first.key, 'D1');
}

// Keep the accounts outside the dumped database. Only the harness gets administrative access.
async function replica(label, work) {
  stage = label + ' replica';
  const password = secret();
  const dbPath = join(root, label);
  mkdirSync(dbPath);
  const server = new MongoMemoryReplSet({
    instanceOpts: [{ dbPath }],
    replSet: {
      name: 'fittrack',
      ip: '127.0.0.1',
      count: 1,
      storageEngine: 'wiredTiger',
      auth: {
        enable: true,
        customRootName: 'drill',
        customRootPwd: password,
        keyfileContent: secret(),
      },
    },
  });
  let client;
  try {
    await server.start();
    const info = server.servers[0].instanceInfo;
    const uri = target(info.port);
    const auth = (username, password) => ({ authSource: 'admin', auth: { username, password } });
    client = await MongoClient.connect(uri, {
      ...auth('drill', password),
      serverSelectionTimeoutMS: 5000,
    });
    const db = client.db('rehearsal');
    const admin = db.admin();
    const verify = async () => {
      const status = await admin.command({ serverStatus: 1 });
      const { parsed } = await admin.command({ getCmdLineOpts: 1 });
      assert.equal(status.pid, info.instance.mongodProcess.pid);
      assert.equal(status.version, '8.0.40');
      assert.equal(status.storageEngine.name, 'wiredTiger');
      assert.equal(parsed.net.bindIp, '127.0.0.1');
      assert.equal(parsed.net.port, info.port);
      assert.equal(realpathSync(parsed.storage.dbPath), realpathSync(dbPath));
      const hello = await admin.command({ hello: 1 });
      assert(
        hello.isWritablePrimary &&
          hello.setName === 'fittrack' &&
          hello.logicalSessionTimeoutMinutes,
      );
      assert.equal(
        (await admin.command({ getParameter: 1, featureCompatibilityVersion: 1 }))
          .featureCompatibilityVersion.version,
        '8.0',
      );
    };
    await verify();
    assert.deepEqual(await db.listCollections().toArray(), []);
    const users = {};
    for (const [role, history] of Object.entries({
      app: ['find', 'insert'],
      noInsert: ['find'],
      noRead: ['insert'],
      noSettingsWrite: ['find', 'insert'],
    })) {
      const pwd = secret();
      const grant = (collection, actions) => ({
        resource: { db: 'rehearsal', collection },
        actions,
      });
      await admin.command({
        createRole: role,
        roles: [],
        privileges: [
          ...Object.keys(counts).map((name) => grant(name, ['createCollection', 'createIndex'])),
          ...['plandays', 'exercises'].map((name) => grant(name, ['find', 'insert', 'update'])),
          ...['sessions', 'setlogs', 'measurements'].map((name) => grant(name, ['find'])),
          grant('settings', role === 'noSettingsWrite' ? ['find'] : ['find', 'insert', 'update']),
          grant('dailylogs', ['find', 'insert', 'update', 'remove']),
          grant('nutritiondecisions', history),
        ],
      });
      await admin.command({ createUser: role, pwd, roles: [role] });
      users[role] = auth(role, pwd);
    }
    const config = join(root, label + '.yml');
    writeFileSync(
      config,
      'uri: ' +
        uri.replace('127.0.0.1', 'drill:' + password + '@127.0.0.1') +
        '&authSource=admin\n',
      { flag: 'wx' },
    );
    const tool = async (name, args) => {
      await verify();
      return (
        await execute(join(tools, name + '.exe'), ['--config=' + config, '--gzip', ...args], {
          windowsHide: true,
          timeout: 60000,
          encoding: 'buffer',
        })
      ).stdout;
    };
    await work({ db, uri, users, tool });
  } finally {
    try {
      await client?.close();
    } finally {
      await server.stop();
    }
  }
}

async function restore(host, label, bytes, inventory = counts) {
  stage = label + ' restore';
  const checksum = digest(bytes);
  const { source, collections } = inspect(bytes, inventory, inventory.nutritiondecisions ? 30 : 29);
  assert.equal(source, 'rehearsal');
  const file = join(root, label + '.gz');
  writeFileSync(file, bytes, { flag: 'wx' });
  verified(readFileSync(file), checksum);
  assert.deepEqual(await host.db.listCollections().toArray(), []);
  await host.tool('mongorestore', [
    '--archive=' + file,
    '--stopOnError',
    '--objcheck',
    '--nsInclude=rehearsal.*',
  ]);
  verified(readFileSync(file), checksum);
  const check = async (db) => compare(db, collections, inventory);
  await check(host.db);
  return check;
}
const settings = 'settings/nutrition',
  decisions = 'nutrition/decisions',
  review = 'nutrition/recommendation';
const goal = (revision, acceptedKcal) => ({
  version: 1,
  revision,
  enabled: true,
  confirmTarget: true,
  config: {
    acceptedKcal,
    bounds: { minKcal: 1900, maxKcal: 3000 },
    strategy: current.shared.defaultLeanBulk,
    macros: { proteinPerKg: 2, fatPerKg: 0.8 },
  },
});
const choice = (r) => ({
  revision: r.result.evidence.snapshot.revision,
  proposedKcal: 2600,
  confirmed: true,
  outcome: 'accepted',
});
const confirm = (calorieRevision) => ({
  calorieRevision,
  confirmedCalories: 2500,
  caloriesComplete: true,
});
const op = (date, patch, skew = 0) => ({
  opId: randomUUID(),
  clientId: 'daily-' + date,
  entity: 'daily',
  action: 'upsert',
  updatedAt: new Date(Date.now() + skew).toISOString(),
  payload: { date, ...patch },
});
const enqueue = (build, row) => build.queue.enqueueOperation(row, { autoFlush: false });
const disconnect = (build) => build.mongoose.disconnect();
let legacy, fallback, current, dates;
async function sync(build, rows) {
  return (
    await build.post('sync', {
      operations: rows.map(({ opId, ...rest }) => ({ id: opId, ...rest })),
    })
  ).results.map((r) => r.status);
}

async function standalone() {
  stage = 'standalone';
  await fresh('standalone', async (db, uri) => {
    await boot(current, { uri });
    const saved = await current.put(settings, goal(0, 2500));
    await current.put('daily/' + dates[0], { calories: 2400 });
    assert.deepEqual(await sync(current, [op(dates[0], { calories: 2500 })]), ['applied']);
    await current.get(review, 503);
    await current.get(decisions, 503);
    await current.post(
      decisions,
      { revision: 'a'.repeat(64), proposedKcal: 2600, outcome: 'accepted', confirmed: true },
      503,
    );
    await current.put(settings, goal(1, 2400), 503);
    assert.deepEqual(await current.get(settings), saved);
    assert.equal(await db.collection('nutritiondecisions').countDocuments(), 0);
    assert.equal((await db.collection('dailylogs').findOne()).calories, 2500);
    await disconnect(current);
    report('standalone logging and safe rejection passed');
  });
}

const baseline = { ...counts, settings: 1, dailylogs: counts.dailylogs + 21 };
const dump = (host) => host.tool('mongodump', ['--db=rehearsal', '--archive']);
async function upgrade(host) {
  const check = await restore(host, 'legacy', await synthetic('legacy'));
  await boot(legacy, host);
  await check(host.db);
  stage = 'legacy settings and days';
  const original = await legacy.mongoose.models.Settings.create({
    increments: { custom: 1.25 },
    targets: { chest: { min: 8, max: 13 } },
  });
  await legacy.mongoose.models.DailyLog.insertMany(
    dates.map((date) => ({ date, weightKg: 60, calories: 2500 })),
  );
  await disconnect(legacy);
  const { collections } = inspect(await dump(host), baseline);
  for (let i = 0; i < 2; i++) {
    stage = 'upgrade pass ' + (i + 1);
    await boot(current, host);
    assert.equal((await current.get(settings)).enabled, false);
    assert.equal((await current.get('plan'))[0].items[0].sets, 9);
    await compare(host.db, collections, baseline);
    if (!i) await disconnect(current);
  }
  report('upgrade 643 documents 10 collections 29 indexes two passes preserved');
  stage = 'calibration';
  const initial = await current.put(settings, goal(0, 2500));
  assert.equal(initial.revision, 1);
  const stored = await host.db.collection('settings').findOne();
  assert(original._id.equals(stored._id));
  assert.deepEqual(stored.increments, { custom: 1.25 });
  assert.deepEqual(stored.targets, { chest: { min: 8, max: 13 } });
  const unconfirmed = await current.get(review);
  assert.equal(unconfirmed.days.length, 21);
  assert(unconfirmed.days.every((d) => !d.caloriesComplete));
  const operations = dates.slice(0, 18).map((date) => op(date, confirm()));
  assert.deepEqual(
    await sync(current, operations),
    operations.map(() => 'applied'),
  );
  assert(!(await current.get(review)).result.deltaKcal);
  const day = await current.put('daily/' + dates[18], { calories: 2500, weightKg: 60 });
  assert(day.calorieRevision && day.weightRevision);
  assert.deepEqual(await sync(current, [op(day.date, confirm(day.calorieRevision))]), ['applied']);
  const eligible = await current.get(review);
  assert.equal(eligible.result.proposedKcal, 2600);
  return eligible;
}

async function fallbackRollback(host, before) {
  stage = 'fallback queue';
  const date = dates[18],
    path = 'daily/' + date;
  const logs = host.db.collection('dailylogs');
  const read = () => logs.findOne({ date });
  const a = await read();
  const edit = op(dates[19], { calories: 2500, calorieRevision: randomUUID() });
  const confirmation = op(dates[19], confirm(edit.payload.calorieRevision));
  await enqueue(current, edit);
  await enqueue(current, confirmation);
  await disconnect(current);
  await boot(fallback, host);
  assert.equal(await fallback.db.syncQueue.count(), 2);
  assert.equal((await fallback.queue.flushSyncQueue()).syncedCount, 1);
  const [failed] = await fallback.queue.getFailedSyncOperations();
  assert.equal(failed.opId, confirmation.opId);
  assert.deepEqual(failed.payload, confirmation.payload);
  const saved = await logs.findOne({ date: dates[19] });
  assert.equal(saved.calorieRevision, edit.payload.calorieRevision);
  assert.equal(saved.caloriesComplete, undefined);
  stage = 'fallback revisions';
  await enqueue(current, op(date, confirm(a.calorieRevision), 60000));
  await fallback.put(path, { steps: 500 });
  assert.deepEqual((await read()).confirmationAt, a.confirmationAt);
  await fallback.put(path, { calories: 2400 });
  const b = await read();
  assert.notEqual(b.calorieRevision, a.calorieRevision);
  assert.deepEqual(await sync(fallback, [op(date, { calories: 2500 })]), ['applied']);
  await fallback.put(path, { weightKg: 61 });
  await fallback.put(path, { weightKg: 60 });
  const again = await read();
  assert(again.calorieRevision && again.weightRevision);
  assert.notEqual(again.weightRevision, a.weightRevision);
  assert.notEqual(again.calorieRevision, a.calorieRevision);
  assert.notEqual(again.calorieRevision, b.calorieRevision);
  for (const doc of [b, again])
    for (const key of ['caloriesComplete', 'confirmedCalories', 'confirmationAt'])
      assert(!(key in doc));
  await disconnect(fallback);
  await boot(current, host);
  assert(!(await current.get(review)).result.deltaKcal);
  await current.post(decisions, choice(before), 409);
  await current.queue.flushSyncQueue();
  assert.equal((await current.queue.getFailedSyncOperations()).length, 2);
  assert(!(await read()).caloriesComplete);
  await current.queue.retryFailedOperation(failed.id);
  assert.equal((await current.queue.getFailedSyncOperations()).length, 1);
  assert.equal((await logs.findOne({ date: dates[19] })).caloriesComplete, true);
  assert.deepEqual(await sync(current, [op(date, confirm(again.calorieRevision))]), ['applied']);
  await current.post(decisions, choice(before), 409);
  assert.equal((await current.get(review)).result.proposedKcal, 2600);
  report('fallback invalidation conflict retention retry and requalification passed');
}

// Negative controls are assertions about the pinned, unsafe build.
async function rollback(host, before) {
  stage = 'pending confirmation during rollback';
  const date = dates[18],
    path = 'daily/' + date;
  const logs = host.db.collection('dailylogs');
  const read = () => logs.findOne({ date });
  const a = await read();
  const pending = op(dates[19], { calories: 2500, calorieRevision: randomUUID() });
  await enqueue(current, pending);
  await enqueue(current, op(dates[19], confirm(pending.payload.calorieRevision)));
  assert.equal(await current.db.syncQueue.count(), 2);
  await disconnect(current);
  await boot(legacy, host);
  assert.equal(await legacy.db.syncQueue.count(), 2);
  assert.equal((await legacy.queue.flushSyncQueue()).syncedCount, 2);
  assert.equal(await current.db.syncQueue.count(), 0);
  const lost = await logs.findOne({ date: dates[19] });
  assert.equal(lost.calorieRevision, undefined);
  assert.equal(lost.caloriesComplete, undefined);
  // A fast offline device still has a confirmation for A before either edit.
  await enqueue(current, op(date, confirm(a.calorieRevision), 60000));
  stage = 'rollback B';
  await legacy.put(path, { calories: 2400 });
  const b = await read();
  assert.equal(b.calories, 2400);
  assert.equal(b.caloriesComplete, true);
  assert.equal(b.confirmedCalories, 2500);
  assert.equal(b.calorieRevision, a.calorieRevision);
  await disconnect(legacy);
  await boot(current, host);
  const mismatch = await current.get(review);
  assert.equal(mismatch.days[18].caloriesComplete, false);
  assert(!mismatch.result.deltaKcal);
  await current.post(decisions, choice(before), 409);
  await disconnect(current);
  stage = 'rollback A again';
  await boot(legacy, host);
  assert.deepEqual(await sync(legacy, [op(date, { calories: 2500 })]), ['applied']);
  await disconnect(legacy);
  await boot(current, host);
  const again = await read();
  for (const key of [
    'calorieRevision',
    'weightRevision',
    'confirmationAt',
    'confirmedCalories',
    'caloriesComplete',
  ])
    assert.deepEqual(again[key], a[key]);
  const stale = await current.get(review);
  assert.equal(stale.days[18].caloriesComplete, true);
  assert.equal(stale.result.proposedKcal, 2600);
  assert.deepEqual(choice(stale), choice(before));
  await disconnect(current);
  await boot(legacy, host);
  await legacy.put(path, { weightKg: 61 });
  await legacy.put(path, { weightKg: 60 });
  await disconnect(legacy);
  await boot(current, host);
  assert.equal((await read()).weightRevision, a.weightRevision);
  assert.deepEqual(choice(await current.get(review)), choice(before));
  assert.equal((await current.queue.flushSyncQueue()).syncedCount, 1);
  assert((await read()).confirmationAt > a.confirmationAt);
  report('unsafe rollback reproduced stale eligibility unchanged proposal and lost confirmation');

  stage = 'candidate control';
  const previous = await current.get(review);
  await current.put(path, { calories: 2400, weightKg: 61 });
  const changed = await current.put(path, { calories: 2500, weightKg: 60 });
  assert.notEqual(changed.weightRevision, a.weightRevision);
  assert.notEqual(changed.calorieRevision, a.calorieRevision);
  const cleared = await read();
  for (const key of ['caloriesComplete', 'confirmedCalories', 'confirmationAt'])
    assert(!(key in cleared));
  await enqueue(current, op(date, confirm(a.calorieRevision), 90000));
  await current.queue.flushSyncQueue();
  assert.equal((await current.queue.getFailedSyncOperations()).length, 1);
  assert(!(await current.get(review)).result.deltaKcal);
  assert.deepEqual(await sync(current, [op(date, confirm(changed.calorieRevision))]), ['applied']);
  await current.post(decisions, choice(previous), 409);
  assert.equal((await current.get(review)).result.proposedKcal, 2600);
  report('candidate revision rotation stale conflict and fresh confirmation passed');
}

async function permissions(host, input) {
  const snapshot = async () => host.db.collection('settings').findOne({}, { raw: true });
  const initial = await snapshot();
  await disconnect(current);
  stage = 'denied read';
  await boot(current, host, 'noRead');
  await current.get(review, 503);
  await current.get(decisions, 503);
  await disconnect(current);
  stage = 'denied settings serialization';
  await boot(current, host, 'noSettingsWrite');
  await current.put('daily/' + dates[0], { calories: 2100 }, 500);
  assert.deepEqual(await sync(current, [op(dates[0], { calories: 2100 })]), ['conflict']);
  assert.equal((await host.db.collection('dailylogs').findOne({ date: dates[0] })).calories, 2500);
  await disconnect(current);
  stage = 'denied insert';
  await boot(current, host, 'noInsert');
  await current.post(decisions, input, 503);
  await current.put(settings, goal(1, 2450), 500);
  assert.deepEqual(await snapshot(), initial);
  assert.deepEqual(await current.get(decisions), []);
  await disconnect(current);
  await boot(current, host);
  const ledger = current.mongoose.connection.db.collection('nutritiondecisions');
  await assert.rejects(ledger.updateOne({ _id: 'probe' }, { $set: { probe: true } }), { code: 13 });
  await assert.rejects(ledger.deleteOne({ _id: 'probe' }), { code: 13 });
  report('denied reads inserts and ledger mutation checks passed');
}

async function verifyState(goalState, history, assessment) {
  assert.deepEqual(await current.get(settings), goalState);
  await current.get('nutrition/context');
  assert.deepEqual(await current.get(decisions), history);
  if (assessment) assert.deepEqual(await current.get(review), assessment);
  else await current.get(review, 409);
  for (const { revision, outcome, proposedKcal, ...rest } of history) {
    if (outcome === 'manual') continue;
    const receipt = await current.post(decisions, {
      revision,
      outcome,
      proposedKcal,
      confirmed: true,
    });
    assert.deepEqual(receipt, { revision, outcome, proposedKcal, ...rest });
  }
}

async function historyRollback(host, state, history) {
  stage = 'history rollback';
  const writer = patched ? fallback : legacy;
  const date = dates[0];
  const logs = host.db.collection('dailylogs');
  const check = inspect(await dump(host), { ...baseline, nutritiondecisions: 3 }, 30);
  await disconnect(current);
  await boot(writer, host);
  await compare(host.db, check.collections, { ...baseline, nutritiondecisions: 3 });
  await writer.put('daily/' + date, { calories: 2300 });
  assert.equal((await logs.findOne({ date })).confirmedCalories, patched ? undefined : 2500);
  // Old coalescing can combine a newer confirmation and an ordinary metric.
  await enqueue(current, op(dates[20], confirm()));
  await enqueue(writer, op(dates[20], { calories: 2250 }));
  const mixed = await writer.db.syncQueue
    .where('clientId')
    .equals('daily-' + dates[20])
    .toArray();
  assert.equal(mixed.length, patched ? 2 : 1);
  assert(mixed[0].payload.caloriesComplete && mixed.at(-1).payload.calories === 2250);
  await enqueue(writer, op(date, { calories: 2500 }));
  await disconnect(writer);
  await boot(current, host);
  await verifyState(state, history);
  assert.equal((await current.queue.flushSyncQueue()).syncedCount, patched ? 3 : 1);
  const updated = await logs.findOne({ date });
  assert.equal(updated.calories, 2500);
  assert(updated.calorieRevision && !updated.caloriesComplete);
  const failed = await current.queue.getFailedSyncOperations();
  assert.equal(failed.length, patched ? 1 : 2);
  if (patched) assert.equal(failed[0].payload.date, dates[18]);
  else assert(failed.some((item) => item.opId === mixed[0].opId));
  assert.equal((await logs.findOne({ date: dates[20] })).calories, patched ? 2250 : 2500);
  await verifyState(state, history);
  const after = inspect(await dump(host), { ...baseline, nutritiondecisions: 3 }, 30);
  for (const [name, collection] of check.collections) {
    if (name !== 'dailylogs' && name !== 'settings')
      assert.deepEqual(after.collections.get(name), collection);
  }
  report('rollback history and target preserved writer pending replay and failed retention passed');
}

async function qualify() {
  let bytes, state, assessment;
  const history = [];
  async function backup(host) {
    const inventory = { ...baseline, nutritiondecisions: history.length };
    bytes = await dump(host);
    await compare(host.db, inspect(bytes, inventory, 30).collections, inventory);
  }
  await replica('source', async (host) => {
    const first = await upgrade(host);
    if (patched) await fallbackRollback(host, first);
    else await rollback(host, first);
    const next = choice(await current.get(review));
    await permissions(host, next);
    stage = 'dismissal';
    history.unshift(await current.post(decisions, { ...next, outcome: 'dismissed' }));
    assessment = await current.get(review);
    assert(assessment.dismissed);
    state = await current.get(settings);
    assert.equal(state.config.acceptedKcal, 2500);
    await disconnect(current);
    await backup(host);
  });
  for (const label of ['dismissed', 'accepted', 'manual']) {
    await replica(label, async (host) => {
      const inventory = { ...baseline, nutritiondecisions: history.length };
      const check = await restore(host, label, bytes, inventory);
      stage = label + ' restored state';
      await boot(current, host);
      await verifyState(state, history, assessment);
      await check(host.db);
      report(
        label +
          ' restore ' +
          (643 + history.length) +
          ' documents 11 collections 30 indexes BSON and receipts passed',
      );
      if (label === 'dismissed') {
        stage = 'acceptance';
        await current.put('daily/' + dates[0], { weightKg: 60.1 });
        const fresh = await current.get(review);
        assert(!fresh.dismissed);
        assert.equal(fresh.result.proposedKcal, 2600);
        const commands = [];
        const monitor = ({ commandName, command }) => {
          if (command.autocommit === false)
            commands.push([commandName, command.readConcern?.level, command.writeConcern?.w]);
        };
        const client = current.mongoose.connection.getClient();
        client.on('commandStarted', monitor);
        history.unshift(await current.post(decisions, choice(fresh)));
        client.off('commandStarted', monitor);
        assert.equal(commands[0][1], 'snapshot');
        assert.deepEqual(commands.at(-1), ['commitTransaction', undefined, 'majority']);
        state = await current.get(settings);
        assert.equal(state.config.acceptedKcal, 2600);
        assert.equal(state.revision, 2);
        assert.equal(state.lastAdjustmentAt, history[0].decidedAt);
        assessment = await current.get(review);
        assert.equal(assessment.result.reason, 'cooldown');
      } else if (label === 'accepted') {
        stage = 'manual';
        const previous = state;
        state = await current.put(settings, goal(2, 2450));
        assert.equal(state.revision, 3);
        assert.equal(state.config.acceptedKcal, 2450);
        assert(state.resetDate && !state.lastAdjustmentAt);
        const manual = await host.db
          .collection('nutritiondecisions')
          .findOne({ outcome: 'manual' });
        assert.deepEqual(manual.goal, previous);
        assert.deepEqual(manual.nextGoal, state);
        assert.equal(manual.previousSince, previous.effectiveDate);
        const [receipt] = await current.get(decisions);
        assert.equal(receipt.outcome, 'manual');
        history.unshift(receipt);
        assessment = undefined;
      } else await historyRollback(host, state, history);
      await disconnect(current);
      if (label !== 'manual') await backup(host);
    });
  }
}

async function main() {
  assert.equal(process.version, 'v24.24.0');
  assert.equal(process.argv.length, patched ? 4 : 3);
  assert.match(basename(root), /^fittrack-r3c-[a-f0-9-]{36}$/);
  assert(!realpathSync(root).toLowerCase().startsWith(realpathSync(repo).toLowerCase()));
  assert.equal(process.env.MONGOMS_RUNTIME_DOWNLOAD, 'false');
  process.env.JWT_SECRET = secret();
  globalThis.fetch = () => {
    throw Error('disabled');
  };
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  const link = join(root, 'node_modules');
  symlinkSync(join(repo, 'node_modules'), link, 'junction');
  try {
    legacy = await build('legacy', 'aea5c0d51e81a2a3f96a49fd18db7894ecd0e8b6');
    current = await build('current', 'e635ff6c96353c98f8c25021e7c60040c30eac41');
    if (patched) {
      fallback = await build('fallback', 'dc5cdcf7e66db901cb76a9e74b910cdafc457a50');
      assert.deepEqual(paths(fallback), paths(current));
    }
    const old = paths(legacy),
      next = paths(current);
    assert(old.every((p) => next.includes(p)));
    assert.deepEqual(
      next.filter((p) => !old.includes(p)),
      [
        'DailyLog.calorieRevision:String',
        'DailyLog.caloriesComplete:Boolean',
        'DailyLog.confirmationAt:Date',
        'DailyLog.confirmedCalories:Number',
        'DailyLog.weightRevision:String',
        'Settings.nutrition:Mixed',
      ],
    );
    report('schema ' + old.length + ' to ' + next.length + ' paths passed');
    const { getWeekRange, shiftDateIST } = current.shared;
    dates = Array.from({ length: 21 }, (_, i) => shiftDateIST(getWeekRange().weekStart, i - 21));
    await standalone();
    await qualify();
  } finally {
    try {
      for (const build of [legacy, fallback, current])
        if (build) {
          build.db.close();
          await disconnect(build);
        }
    } finally {
      unlinkSync(link);
    }
  }
}

main().catch((error) => {
  const line = error.stack?.match(/nutrition-recovery\.mjs:(\d+)/)?.[1] ?? 0;
  const code = Number.isInteger(error.code) ? error.code : 0;
  report('failed during ' + stage + ' line ' + line + ' code ' + code);
  process.exitCode = 1;
});
