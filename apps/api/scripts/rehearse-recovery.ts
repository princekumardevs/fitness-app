import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb, mongoose } from '../src/db.js';
import { Exercise, PlanDay } from '../src/models/index.js';
import '../src/models/Measurement.js';
import { initializePlan } from '../src/seed/seedPlan.js';
import { purgeSoftDeletedRecords } from '../src/services/purgeService.js';

const { EJSON } = mongoose.mongo.BSON;
const fixture: Record<string, { collection: string; records: Record<string, unknown>[] }> =
  JSON.parse(readFileSync(new URL('../src/__tests__/mongoose8.json', import.meta.url), 'utf8'));

async function populate() {
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  assert.deepEqual(Object.keys(mongoose.models).sort(), Object.keys(fixture).sort());
  const db = mongoose.connection.db!;
  for (const { collection, records } of Object.values(fixture)) {
    const rows = records.map((record) => EJSON.deserialize(record));
    // Keep the tombstones inside the retention window.
    for (const row of rows) if (row.deletedAt) row.deletedAt = new Date();
    await db.collection(collection).insertMany(rows);
  }
  await Exercise.create({
    slug: 'custom-row',
    name: 'Custom row',
    primaryMuscle: 'back',
    type: 'load',
    increment: 1,
  });
  await PlanDay.updateOne(
    { key: 'D1' },
    {
      $push: {
        items: {
          $each: [{ exercise: 'custom-row', sets: 4, repMin: 6, repMax: 9, restSec: 75 }],
          $position: 0,
        },
      },
    },
  );
  const day = await PlanDay.findOne({ key: 'D1' }).lean();
  assert.deepEqual(
    day?.items.map((item) => item.exercise),
    ['custom-row', 'incline-db-press'],
  );
  await db.createCollection('empty_extra');
}

async function inventory(db: mongoose.mongo.Db) {
  const collections = await db.listCollections({}, { nameOnly: false }).toArray();
  return Promise.all(
    collections
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(async ({ name, type, options }) => {
        assert.equal(type, 'collection');
        const collection = db.collection(name);
        const indexes = (await collection.listIndexes().toArray()).sort((a, b) =>
          a.name!.localeCompare(b.name!),
        );
        const documents = await collection.find({}, { raw: true }).sort({ _id: 1 }).toArray();
        assert.equal(documents.length, await collection.countDocuments());
        return {
          name,
          options,
          indexes: indexes.map((index) => EJSON.stringify(index, { relaxed: false })),
          rows: documents.map((doc) => {
            assert(Buffer.isBuffer(doc));
            return doc.toString('hex');
          }),
        };
      }),
  );
}

async function checksums(path: string) {
  const files = await readdir(path, { recursive: true, withFileTypes: true });
  const hashes: Record<string, string> = {};
  for (const file of files) {
    if (file.isDirectory()) continue;
    assert(file.isFile());
    const full = join(file.parentPath, file.name);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(full)) hash.update(chunk);
    hashes[full.slice(path.length)] = hash.digest('hex');
  }
  return hashes;
}

async function rehearse() {
  const root = await mkdtemp(join(tmpdir(), 'fittrack-recovery-'));
  const source = join(root, 'source'),
    backup = join(root, 'backup'),
    target = join(root, 'target');
  const start = (dbPath: string) =>
    MongoMemoryServer.create({
      instance: { dbPath, ip: '127.0.0.1', storageEngine: 'wiredTiger' },
    });
  let server: MongoMemoryServer | undefined;
  try {
    await mkdir(source);
    server = await start(source);
    await connectDb(server.getUri('fittrack_fixture'));
    await populate();
    const before = await inventory(mongoose.connection.db!);
    assert.equal(before.flatMap((c) => c.indexes).length, 30);
    assert.equal(before.length, Object.keys(fixture).length + 1);
    // Windows may terminate standalone mongod immediately on stop. Flush all writes first.
    await mongoose.connection.db!.admin().command({ fsync: 1 });
    await disconnectDb();
    assert(await server.stop({ doCleanup: false }));
    const started = Date.now();
    const hashes = await checksums(source);
    await cp(source, backup, { recursive: true });
    assert.deepEqual(await checksums(backup), hashes);
    await cp(backup, target, { recursive: true });
    assert.deepEqual(await checksums(target), hashes);
    server = await start(target);
    const uri = server.getUri('fittrack_fixture');
    // Verify before Mongoose can recreate missing collections or indexes.
    const client = await mongoose.mongo.MongoClient.connect(uri);
    try {
      const restored = await inventory(client.db());

      assert.deepEqual(restored, before);
    } finally {
      await client.close();
    }
    console.log('Verified cold restore', {
      ms: Date.now() - started,
      collections: before.length,
      indexes: before.flatMap((c) => c.indexes).length,
      documents: before.flatMap((c) => c.rows).length,
    });
    let first: typeof before | undefined;
    for (let boot = 1; boot <= 2; boot++) {
      await connectDb(uri);
      await initializePlan();
      assert.deepEqual(await purgeSoftDeletedRecords(), { purgedSessions: 0, purgedSets: 0 });
      const after = await inventory(mongoose.connection.db!);
      assert.equal(after.length, before.length);
      for (const [i, original] of before.entries()) {
        const current = after[i]!;
        const count =
          original.name === 'exercises'
            ? 32
            : original.name === 'plandays'
              ? 7
              : original.rows.length;
        assert.equal(current.rows.length, count);
        assert.deepEqual(
          { ...current, rows: current.rows.filter((row) => original.rows.includes(row)) },
          original,
        );
      }
      if (first) assert.deepEqual(after, first);
      first = after;
      await disconnectDb();
    }
    console.log('Both startup data passes verified');
  } finally {
    await disconnectDb();
    await server?.stop();
    await rm(root, { recursive: true, force: true });
  }
}

rehearse().catch((error: unknown) => {
  console.error(
    'Recovery rehearsal failed',
    error instanceof assert.AssertionError
      ? error.stack
          ?.split('\n')
          .filter((line) => line.includes('rehearse') || line.includes('recovery'))
      : 'details withheld',
  );
  process.exitCode = 1;
});
