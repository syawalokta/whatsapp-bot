let handler = async (m, { text, usedPrefix, command, conn }) => {
	try {
		const input = m.quoted ? m.quoted.text : text;

		const regex =
			/(https?:\/\/(?:www\.)?instagram\.com\/(?:p|reel|reels)\/[a-zA-Z0-9_-]+\/?)/i;

		const parseUrl = input?.match(regex)?.[0];

		if (!parseUrl) {
			throw (
				`# cara penggunaan\n\n` +
				`> masukkan url instagram untuk mengunduh konten\n\n` +
				`# contoh penggunaan\n` +
				`> *${usedPrefix + command} https://www.instagram.com/p/xxxxx/*`
			);
		}

		const result = await igdl(parseUrl);

		if (!result?.length) {
			throw new Error('media instagram tidak ditemukan.');
		}

		for (const media of result) {
			if (!media?._url) continue;

			await conn.sendFile(
				m.chat,
				media._url,
				'',
				'',
				m
			);
		}
	} catch (err) {
		console.error(
			'instagram error:',
			err?.message || err
		);

		await m.reply(
			err?.message ||
				'ada error waktu ambil media instagram-nya~'
		);
	}
};

handler.help = ['igdl'];
handler.tags = ['downloader'];
handler.command = /^(igdl|instagdramdl)$/i;
handler.limit = true;

export default handler;

/**
 * instagram downloader
 * provider: betabotz
 */
async function igdl(url) {
	if (!global.betabotz?.baseUrl) {
		throw new Error(
			'konfigurasi betabotz belum diatur.'
		);
	}

	if (!global.betabotz?.apiKey) {
		throw new Error(
			'apikey betabotz belum diatur.'
		);
	}

	const endpoint =
		`${global.betabotz.baseUrl}/download/igdowloader` +
		`?apikey=${encodeURIComponent(global.betabotz.apiKey)}` +
		`&url=${encodeURIComponent(url)}`;

	const response = await fetch(endpoint);

	if (!response.ok) {
		throw new Error(
			`betabotz api error: ${response.status}`
		);
	}

	const json = await response.json();

	if (!json?.status) {
		throw new Error(
			json?.message || 'gagal mengambil media instagram.'
		);
	}

	if (!Array.isArray(json.message)) {
		throw new Error(
			'response api betabotz tidak valid.'
		);
	}

	return json.message;
}