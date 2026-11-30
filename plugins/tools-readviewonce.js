import { downloadContentFromMessage, generateWAMessageFromContent } from 'baileys';
import { getViewOnce, unwrap } from '../lib/viewOnceStore.js';

function getMediaEntry(msg) {
	const inner = unwrap(msg);
	if (!inner) return null;
	const mediaType = ['imageMessage', 'videoMessage', 'audioMessage'].find((t) => inner[t]);
	if (!mediaType) return null;
	const mediaObj = inner[mediaType];
	return {
		inner,
		mediaType,
		mediaObj,
		hasMediaPayload: Boolean(mediaObj?.url && mediaObj?.mediaKey?.length > 0),
	};
}

function getQuotedViewOnce(m) {
	const rawMsg = m.message || {};
	const ctx =
		rawMsg?.extendedTextMessage?.contextInfo ??
		rawMsg?.imageMessage?.contextInfo ??
		rawMsg?.videoMessage?.contextInfo ??
		rawMsg?.audioMessage?.contextInfo ??
		m.msg?.contextInfo ??
		null;

	const quoted = ctx?.quotedMessage || m.quoted?.message || m.quoted;
	if (!quoted) return null;
	return getMediaEntry(quoted);
}

async function streamToBuffer(stream) {
	const chunks = [];
	for await (const chunk of stream) chunks.push(chunk);
	return Buffer.concat(chunks);
}

async function sendUnwrappedMedia(conn, chat, buffer, mediaType, mediaObj, quoted) {
	const quote = { quoted };
	const caption = mediaObj?.caption ? `*Caption:* ${mediaObj.caption}` : '';
	if (/video/i.test(mediaType)) {
		return conn.sendMessage(chat, { video: buffer, caption, mimetype: mediaObj?.mimetype || 'video/mp4' }, quote);
	}
	if (/audio/i.test(mediaType)) {
		return conn.sendMessage(
			chat,
			{ audio: buffer, mimetype: mediaObj?.mimetype || 'audio/ogg; codecs=opus', ptt: Boolean(mediaObj?.ptt) },
			quote
		);
	}
	return conn.sendMessage(chat, { image: buffer, caption }, quote);
}

let handler = async (m, { conn }) => {
	const targetId = m.quoted?.id || m.msg?.contextInfo?.stanzaId;

	// 1. Cek original message di msgStore jika punya URL & mediaKey lengkap
	const origMsg = targetId ? global.msgStore?.get(targetId) : null;
	if (origMsg?.message) {
		const origEntry = getMediaEntry(origMsg.message);
		if (origEntry?.hasMediaPayload) {
			try {
				await conn.copyNForward(m.chat, origMsg, false, { readViewOnce: true });
				return;
			} catch (err) {
				console.error('[RVO Relay Store Error]', err?.message || err);
			}
		}
	}

	// 2. Cek quoted view-once langsung
	const found = getQuotedViewOnce(m);
	if (found) {
		const { mediaType, mediaObj, hasMediaPayload } = found;
		if (hasMediaPayload) {
			try {
				const mediaClone = { ...mediaObj };
				delete mediaClone.viewOnce;
				if (mediaClone.contextInfo) {
					mediaClone.contextInfo = { ...mediaClone.contextInfo };
					delete mediaClone.contextInfo.isForwarded;
				}
				const relayWAMsg = generateWAMessageFromContent(
					m.chat,
					{ [mediaType]: mediaClone },
					{ userJid: conn.user.jid, quoted: m }
				);
				await conn.relayMessage(m.chat, relayWAMsg.message, { messageId: relayWAMsg.key.id });
				return;
			} catch (err) {
				console.error('[RVO Relay Quoted Error]', err?.message || err);
			}

			try {
				const kind = mediaType.replace(/message/i, '').toLowerCase();
				const stream = await downloadContentFromMessage(mediaObj, kind, {});
				const buffer = await streamToBuffer(stream);
				if (buffer?.length > 0) {
					return await sendUnwrappedMedia(conn, m.chat, buffer, mediaType, mediaObj, m);
				}
			} catch (err) {
				console.error('[RVO Direct Download Error]', err?.message || err);
			}
		}
	}

	// 3. Fallback ke cache MongoDB / memory viewOnceStore
	const cached = await getViewOnce(targetId, m.chat);
	if (cached?.buffer?.length > 0) {
		return await sendUnwrappedMedia(conn, m.chat, cached.buffer, cached.mediaType, cached, m);
	}

	if (found) {
		return m.reply(
			'⚠️ Pesan View-Once terdeteksi, namun WhatsApp tidak menyertakan file/kunci dekripsi media (`mediaKey`) ke perangkat tertaut web, sehingga media tidak dapat dibuka.'
		);
	}

	return m.reply('Reply pesan foto/video/VN sekali-lihat yang ingin dibuka dengan *.rvo*.');
};

handler.help = ['rvo', 'viewonce', 'readviewonce'];
handler.tags = ['tools'];
handler.command = /^(rvo|viewonce|readviewonce|read)$/i;
handler.register = true;

export default handler;
