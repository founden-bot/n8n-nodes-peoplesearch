// What a list does when part of it goes wrong. Runs on the built node: `npm run build && node --test test/`.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { run } = require('../dist/nodes/PeopleSearch/run.js');

/** The node's context as n8n gives it, with `answer(call, n)` in the place of the API. */
function context({ params, rows = 1, version = 2, onError, answer }) {
	const calls = [];
	const hints = [];
	let open = 0;
	const ctx = {
		calls, hints, most: 0,
		getInputData: () => Array.from({ length: rows }, (_, i) => ({ json: { row: i } })),
		getNode: () => ({ name: 'PeopleSearch.im', type: 'peopleSearch', typeVersion: version, onError }),
		getNodeParameter: (name, i, fallback) => { const v = params[name]; return v === undefined ? fallback : typeof v === 'function' ? v(i) : v; },
		continueOnFail: () => Boolean(onError),
		addExecutionHints: (hint) => hints.push(hint),
		helpers: {
			async httpRequestWithAuthentication(credential, options) {
				assert.equal(credential, 'peopleSearchApi');
				const call = { path: options.url.replace('https://peoplesearch.im/api/v1', ''), body: options.body, qs: options.qs };
				calls.push(call);
				ctx.most = Math.max(ctx.most, ++open);
				await new Promise((r) => setTimeout(r, 2));
				open--;
				const said = answer(call, calls.length);
				if (said instanceof Error) throw said;
				return { statusCode: said.status ?? 200, body: said.body };
			},
		},
	};
	return ctx;
}
const profile = (name, more = {}) => ({ name, title: 'CEO', company: 'Acme', email: 'a@acme.com', emailStatus: 'found', emailCertainty: 'confirmed', key: 'k', ...more });
const out = async (ctx) => (await run.call(ctx))[0];

test('sixty companies: groups of 25, companies a call did not reach are sent again, one row a person', async () => {
	const ctx = context({
		rows: 60,
		params: { resource: 'person', operation: 'atCompany', atCompany: (i) => `c${i}.com`, jobTitles: 'ceo', perCompany: 2, withEmail: true },
		answer: ({ body }) => ({
			body: {
				ok: true,
				results: body.companies.map((company, n) => (n < 20 ? (company === 'c3.com' ? { state: 'nobody_fits', people: [], note: 'Nobody fits there.' } : { state: 'found', people: [{ id: company, profile: profile(company) }] }) : { state: 'left', people: [] })),
				...(body.companies.length > 20 ? { stopped: 'time' } : {}),
			},
		}),
	});
	const items = await out(ctx);
	assert.equal(items.length, 60);
	assert.deepEqual(ctx.calls.map((c) => c.body.companies.length), [25, 5, 25, 5, 10]);
	assert.deepEqual(items.map((i) => i.pairedItem.item), Array.from({ length: 60 }, (_, i) => i));
	assert.deepEqual(items[3].json, { found: false, searchedCompany: 'c3.com', reason: 'Nobody fits there.' });
	assert.deepEqual(Object.keys(items[0].json).slice(0, 7), ['found', 'id', 'searchedCompany', 'name', 'title', 'company', 'email']);
	assert.equal(items[0].json.key, undefined);
	assert.equal(ctx.hints.length, 0);
});

test('credits run out partway through the companies: what was found stays, the rest says why', async () => {
	const said = 'You are out of credits. Add some at https://peoplesearch.im/buy.';
	const ctx = context({
		rows: 30,
		params: { resource: 'person', operation: 'atCompany', atCompany: (i) => `c${i}.com`, jobTitles: 'ceo', perCompany: 1, withEmail: true },
		answer: ({ body }) => ({ body: { ok: true, stopped: 'credits', message: said, results: body.companies.map((c, n) => (n < 4 ? { state: 'found', people: [{ id: c, profile: profile(c) }] } : { state: 'left', people: [] })) } }),
	});
	const items = await out(ctx);
	assert.equal(ctx.calls.length, 1);
	assert.equal(items.filter((i) => i.json.found).length, 4);
	assert.equal(items.length, 30);
	assert.equal(items[29].json.reason, said);
	assert.equal(items[29].json.row, 29);
	assert.equal(ctx.hints.length, 1);
	assert.match(ctx.hints[0].message, /26 rows were not looked up: .*\/buy/);
});

