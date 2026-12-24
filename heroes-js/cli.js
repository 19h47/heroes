#!/usr/bin/env node
// HEROES in a terminal: `node heroes-js/cli.js`. It loads the scripts of index.html but js/app.js, and is to the
// terminal what js/app.js is to the page around H.createProgram (js/program.js): it paints the 80×25 screen with
// ANSI escapes, reads the keys from stdin in raw mode, and writes the printer and the files to the current directory.
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const context = { window: {}, console, structuredClone };
context.window = context;
vm.createContext(context);
const index = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
[...index.matchAll(/<script src="([^"]+)"/g)]
	.map(([, src]) => src)
	.filter((src) => src !== 'js/app.js')
	.forEach((src) => vm.runInContext(fs.readFileSync(path.join(__dirname, src), 'utf8'), context, { filename: src }));
const H = context.Heroes;

const { stdin, stdout } = process;
if (!stdin.isTTY || !stdout.isTTY) {
	console.error('HEROES needs a terminal.');
	process.exit(1);
}

// The settings, the data set slots and the colours, as js/app.js keeps them in localStorage.
const STORE = path.join(os.homedir(), '.heroes.json');
const stored = (() => {
	try {
		return JSON.parse(fs.readFileSync(STORE, 'utf8'));
	} catch {
		return {};
	}
})();
const save = (key, value) => {
	stored[key] = value;
	try {
		fs.writeFileSync(STORE, JSON.stringify(stored));
	} catch {
		// The home directory can be read-only; settings then last for the session.
	}
};

// ------------------------------------------------------------ Screen

const COLS = 80;
const ROWS = 25;
const FRAME = 1000 / 60;
// Without 24-bit colour the terminal's own 16 colours stand in for the CGA ones, whose numbers swap blue and red,
// cyan and brown with the ANSI order.
const TRUECOLOR = /truecolor|24bit/.test(process.env.COLORTERM ?? '');
const ANSI = [0, 4, 2, 6, 1, 5, 3, 7];
const rgb = (hex) => [...hex.slice(1)].map((digit) => parseInt(digit + digit, 16)).join(';');
const sgr = (attr) => {
	const fg = attr & 15;
	const bg = (attr >> 4) & 7;
	if (TRUECOLOR) return `\x1b[38;2;${rgb(H.PALETTE[fg])};48;2;${rgb(H.PALETTE[bg])}m`;
	return `\x1b[${fg < 8 ? 30 + ANSI[fg] : 90 + ANSI[fg - 8]};${40 + ANSI[bg]}m`;
};

const screenLine = (line) => {
	let out = '';
	let current = -1;
	line.forEach(([ch, attr]) => {
		if (attr !== current) {
			out += sgr(attr);
			current = attr;
		}
		out += H.glyph(ch);
	});
	return `${out}\x1b[0m`;
};

// Every frame redraws the screen for the spinner and the clock; only the rows that changed are written.
let shown = [];
let last;
const paint = (lines) => {
	const out = lines.map((line, i) => (shown[i] === line ? '' : `\x1b[${i + 1};1H${line}`)).join('');
	shown = lines;
	if (out) stdout.write(out);
};

const draw = (cells) => {
	last = cells;
	// Exit to DOS.
	if (!cells) process.exit(0);
	if (stdout.columns < COLS || stdout.rows < ROWS) {
		paint([`HEROES needs a terminal of ${COLS}×${ROWS} at least; this one is ${stdout.columns}×${stdout.rows}.\x1b[K`]);
		return;
	}
	const lines = cells.map(screenLine);
	if (stdout.rows > ROWS) {
		const { current, settings } = program;
		const seed = current ? current.seed.toString(16).padStart(6, '0') : '------';
		lines.push(`\x1b[2mRND state ${seed} · data set ${settings.label}\x1b[0m\x1b[K`);
	}
	paint(lines);
};

stdout.on('resize', () => {
	stdout.write('\x1b[2J');
	shown = [];
	draw(last);
});

// ------------------------------------------------------------ Output

