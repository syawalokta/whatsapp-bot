import { MongoClient } from 'mongodb';

const DEFAULT_DATA = () => ({
	users: {},
	chats: {},
	stats: {},
	msgs: {},
	sticker: {},
	settings: {},
});

let client = null;
let database = null;
let trackedData = null;
let dirty = false;

const COLLECTIONS = ['users', 'chats', 'stats', 'msgs', 'sticker', 'settings'];

function track(value, onChange, cache = new WeakMap()) {
	if (!value || typeof value !== 'object') return value;
	if (cache.has(value)) return cache.get(value);

	const proxy = new Proxy(value, {
		get(target, prop, receiver) {
			const result = Reflect.get(target, prop, receiver);
			if (result && typeof result === 'object') return track(result, onChange, cache);
			return result;
		},
		set(target, prop, value, receiver) {
			const result = Reflect.set(target, prop, value, receiver);
			onChange();
			return result;
		},
		deleteProperty(target, prop) {
			const result = Reflect.deleteProperty(target, prop);
			onChange();
			return result;
		},
	});

	cache.set(value, proxy);
	return proxy;
}

function serializeDocument(id, value) {
	return { _id: id, ...value };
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

async function saveCollection(name, data) {
	const collection = database.collection(name);
	const entries = Object.entries(data || {});
	const ids = entries.map(([id]) => id);

	if (ids.length) {
		await collection.deleteMany({ _id: { $nin: ids } });
	} else {
		await collection.deleteMany({});
	}

	if (!entries.length) return;

	await collection.bulkWrite(
		entries.map(([id, value]) => ({
			replaceOne: {
				filter: { _id: id },
				replacement: serializeDocument(id, value),
				upsert: true,
			},
		})),
		{ ordered: false }
	);
}

export async function connectMongo(uri, dbName = 'whatsapp_bot') {
	if (!uri) throw new Error('MONGODB_URI belum diatur.');

	if (!client) {
		client = new MongoClient(uri, {
			maxPoolSize: 10,
			serverSelectionTimeoutMS: 10000,
		});
		await client.connect();
	}

	database = client.db(dbName);

	const data = DEFAULT_DATA();
	for (const name of COLLECTIONS) data[name] = await loadCollection(name);

	dirty = false;
	trackedData = track(data, () => {
		dirty = true;
	});

	console.log(`✅ MongoDB connected: ${database.databaseName}`);
	return trackedData;
}

export async function saveMongo(force = false) {
	if (!database || !trackedData) return;
	if (!dirty && !force) return;

	for (const name of COLLECTIONS) {
		await saveCollection(name, trackedData[name]);
	}

	dirty = false;
}

export async function closeMongo() {
	try {
		if (database && trackedData) await saveMongo(true);
		if (client) await client.close();
	} finally {
		client = null;
		database = null;
		trackedData = null;
	}
}
