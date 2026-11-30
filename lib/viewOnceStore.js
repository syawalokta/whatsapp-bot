import { getMongoDb } from './mongodb.js';
import { downloadContentFromMessage } from 'baileys';

if (!global.viewOnceMedia) global.viewOnceMedia = new Map();

export function unwrap(msg) {
	let m = msg;
	let guard = 0;
	while (m && guard++ < 8) {
		if (m.ephemeralMessage?.message) m = m.ephemeralMessage.message;
		else if (m.viewOnceMessage?.message) m = m.viewOnceMessage.message;
		else if (m.viewOnceMessageV2?.message) m = m.viewOnceMessageV2.message;
		else if (m.viewOnceMessageV2Extension?.message) m = m.viewOnceMessageV2Extension.message;
		else if (m.documentWithCaptionMessage?.message) m = m.documentWithCaptionMessage.message;
		else break;
	}
	return m;
}

export function isViewOnce(rawMsg) {
	let cur = rawMsg;
	let guard = 0;
	while (cur && guard++ < 8) {
		if (cur.viewOnceMessage || cur.viewOnceMessageV2 || cur.viewOnceMessageV2Extension) return true;
		if (cur.imageMessage?.viewOnce || cur.videoMessage?.viewOnce || cur.audioMessage?.viewOnce) return true;
		if (cur.ephemeralMessage?.message) cur = cur.ephemeralMessage.message;
		else if (cur.documentWithCaptionMessage?.message) cur = cur.documentWithCaptionMessage.message;
		else break;
	}
	return false;
}

export function extractViewOnceMedia(msg) {
	if (!msg?.message) return null;
	const rawMsg = msg.message;
	if (!isViewOnce(rawMsg)) return null;

	const inner = unwrap(rawMsg);
	if (!inner) return null;

	for (const type of ['imageMessage', 'videoMessage', 'audioMessage']) {
		if (inner[type]) {
			return {
				mediaType: type,
				mediaContent: inner[type],
			};
		}
	}
	return null;
}

export async function saveViewOnce(msg) {
	try {
		if (!msg?.key?.id || !msg?.message) return;
		const extracted = extractViewOnceMedia(msg);
		if (!extracted) return;

		const { mediaType, mediaContent } = extracted;
		const id = msg.key.id;
		const chat = msg.key.remoteJid;
		const sender = msg.key.participant || msg.key.remoteJid;

		console.log(`[ViewOnce] Detecting view-once ${id} (${mediaType}) from ${sender} in ${chat}...`);

		// Download media buffer
		let buffer = null;
		try {
			const type = mediaType.replace(/message/i, '').toLowerCase();
			const stream = await downloadContentFromMessage(mediaContent, type);
			const chunks = [];
			for await (const chunk of stream) chunks.push(chunk);
			buffer = Buffer.concat(chunks);
		} catch (e) {
			console.error('[ViewOnce Download Error]', e?.message || e);
		}

		if (!buffer || buffer.length === 0) {
			console.error('[ViewOnce] Buffer is empty for', id);
			return;
		}

		// Save to memory cache
		global.viewOnceMedia.set(id, {
			buffer,
			mediaType,
			mimetype: mediaContent.mimetype || '',
			caption: mediaContent.caption || '',
			ptt: !!mediaContent.ptt,
			chat,
			sender,
			createdAt: Date.now(),
		});

		// Save to MongoDB collection viewonce_cache
		const db = getMongoDb();
		if (db) {
			const col = db.collection('viewonce_cache');
			col.createIndex({ createdAt: 1 }, { expireAfterSeconds: 259200 }).catch(() => {});
			col.createIndex({ chat: 1, createdAt: -1 }).catch(() => {});

			await col.replaceOne(
				{ _id: id },
				{
					_id: id,
					chat,
					sender,
					mediaType,
					mimetype: mediaContent.mimetype || '',
					caption: mediaContent.caption || '',
					ptt: !!mediaContent.ptt,
					bufferBase64: buffer.toString('base64'),
					createdAt: new Date(),
				},
				{ upsert: true }
			);
		}

		console.log(`✅ [ViewOnce] Successfully saved & downloaded view-once ${id} (${(buffer.length / 1024).toFixed(1)} KB)!`);
	} catch (err) {
		console.error('[saveViewOnce Error]', err);
	}
}

export async function getViewOnce(id, chat) {
	// 1. Cek memory by ID
	if (id && global.viewOnceMedia && global.viewOnceMedia.has(id)) {
		return global.viewOnceMedia.get(id);
	}

	// 2. Cek MongoDB by ID
	const db = getMongoDb();
	if (db && id) {
		const doc = await db.collection('viewonce_cache').findOne({ _id: id });
		if (doc && doc.bufferBase64) {
			return {
				buffer: Buffer.from(doc.bufferBase64, 'base64'),
				mediaType: doc.mediaType,
				mimetype: doc.mimetype,
				caption: doc.caption,
				ptt: doc.ptt,
			};
		}
	}

	// 3. Fallback: Cari pesan view-once terbaru di chat ini jika ID tidak cocok / tidak di-reply
	if (chat) {
		// Memory
		if (global.viewOnceMedia) {
			const inMemory = Array.from(global.viewOnceMedia.values())
				.filter((v) => v.chat === chat)
				.sort((a, b) => b.createdAt - a.createdAt)[0];
			if (inMemory && inMemory.buffer) return inMemory;
		}

		// MongoDB
		if (db) {
			const doc = await db
				.collection('viewonce_cache')
				.find({ chat })
				.sort({ createdAt: -1 })
				.limit(1)
				.next();
			if (doc && doc.bufferBase64) {
				return {
					buffer: Buffer.from(doc.bufferBase64, 'base64'),
					mediaType: doc.mediaType,
					mimetype: doc.mimetype,
					caption: doc.caption,
					ptt: doc.ptt,
				};
			}
		}
	}

	return null;
}