// LPT1 is a file: the printer stream, CP437 control codes included, goes to the end of HEROES.PRN. The files
// hold CP437 bytes, as the original writes them.
const program = H.createProgram({
	settings: H.normalizeSettings(stored.settings ?? H.DEFAULT_SETTINGS),
	slots: (stored.slots ?? H.PRESETS).map(H.normalizeSettings),
	colors: stored.colors ?? H.DEFAULT_COLORS,
	now: () => performance.now(),
	defer: (fn) => setTimeout(fn, FRAME),
	io: {
		draw,
		character: () => {},
		print: (c) => fs.appendFileSync('HEROES.PRN', H.renderPrint(c), 'latin1'),
		saveHro: (c) => fs.writeFileSync(H.hroFileName(c), H.renderText(c), 'latin1'),
		saveHtml: (c) => fs.writeFileSync(H.htmlFileName(c), H.exportHtml([c]), 'latin1'),
		beep: () => stdout.write('\x07'),
		storeColors: (colors) => save('colors', colors),
		storeSlots: (slots) => save('slots', slots),
		storeSettings: (settings) => save('settings', settings),
	},
});

// ------------------------------------------------------------ Input

// Each key the terminal sends, as [the name program.press takes, as a page's KeyboardEvent.key; what SUB 4166 of
// HEROES.CP makes of it for program.panelPress: the arrows, Home, End, PgUp and PgDn as the digits of the keypad,
// Insert as "R" and Delete as "S"].
const CONTROL = { '\r': ['Enter', '\r'], '\t': ['Tab', '\t'], '\x7f': ['Backspace', '\b'], '\b': ['Backspace', '\b'], '\x1b': ['Escape', '\x1b'] };
const LETTER = {
	A: ['ArrowUp', '8'], B: ['ArrowDown', '2'], C: ['ArrowRight', '6'], D: ['ArrowLeft', '4'], H: ['Home', '7'], F: ['End', '1'],
	P: ['F1', 'F1'], Q: ['F2', 'F2'], R: ['F3', 'F3'], S: ['F4', 'F4'],
};
const TILDE = {
	1: ['Home', '7'], 2: ['Insert', 'R'], 3: ['Delete', 'S'], 4: ['End', '1'], 5: ['PageUp', '9'], 6: ['PageDown', '3'],
	7: ['Home', '7'], 8: ['End', '1'], 11: ['F1', 'F1'], 12: ['F2', 'F2'], 13: ['F3', 'F3'], 14: ['F4', 'F4'], 15: ['F5', 'F5'],
	17: ['F6', 'F6'], 18: ['F7', 'F7'], 19: ['F8', 'F8'], 20: ['F9', 'F9'], 21: ['F10', 'F10'], 23: ['F11', 'F11'], 24: ['F12', 'F12'],
};
// Alt+1, Alt+2, Alt+3 step the text, background and label colours; Alt+0 restores 14, 0, 6. The terminal sends
// Alt as Esc before the key (on a Mac, with Option set to act as Meta or Esc+).
const ALT = { 1: 0, 2: 1, 3: 2, 0: -1 };

// Esc alone and Alt+key both start with Esc: a lone Esc comes on its own, a sequence in one piece.
const keys = (data) => {
	const found = [];
	let rest = data;
	while (rest) {
		const sequence = rest.match(/^\x1b\[(\d*)[\d;]*([A-Za-z~])/) || rest.match(/^\x1bO()([A-Za-z])/);
		const alt = rest.match(/^\x1b([^\x1b[O])/u);
		if (sequence) {
			const [, number, final] = sequence;
			const key = final === '~' ? TILDE[number] : LETTER[final];
			if (key) found.push({ key });
			rest = rest.slice(sequence[0].length);
		} else if (alt) {
			found.push({ key: [alt[1], alt[1]], alt: true });
			rest = rest.slice(alt[0].length);
		} else {
			const [ch] = rest;
			if (ch === '\x03') process.exit(0);
			const key = CONTROL[ch] ?? (ch >= ' ' ? [ch, ch] : null);
			if (key) found.push({ key });
			rest = rest.slice(ch.length);
		}
	}
	return found;
};

const input = ({ key: [name, inkey], alt }) => {
	if (program.mode === 'panel') {
		if (!alt) program.panelPress(inkey);
		else if (inkey in ALT) program.panelPress(`Alt${inkey}`);
	} else program.press(name, alt ? ALT[inkey] : undefined);
};

// ------------------------------------------------------------ Terminal

const restore = () => {
	stdout.write('\x1b[0m\x1b[?25h\x1b[?1049l');
	stdin.setRawMode(false);
};
process.on('exit', restore);

stdout.write('\x1b[?1049h\x1b[?25l\x1b[2J');
stdin.setRawMode(true);
stdin.setEncoding('utf8');
stdin.on('data', (data) => keys(data).forEach(input));

program.start();
setInterval(() => program.tick(), FRAME);
