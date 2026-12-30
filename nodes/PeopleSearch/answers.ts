import type { IDataObject } from 'n8n-workflow';

/**
 * What the API answers, as the rows a workflow works with. From version 2 of the node a person is one flat row (name, job,
 * company and email in columns of their own), so a Google Sheets, Airtable or CRM node after it maps the fields by their
 * names; version 1 keeps the API's own nesting for the workflows built on it. Pure, so it is tested without n8n.
 */

export const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The fields a list is read by come first, so a table and a sheet's columns open on them. */
const FIRST = [
	'name', 'title', 'company', 'email', 'emailStatus', 'emailCertainty', 'linkedinUrl', 'location', 'companyWebsite',
	'companyIndustry', 'companySize', 'firstName', 'lastName',
];

export interface Delivered extends IDataObject {
	id: string;
	profile: IDataObject;
}

/** One person as one flat row. */
export function personRow(profile: IDataObject, extra: IDataObject = {}): IDataObject {
	const row: IDataObject = { found: true, ...extra };
	for (const key of FIRST) row[key] = profile[key] ?? null;
	for (const [key, value] of Object.entries(profile)) if (!(key in row) && key !== 'key') row[key] = value;
	return row;
}

/** Find Many: a row a person, and when nobody fits the reason in words. */
export function peopleRows(answer: IDataObject, flat: boolean): { rows: IDataObject[]; why?: string } {
	const people = (answer.profiles ?? []) as Delivered[];
	if (people.length) return { rows: flat ? people.map((person) => personRow(person.profile, { id: person.id })) : people };
	const skipped = Number(answer.skipped) || 0;
	return {
		rows: [],
		why: text(answer.message) || (skipped
			? `Nobody new: the ${skipped} people who fit are already in your account.`
			: 'Nobody fits this description. Try a wider place, company size or job title.'),
	};
}

/** A lookup of one person, address or company: what was found in columns, or why it was not. */
export function lookupRow(answer: IDataObject, flat: boolean, email = ''): IDataObject {
	const result = (answer.result ?? {}) as IDataObject;
	if (!flat) return result;
	const found = result.found === true;
	// An address that was checked: the verdict as a word to branch on, with what decided it.
	if (result.kind === 'status') {
		const status = (result.status ?? {}) as IDataObject;
		return { email, verdict: result.verdict ?? 'unknown', reason: result.reason ?? null, note: status.note ?? result.message ?? null };
	}
	const why = found ? {} : { reason: text(result.message) || 'Nothing found.' };
	if (result.profile) return { ...personRow(result.profile as IDataObject), found, ...why };
	return found ? result : { found, ...why };
}

/** A free preview: how many people match, how the description was read, and a few of them with their names hidden. */
export function previewRow(answer: IDataObject): IDataObject {
	const previews = ((answer.results ?? []) as IDataObject[]).map((p) => ({ name: p.maskedName, title: p.title, industry: p.industry, companySize: p.companySize, location: p.location }));
	return { total: answer.total, summary: answer.summary, previews };
}
