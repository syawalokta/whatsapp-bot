import { Mutex } from 'async-mutex';
import { BufferJSON, initAuthCreds, proto } from 'baileys';
import fs from 'fs';
import path from 'path';

export default async (database, folder = './sessions') => {
	if (!database) {
		throw new Error('Database MongoDB belum terhubung untuk Auth State.');
	}

	const mutex = new Mutex();
	const ALLOWED_KEYS = new Set(['pre-key', 'session', 'sender-key', 'app-state-sync-key', 'app-state-sync-version']);

	const credsCol = database.collection('auth_creds');
	const keysCol = database.collection('auth_keys');

	// Create index on category and keyId if not exists
	await keysCol.createIndex({ category: 1, keyId: 1 }).catch(() => {});

	// Auto-migration from sessions/auth.db (better-sqlite3) if MongoDB auth is empty
	const existingCreds = await credsCol.findOne({ _id: 'creds' });
	if (!existingCreds) {
		const sqliteFile = path.resolve(`${folder}/auth.db`);
		if (fs.existsSync(sqliteFile)) {
			try {
				const Database = (await import('better-sqlite3')).default;
				const sqlite = new Database(sqliteFile, { readonly: true });

				const credsRow = sqlite.prepare('SELECT data, updated_at FROM creds WHERE id=1').get();
				if (credsRow && credsRow.data) {
					console.log('🔄 Memulai migrasi Auth State dari SQLite ke MongoDB...');
					await credsCol.replaceOne(
						{ _id: 'creds' },
						{
							_id: 'creds',
							data: credsRow.data,
							updated_at: credsRow.updated_at || Date.now(),
						},
						{ upsert: true }
					);

					const keysRows = sqlite.prepare('SELECT category, id, data, updated_at FROM keys').all();
					if (keysRows && keysRows.length) {
						const bulkOps = keysRows.map((row) => ({
							replaceOne: {
								filter: { _id: `${row.category}-${row.id}` },
								replacement: {
									_id: `${row.category}-${row.id}`,
									category: row.category,
									keyId: row.id,
									data: row.data,
									updated_at: row.updated_at || Date.now(),
								},
								upsert: true,
							},
						}));

						// Batch bulk writes
						const chunkSize = 500;
						for (let i = 0; i < bulkOps.length; i += chunkSize) {
							await keysCol.bulkWrite(bulkOps.slice(i, i + chunkSize), { ordered: false });
						}
						console.log(`✅ Berhasil migrasi Auth State: 1 credentials dan ${keysRows.length} keys ke MongoDB!`);
					}
				}
				sqlite.close();
			} catch (err) {
				console.error('[AUTH MIGRATION ERROR]', err);
			}
		}
	}

	const readCreds = async () =>
		mutex.runExclusive(async () => {
			const doc = await credsCol.findOne({ _id: 'creds' });
			return doc ? JSON.parse(doc.data, BufferJSON.reviver) : null;
		});

	const writeCreds = async (creds) =>
		mutex.runExclusive(async () => {
			await credsCol.replaceOne(
				{ _id: 'creds' },
				{
					_id: 'creds',
					data: JSON.stringify(creds, BufferJSON.replacer),
					updated_at: Date.now(),
				},
				{ upsert: true }
			);
		});

	const creds = (await readCreds()) || initAuthCreds();

	return {
		state: {
			creds,
			keys: {
				get: async (type, ids) => {
					const result = {};
					if (!ids || !ids.length) return result;

					const docIds = ids.map((id) => `${type}-${id}`);
					const docs = await keysCol.find({ _id: { $in: docIds } }).toArray();

					for (const doc of docs) {
						if (!doc.data) continue;
						try {
							let value = JSON.parse(doc.data, BufferJSON.reviver);
							if (type === 'app-state-sync-key') {
								value = proto.Message.AppStateSyncKeyData.fromObject(value);
							}
							result[doc.keyId] = value;
						} catch (e) {
							console.error(`[AUTH] Error parsing key ${doc._id}:`, e);
						}
					}

					return result;
				},

				set: async (data) => {
					const bulkOps = [];
					for (const category in data) {
						if (!ALLOWED_KEYS.has(category)) continue;

						for (const id in data[category]) {
							const value = data[category][id];
							const docId = `${category}-${id}`;

							if (value) {
								bulkOps.push({
									replaceOne: {
										filter: { _id: docId },
										replacement: {
											_id: docId,
											category,
											keyId: id,
											data: JSON.stringify(value, BufferJSON.replacer),
											updated_at: Date.now(),
										},
										upsert: true,
									},
								});
							} else {
								bulkOps.push({
									deleteOne: {
										filter: { _id: docId },
									},
								});
							}
						}
					}

					if (bulkOps.length) {
						await keysCol.bulkWrite(bulkOps, { ordered: false });
					}
				},
			},
		},

		saveCreds: async () => {
			await writeCreds(creds);
		},
	};
};
