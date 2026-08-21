const URL_REGEX = /https?:\/\/[^\s<>()]+/gi;

const routes = [
	{
		match: (url) =>
			/https?:\/\/(?:vt|vm)\.tiktok\.com\//i.test(url) ||
			/https?:\/\/www\.tiktok\.com\/@[\w.-]+\/video\/\d+/i.test(url),
		command: 'tiktok',
	},
	{
		match: (url) =>
			/https?:\/\/(?:www\.)?instagram\.com\/(?:p|reel)\/[\w-]+/i.test(url),
		command: 'igdl',
	},
	{
		match: (url) =>
			/https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)/i.test(url),
		command: 'ytmp4',
	},
	{
		match: (url) =>
			/https?:\/\/(?:www\.)?mediafire\.com\/(?:file|folder)\//i.test(url),
		command: 'mediafire',
	},
	{
		match: (url) => /https?:\/\/sfile\.co\//i.test(url),
		command: 'sfile',
	},
	{
		match: (url) => /^https?:\/\/dl\.dafont\.com\/dl\/\?f=/i.test(url),
		command: 'dafont',
	},
];

let handler = async () => {};

handler.all = async function (m, { conn }) {
	try {
		if (!m?.text) return;

		if (m.isCommand) return;

		if (!m.chat) return;

		const chat = global.db.data.chats[m.chat];

		if (!chat?.autodownload) return;

		const matches = m.text.match(URL_REGEX);

		if (!matches?.length) return;

		const url = matches[0].replace(/[),.!?]+$/, '');

		const route = routes.find((item) => item.match(url));

		if (!route) return;

		if (m.autoDownloadProcessed) return;

		m.autoDownloadProcessed = true;

		console.log(
			`[AUTO-DOWNLOAD] ${route.command} -> ${url}`
		);

		await m.react('🔁').catch(() => {});

		const commandHandler = global.plugins?.[
			Object.keys(global.plugins).find((key) => {
				const plugin = global.plugins[key];

				if (!plugin?.command) return false;

				const command = plugin.command;

				if (command instanceof RegExp) {
					return command.test(route.command);
				}

				return false;
			})
		];

		if (!commandHandler) {
			throw new Error(
				`plugin downloader "${route.command}" tidak ditemukan`
			);
		}

		if (commandHandler.command instanceof RegExp) {
			commandHandler.command.lastIndex = 0;
		}

		await commandHandler.call(conn, m, {
			conn,
			text: url,
			args: [url],
			command: route.command,
			usedPrefix: '',
			isOwner: false,
			isAdmin: false,
			isBotAdmin: false,
			isPrems:
				global.db.data.users[m.sender]?.premiumTime > 0,
		});

		// berhasil
		await m.react('✅').catch(() => {});
	} catch (error) {
		console.error(
			'[AUTO-DOWNLOAD ERROR]',
			error
		);

		await m.react('❌').catch(() => {});


		await m
			.reply('gagal memproses link tersebut.')
			.catch(() => {});
	}
};

handler.help = [
	'enable autodownload',
	'disable autodownload',
];

handler.tags = ['downloader'];

handler.command = /^$/;

export default handler;