import { MongoClient } from 'mongodb';

const COLLECTIONS = ['users', 'chats', 'stats', 'msgs', 'sticker', 'settings', 'confess'];

const DEFAULT_DATA = () => ({
	users: {},
	chats: {},
	stats: {},
	msgs: {},
	sticker: {},
	settings: {},
	confess: {},
});

let client = null;
let database = null;
let trackedData = null;

const dirtyEntries = new Map();
const deletedEntries = new Map();

for (const name of COLLECTIONS) {
	dirtyEntries.set(name, new Set());
	deletedEntries.set(name, new Set());
}

function markDirty(col, docId) {
	if (!col || !docId) return;
	const dirties = dirtyEntries.get(col);
	const deleteds = deletedEntries.get(col);
	if (deleteds) deleteds.delete(docId);
	if (dirties) dirties.add(docId);
}

function markDeleted(col, docId) {
	if (!col || !docId) return;
	const dirties = dirtyEntries.get(col);
	const deleteds = deletedEntries.get(col);
	if (dirties) dirties.delete(docId);
	if (deleteds) deleteds.add(docId);
}

function track(rootData) {
	const cache = new WeakMap();

	function wrap(obj, col, docId) {
		if (!obj || typeof obj !== 'object') return obj;
		if (cache.has(obj)) return cache.get(obj);

		const proxy = new Proxy(obj, {
			get(target, prop, receiver) {
				const val = Reflect.get(target, prop, receiver);
				if (val && typeof val === 'object') {
					const nextCol = col || (rootData[prop] === val ? prop : null);
					const nextDocId = col ? docId || prop : null;
					return wrap(val, nextCol, nextDocId);
				}
				return val;
			},
			set(target, prop, value, receiver) {
				const res = Reflect.set(target, prop, value, receiver);
				const targetCol = col || (rootData[prop] === target ? prop : null);
				const targetDocId = col ? docId || prop : null;
				if (targetCol && targetDocId) {
					markDirty(targetCol, targetDocId);
				}
				return res;
			},
			deleteProperty(target, prop) {
				const targetCol = col;
				const targetDocId = docId || prop;
				if (targetCol && targetDocId && !docId) {
					markDeleted(targetCol, targetDocId);
				} else if (targetCol && targetDocId) {
					markDirty(targetCol, targetDocId);
				}
				return Reflect.deleteProperty(target, prop);
			},
		});

		cache.set(obj, proxy);
		return proxy;
	}

	return wrap(rootData, null, null);
}

async function loadCollection(name) {
	const docs = await database.collection(name).find({}).toArray();
	const result = {};

	for (const doc of docs) {
		const { _id, ...data } = doc;
		result[_id] = data;
	}

	return result;
}

export function getMongoDb() {
	return database;
}

export async function connectMongo(uri, dbName = 'whatsapp_bot') {
	if (!uri) throw new Error('MONGODB_URI belum diatur.');

	if (!client) {
		client = new MongoClient(uri, {
			maxPoolSize: 20,
			serverSelectionTimeoutMS: 15000,
			connectTimeoutMS: 15000,
		});
		await client.connect();
	}

	database = client.db(dbName);

	const data = DEFAULT_DATA();
	for (const name of COLLECTIONS) {
		data[name] = await loadCollection(name);
	}

	for (const name of COLLECTIONS) {
		dirtyEntries.get(name)?.clear();
		deletedEntries.get(name)?.clear();
	}

	trackedData = track(data);

	console.log(`✅ MongoDB connected: ${database.databaseName}`);
	return trackedData;
}

export async function saveMongo(force = false) {
	if (!database || !trackedData) return;

	for (const name of COLLECTIONS) {
		const collection = database.collection(name);
		const toDelete = deletedEntries.get(name);
		const toUpdate = dirtyEntries.get(name);

		// Handle deletions
		if (toDelete && toDelete.size > 0) {
			const deleteIds = Array.from(toDelete);
			toDelete.clear();
			try {
				await collection.deleteMany({ _id: { $in: deleteIds } });
			} catch (e) {
				console.error(`[DB] Error deleting documents in ${name}:`, e);
			}
		}

		// Handle updates
		if (force) {
			const entries = Object.entries(trackedData[name] || {});
			if (entries.length) {
				const ops = entries.map(([id, value]) => ({
					replaceOne: {
						filter: { _id: id },
						replacement: { _id: id, ...value },
						upsert: true,
					},
				}));
				try {
					await collection.bulkWrite(ops, { ordered: false });
				} catch (e) {
					console.error(`[DB] Error force saving ${name}:`, e);
				}
			}
			if (toUpdate) toUpdate.clear();
		} else if (toUpdate && toUpdate.size > 0) {
			const updateIds = Array.from(toUpdate);
			toUpdate.clear();

			const ops = [];
			for (const id of updateIds) {
				const value = trackedData[name]?.[id];
				if (value !== undefined) {
					ops.push({
						replaceOne: {
							filter: { _id: id },
							replacement: { _id: id, ...value },
							upsert: true,
						},
					});
				}
			}

			if (ops.length) {
				try {
					await collection.bulkWrite(ops, { ordered: false });
				} catch (e) {
					console.error(`[DB] Error updating documents in ${name}:`, e);
				}
			}
		}
	}
}

export async function closeMongo() {
	try {
		if (database && trackedData) {
			await saveMongo(true);
		}
		if (client) {
			await client.close();
		}
	} finally {
		client = null;
		database = null;
		trackedData = null;
	}
}
