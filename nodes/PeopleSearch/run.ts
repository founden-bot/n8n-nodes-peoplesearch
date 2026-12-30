import type { IDataObject, IExecuteFunctions, IHttpRequestMethods, INodeExecutionData, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

import { emailsLeftOut, lookupRow, peopleFound, peopleRows, previewRow, text, withoutLookup, type Delivered } from './answers';

/**
 * Runs the node over the rows it is given.
 *
 * WHY ITS OWN CODE (30 Dec 2026). As a declarative node every row became a request at the same moment, and one row that
 * failed threw away the answers of all the others, which had been paid for. A list is what this node is for, so here:
 *   - a few rows run at a time (AT_ONCE), and Find at a Company sends its companies in groups of COMPANIES_PER_CALL;
 *   - a call that did nothing (no connection, or the API could not answer) is made again once;
 *   - what was found is always given back. When the account runs out or a limit is met partway, the rows not reached say so
 *     in `reason` (with the link that adds credits) and the node ends with its answers. It fails only when it has nothing.
 */

export const API = 'https://peoplesearch.im/api/v1';
const CREDENTIAL = 'peopleSearchApi';
const AT_ONCE = 5;
const COMPANIES_PER_CALL = 25;
/** An email search that outlasts the call is read again, free, until it answers or this long has passed. */
const EMAILS_WITHIN_MS = 60_000;
const EMAILS_EVERY_MS = 4_000;
const TRY_AGAIN_MS = 5_000;

/** Reasons that stop a whole list: the next row would hear the same. */
const STOPS = new Set(['insufficient', 'spend_limit', 'unauthorized', 'invalid_key', 'provider_unavailable']);

/** The connection was never made, so nothing was asked. */
const NEVER_ARRIVED = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED']);

class Refused extends Error {
	constructor(readonly status: number, readonly code: string, readonly said: string, readonly answer: IDataObject) {
		super(said);
	}

	get stopsAll() {
		return this.status === 401 || this.status === 402 || this.status === 403 || STOPS.has(this.code);
	}
}

const TITLES: { [status: number]: string } = {
	401: 'The API key was not accepted',
	402: 'Out of credits',
	429: 'A usage limit was reached',
};

interface Call {
	method: IHttpRequestMethods;
	path: string;
	body?: IDataObject;
	qs?: IDataObject;
}

type Row = INodeExecutionData;

export async function run(this: IExecuteFunctions): Promise<Row[][]> {
	const items = this.getInputData();
	const flat = this.getNode().typeVersion >= 2;
	const resource = this.getNodeParameter('resource', 0) as string;
	const operation = this.getNodeParameter('operation', 0) as string;
	const key = `${resource}.${operation}`;
	const param = (name: string, i: number, fallback: unknown = '') => this.getNodeParameter(name, i, fallback as string) as unknown;

	const once = async (call: Call): Promise<IDataObject> => {
		const response = (await this.helpers.httpRequestWithAuthentication.call(this, CREDENTIAL, {
			method: call.method,
			url: `${API}${call.path}`,
			headers: { Accept: 'application/json', 'User-Agent': 'n8n-nodes-peoplesearch' },
			...(call.body ? { body: call.body } : {}),
			...(call.qs ? { qs: call.qs } : {}),
			json: true,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
			timeout: 180_000,
		})) as { statusCode: number; body: unknown };
		const answer = (response.body && typeof response.body === 'object' ? response.body : {}) as IDataObject;
		if (response.statusCode >= 200 && response.statusCode < 300 && answer.ok !== false) return answer;
		throw new Refused(response.statusCode, text(answer.error), text(answer.message) || `PeopleSearch.im answered ${response.statusCode}.`, answer);
	};
	/**
	 * The same, asked again once when the call plainly did nothing: it never reached the API, or the API said it could not
	 * answer. A call that may have been carried out (it ran out of time) is not repeated, since a repeat could be charged.
	 */
	const ask = (call: Call): Promise<IDataObject> =>
		once(call).catch(async (error: Error & { code?: string }) => {
			const didNothing = error instanceof Refused ? error.status >= 500 && error.status !== 504 : NEVER_ARRIVED.has(String(error.code ?? ''));
			if (!didNothing) return await Promise.reject(error);
			await sleep(TRY_AGAIN_MS);
			return await once(call);
		});

	const answers: Row[][] = items.map(() => []);
	const answered = new Set<number>();
	const failures = new Map<number, Error>();
	let stop: Refused | null = null;
	const give = (i: number, rows: IDataObject[]) => {
		answered.add(i);
		answers[i] = rows.map((json) => ({ json, pairedItem: { item: i } }));
	};
	const fail = (i: number, error: Error) => {
		failures.set(i, error);
		if (error instanceof Refused && error.stopsAll) stop ??= error;
	};
	// People whose email was asked for and not looked up, and the first reason given.
	const noEmail = { people: 0, why: '' };
	const countLeftOut = (people: Delivered[], why: string) => {
		const left = why ? withoutLookup(people).length : 0;
		if (!left) return;
		noEmail.people += left;
		noEmail.why ||= why;
	};
	const explains = (i: number) => flat && param('explainEmpty', i, true) !== false;

	/** `work` for each of `jobs`, `atOnce` at a time, until something stops the whole list. */
	const each = async <T>(jobs: T[], atOnce: number, work: (job: T) => Promise<void>) => {
		const queue = [...jobs];
		await Promise.all(Array.from({ length: Math.min(atOnce, queue.length) }, async () => {
			for (let job = queue.shift(); job !== undefined && !stop; job = queue.shift()) await work(job);
		}));
	};

	/** The emails still being looked for: they were started, and paid for, by the call that found the people. */
	const finishEmails = async (people: Delivered[]) => {
		const until = Date.now() + EMAILS_WITHIN_MS;
		let waiting = people.filter((person) => person.profile?.emailStatus === 'searching');
		while (waiting.length && Date.now() < until) {
			await sleep(EMAILS_EVERY_MS);
			const queue = [...waiting];
			await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
				for (let person = queue.shift(); person && Date.now() < until; person = queue.shift()) {
					const read = await once({ method: 'POST', path: '/email', body: { id: person.id, onlyIfStarted: true } }).catch(() => null);
					const status = text(read?.emailStatus);
					if (read && status && status !== 'searching') person.profile = { ...person.profile, email: read.email ?? null, emailStatus: status, emailCertainty: read.certainty ?? null };
				}
			}));
			waiting = waiting.filter((person) => person.profile.emailStatus === 'searching');
		}
	};

	if (key === 'person.atCompany') {
		// Rows that ask for the same people go together; each group is one call.
		const groups = new Map<string, number[]>();
		for (let i = 0; i < items.length; i++) {
			const asks = JSON.stringify([param('jobTitles', i), param('perCompany', i, 2), param('withEmail', i, true)]);
			groups.set(asks, [...(groups.get(asks) ?? []), i]);
		}
		const calls = [...groups.values()].flatMap((rows) => Array.from({ length: Math.ceil(rows.length / COMPANIES_PER_CALL) }, (_, n) => rows.slice(n * COMPANIES_PER_CALL, (n + 1) * COMPANIES_PER_CALL)));
		const found = new Map<number, { people: Delivered[]; leftOut: string }>();
		await each(calls, 1, async (rows) => {
			let open = rows;
			// A call ends on time, so companies it did not reach are sent again; a round that reaches nobody ends it.
			while (open.length && !stop) {
				let answer: IDataObject;
				try {
					answer = await ask({
						method: 'POST',
						path: '/companies/people',
						body: { companies: open.map((i) => param('atCompany', i)) as string[], who: param('jobTitles', open[0]) as string, perCompany: param('perCompany', open[0], 2) as number, withEmail: param('withEmail', open[0], true) as boolean },
					});
				} catch (error) {
					open.forEach((i) => fail(i, error as Error));
					return;
				}
				const results = (answer.results ?? []) as IDataObject[];
				const missed: number[] = [];
				open.forEach((i, n) => {
					const one = results[n] ?? {};
					const people = (one.people ?? []) as Delivered[];
					const searchedCompany = param('atCompany', i) as string;
					const leftOut = param('withEmail', i, true) === true ? text(answer.message) : '';
					if (people.length) found.set(i, { people, leftOut });
					else if (one.state === 'left') missed.push(i);
					else give(i, explains(i) ? [{ found: false, searchedCompany, reason: text(one.note) || 'Nobody found there.' }] : []);
				});
				const why = text(answer.stopped);
				if (why && why !== 'time') {
					const status = why === 'credits' ? 402 : why === 'limit' ? 429 : 503;
					stop = new Refused(status, why === 'credits' ? 'insufficient' : why, text(answer.message) || (why === 'credits' ? 'The account is out of credits.' : 'The rest of the list was not looked up. Run it again later.'), answer);
					return;
				}
				if (missed.length === open.length) {
					missed.forEach((i) => fail(i, new Refused(503, 'left', 'Not looked up just now. Run this row again.', answer)));
					return;
				}
				open = missed;
			}
		});
		await finishEmails([...found.values()].flatMap(({ people }) => people));
		for (const [i, { people, leftOut }] of found) {
			countLeftOut(people, leftOut);
			give(i, flat ? peopleFound(people, leftOut, { searchedCompany: param('atCompany', i) as string }) : people);
		}
	} else if (key === 'person.deliver') {
		await each(items.map((_, i) => i), 2, async (i) => {
			try {
				const answer = await ask({ method: 'POST', path: '/deliver', body: { query: param('query', i) as string, count: param('count', i, 5) as number, withEmail: param('withEmail', i, true) as boolean, newOnly: param('newOnly', i, false) === true } });
				const people = (answer.profiles ?? []) as Delivered[];
				if (flat) await finishEmails(people);
				const leftOut = emailsLeftOut(answer);
				countLeftOut(people, leftOut);
				const { rows, why } = peopleRows(answer, flat, leftOut);
				give(i, rows.length || !explains(i) ? rows : [{ found: false, reason: why }]);
			} catch (error) {
				fail(i, error as Error);
			}
		});
	} else {
		const tool = (id: string, input: IDataObject): Call => ({ method: 'POST', path: '/tools', body: { tool: id, input } });
		const domain = (path: string) => (i: number): Call => ({ method: 'GET', path: `/tools/${path}`, qs: { domain: param('domain', i) as string } });
		const name = (i: number) => ({ firstname: param('firstName', i) as string, lastname: param('lastName', i) as string });
		const calls: { [key: string]: (i: number) => Call } = {
			'person.search': (i) => ({ method: 'POST', path: '/search', body: { query: param('query', i) as string, limit: param('previewCount', i, 10) as number } }),
			'person.getEmail': (i) => ({ method: 'POST', path: '/email', body: { id: param('personId', i) as string } }),
			'person.findLinkedin': (i) => tool('linkedin-profile-finder', { ...name(i), companyOrDomain: param('employer', i) as string, jobTitle: param('jobTitle', i) as string }),
			'person.byLinkedin': (i) => tool('linkedin-profile-lookup', { url: param('linkedinUrl', i) as string }),
			'email.findByName': (i) => tool('work-email-finder', { ...name(i), domainOrCompany: param('company', i) as string }),
			'email.findByLinkedin': (i) => tool('linkedin-email-finder', { url: param('linkedinUrl', i) as string }),
			'email.verify': (i) => tool('email-verifier', { email: param('email', i) as string }),
			'company.search': (i) => ({ method: 'POST', path: '/search', body: { entity: 'company', query: param('companyQuery', i) as string, limit: param('companyLimit', i, 25) as number } }),
			'company.companyIntel': domain('company-intel'),
			'company.domainWhois': domain('domain-whois'),
			'company.websiteContacts': domain('website-contacts'),
			'company.techStack': domain('tech-stack'),
			'company.emailProvider': domain('email-provider'),
			'company.companyJobs': domain('company-jobs'),
		};
		const build = calls[key];
		if (!build) throw new NodeOperationError(this.getNode(), `The operation "${operation}" is not known for "${resource}"`);
		await each(items.map((_, i) => i), AT_ONCE, async (i) => {
			try {
				const answer = await ask(build(i));
				if (key === 'person.search') give(i, [previewRow(answer)]);
				else if (key === 'company.search') give(i, (answer.companies ?? []) as IDataObject[]);
				else if (key === 'person.getEmail') give(i, [answer]);
				else if (resource === 'company') give(i, [(answer.result ?? {}) as IDataObject]);
				else give(i, [lookupRow(answer, flat, key === 'email.verify' ? (param('email', i) as string) : '')]);
			} catch (error) {
				fail(i, error as Error);
			}
		});
	}

	// Every row that was not reached hears why, and nothing that was found is lost.
	const halted = stop as Refused | null;
	const lost = items.map((_, i) => i).filter((i) => !answered.has(i));
	const reasonOf = (i: number) => failures.get(i) ?? halted ?? new Error('Not looked up. Run this row again.');
	const goesOn = this.continueOnFail();
	if (lost.length && !answered.size && !goesOn) throw asNodeError(this, reasonOf(lost[0]), lost[0]);
	for (const i of lost) {
		const error = reasonOf(i);
		const title = error instanceof Refused ? TITLES[error.status] : undefined;
		// n8n writes a row that carries an error over with that error's message, so one is set only where it is needed: on
		// the error output, which branches on it, and for workflows of version 1, which read our sentence from it.
		const branches = goesOn && (!flat || this.getNode().onError === 'continueErrorOutput');
		const said = { ...items[i].json, found: false, reason: error.message, error: title ?? error.message };
		answers[i] = [{ json: said, ...(branches ? { error: asNodeError(this, error, i, flat) } : {}), pairedItem: { item: i } }];
	}
	if (lost.length && answered.size) {
		this.addExecutionHints({ type: 'warning', location: 'outputPane', message: `${lost.length === 1 ? 'One row was' : `${lost.length} rows were`} not looked up: ${reasonOf(lost[0]).message}` });
	}
	if (noEmail.people) {
		this.addExecutionHints({ type: 'warning', location: 'outputPane', message: `${noEmail.people === 1 ? 'One person' : `${noEmail.people} people`} came without an email, since it was not looked up: ${noEmail.why}` });
	}
	return [answers.flat()];
}

/** `inFull`: the whole reason as the error's message, for a row whose message is all a workflow gets to see. */
function asNodeError(ctx: IExecuteFunctions, error: Error, itemIndex: number, inFull = false) {
	if (!(error instanceof Refused)) return new NodeApiError(ctx.getNode(), error as unknown as JsonObject, { itemIndex });
	const title = TITLES[error.status] ?? (error.status >= 500 ? 'PeopleSearch.im could not answer just now' : 'The request was refused');
	return new NodeApiError(ctx.getNode(), error.answer as JsonObject, {
		message: inFull ? error.said : title,
		description: error.said,
		httpCode: String(error.status),
		itemIndex,
	});
}