test('one row that is refused leaves the others alone, and at most five run at once', async () => {
	const ctx = context({
		rows: 12,
		params: { resource: 'email', operation: 'findByName', firstName: 'Ann', lastName: (i) => `L${i}`, company: 'acme.com' },
		answer: ({ body }) => (body.input.lastname === 'L5'
			? { status: 400, body: { ok: false, error: 'invalid_input', message: 'That is no company.' } }
			: { body: { ok: true, result: { kind: 'email', found: true, email: `${body.input.lastname}@acme.com` } } }),
	});
	const items = await out(ctx);
	assert.equal(items.length, 12);
	assert.equal(items.filter((i) => i.json.found).length, 11);
	assert.equal(items[5].json.reason, 'That is no company.');
	assert.equal(ctx.most, 5);
	assert.equal(ctx.calls.length, 12);
});

test('a list stops at the first "out of credits" instead of asking for every row', async () => {
	const ctx = context({
		rows: 40,
		params: { resource: 'email', operation: 'verify', email: (i) => `a${i}@acme.com` },
		answer: (_, n) => (n > 10 ? { status: 402, body: { ok: false, error: 'insufficient', message: 'Out of credits: https://peoplesearch.im/buy' } } : { body: { ok: true, result: { kind: 'status', found: true, verdict: 'deliverable', reason: 'accepted', status: { note: 'Safe to send.' } } } }),
	});
	const items = await out(ctx);
	assert.equal(items.length, 40);
	assert.ok(ctx.calls.length <= 15, `${ctx.calls.length} calls`);
	assert.deepEqual(items[0].json, { email: 'a0@acme.com', verdict: 'deliverable', reason: 'accepted', note: 'Safe to send.' });
	assert.equal(items[39].json.error, 'Out of credits');
});

test('nothing at all was looked up: the node fails with the reason and the link', async () => {
	const answer = () => ({ status: 402, body: { ok: false, error: 'insufficient', message: 'Out of credits: https://peoplesearch.im/buy' } });
	const params = { resource: 'person', operation: 'deliver', query: 'ceos', count: 5, withEmail: true };
	await assert.rejects(out(context({ params, answer })), (e) => e.message === 'Out of credits' && e.description.includes('/buy') && e.httpCode === '402');
	const [kept] = await out(context({ params, answer, onError: 'continueRegularOutput' }));
	assert.equal(kept.json.row, 0);
	assert.match(kept.json.reason, /\/buy/);
	assert.equal(kept.error, undefined);
	const [branched] = await out(context({ params, answer, onError: 'continueErrorOutput' }));
	assert.match(branched.error.message, /\/buy/);
	const [old] = await out(context({ params, answer, version: 1, onError: 'continueRegularOutput' }));
	assert.equal(old.error.message, 'Out of credits');
	assert.match(old.error.description, /\/buy/);
});

test('a fault on our side is asked again once', { timeout: 15_000 }, async () => {
	const ctx = context({
		params: { resource: 'person', operation: 'byLinkedin', linkedinUrl: 'https://www.linkedin.com/in/ann' },
		answer: (_, n) => (n === 1 ? { status: 503, body: {} } : { body: { ok: true, result: { found: true, profile: profile('Ann') } } }),
	});
	const items = await out(ctx);
	assert.equal(ctx.calls.length, 2);
	assert.equal(items[0].json.name, 'Ann');
});

test('a call that ran out of time may have been charged, so it is not repeated', async () => {
	const ctx = context({
		rows: 2,
		params: { resource: 'person', operation: 'byLinkedin', linkedinUrl: (i) => `https://www.linkedin.com/in/ann${i}` },
		answer: ({ body }) => (body.input.url.endsWith('0') ? Object.assign(new Error('timeout of 180000ms exceeded'), { code: 'ECONNABORTED' }) : { body: { ok: true, result: { found: true, profile: profile('Ann') } } }),
	});
	const items = await out(ctx);
	assert.equal(ctx.calls.length, 2);
	assert.match(items[0].json.reason, /timeout/);
});

