import { watchFile, unwatchFile } from 'fs';
import chalk from 'chalk';
import { fileURLToPath } from 'url';

global.pairingNumber = 6283176340970;
global.owner = [
	['6283176340970', 'bot', true],
	['6285861543976', 'okto', true],
];

global.namebot = 'okto';
global.author = 'okto';
global.source = 'http,://topinz.app';
global.antiDeleteLogGroup = '9647705931084-1570870960@g.us';

global.wait = 'Loading...';
global.eror = 'Terjadi Kesalahan...';

global.betabotz = {
	baseUrl: 'https://api.betabotz.eu.org/api',
	apiKey: 'oktoslebew',
};

global.pakasir = {
	slug: '',
	apikey: '',
	expired: 30, //1 = 1menit. 30 = 30menit
};

global.stickpack = 'created by';
global.stickauth = namebot;

global.multiplier = 38; // The higher, The harder levelup

let file = fileURLToPath(import.meta.url);
watchFile(file, () => {
	unwatchFile(file);
	console.log(chalk.redBright("Update 'config.js'"));
	import(`${file}?update=${Date.now()}`);
});