test('emails still being looked for are read again, free, until they answer', { timeout: 15_000 }, async () => {
	const ctx = context({
		params: { resource: 'person', operation: 'deliver', query: 'ceos', count: 2, withEmail: true },
		answer: ({ path, body }) => (path === '/deliver'
			? { body: { ok: true, profiles: [{ id: '1', profile: profile('Ann') }, { id: '2', profile: profile('Bo', { email: null, emailStatus: 'searching' }) }] } }
			: (assert.deepEqual(body, { id: '2', onlyIfStarted: true }), { body: { ok: true, email: 'bo@acme.com', emailStatus: 'found', certainty: 'confirmed' } })),
	});
	const items = await out(ctx);
	assert.deepEqual(items.map((i) => i.json.email), ['a@acme.com', 'bo@acme.com']);
});

test('nobody fits: a row that says why, or no row when that is switched off; workflows of version 1 keep what they had', async () => {
	const answer = () => ({ body: { ok: true, profiles: [], skipped: 3 } });
	const params = { resource: 'person', operation: 'deliver', query: 'ceos', count: 5, withEmail: true };
	assert.match((await out(context({ params, answer })))[0].json.reason, /^Nobody new: the 3 people/);
	assert.deepEqual(await out(context({ params: { ...params, explainEmpty: false }, answer })), []);
	assert.deepEqual(await out(context({ params, answer, version: 1 })), []);
	const one = await out(context({ params, version: 1, answer: () => ({ body: { ok: true, profiles: [{ id: '1', profile: profile('Ann') }] } }) }));
	assert.equal(one[0].json.profile.name, 'Ann');
});

test('people whose email was not looked up say why, with where credits come from', async () => {
	const held = 'There is no room for free email lookups right now. The Trial pack adds credits: https://peoplesearch.im/buy?pack=starter';
	const idle = (name) => ({ id: name, profile: profile(name, { email: null, emailStatus: 'idle', emailCertainty: null }) });
	const params = { resource: 'person', operation: 'deliver', query: 'ceos', count: 2, withEmail: true };
	const given = (more) => () => ({ body: { ok: true, profiles: [{ id: '1', profile: profile('Ann') }, idle('Bo')], ...more } });
	const ctx = context({ params, answer: given({ emailsHeld: held }) });
	const [ann, bo] = await out(ctx);
	assert.equal(ann.json.reason, undefined);
	assert.deepEqual([bo.json.found, bo.json.name, bo.json.email, bo.json.reason], [true, 'Bo', null, held]);
	assert.equal(ctx.hints.length, 1);
	assert.match(ctx.hints[0].message, /^One person came without an email, .*\/buy/);
	const short = await out(context({ params, answer: given({ emailsUnpaid: 1, topUp: { message: '1 email lookup skipped. Add 100 credits: https://peoplesearch.im/buy' } }) }));
	assert.match(short[1].json.reason, /^1 email lookup skipped/);
	// Emails nobody asked for are no news, and workflows of version 1 keep the rows they had.
	const quiet = context({ params: { ...params, withEmail: false }, answer: given({}) });
	assert.equal((await out(quiet))[1].json.reason, undefined);
	assert.equal(quiet.hints.length, 0);
	assert.deepEqual((await out(context({ params, version: 1, answer: given({ emailsHeld: held }) })))[1].json, idle('Bo'));

	const list = context({
		rows: 3,
		params: { resource: 'person', operation: 'atCompany', atCompany: (i) => `c${i}.com`, jobTitles: 'ceo', perCompany: 1, withEmail: true },
		answer: ({ body }) => ({ body: { ok: true, message: held, paidNow: true, results: body.companies.map((c, n) => ({ state: 'found', people: [n ? idle(c) : { id: c, profile: profile(c) }] })) } }),
	});
	const rows = await out(list);
	assert.deepEqual(rows.map((r) => r.json.reason), [undefined, held, held]);
	assert.match(list.hints[0].message, /^2 people came without an email/);
});
