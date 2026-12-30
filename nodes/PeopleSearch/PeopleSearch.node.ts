import type { IExecuteFunctions, INodePropertyOptions, INodeType, INodeTypeDescription } from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { run } from './run';

/** What the node does with people. */
const PERSON_OPERATIONS: INodePropertyOptions[] = [
	{
		name: 'Find at a Company',
		value: 'atCompany',
		action: 'Find people at a company by job title',
		description: 'Find who holds a job at one company, with their verified work emails (up to 2 credits a person)',
	},
	{
		name: 'Find LinkedIn Profile',
		value: 'findLinkedin',
		action: 'Find a linkedin profile by name',
		description: 'Find a person\'s LinkedIn profile from their name, with their company or job title when the name is common (2 credits, refunded when none is found)',
	},
	{
		name: 'Find Many',
		value: 'deliver',
		action: 'Find people and their work emails',
		description: 'Find people from a description, with their full profiles and verified work emails (up to 2 credits a person)',
	},
	{
		name: 'Get by LinkedIn URL',
		value: 'byLinkedin',
		action: 'Get a person from a linkedin URL',
		description: 'Read a LinkedIn profile: current job, company, work history, schools and skills (2 credits, refunded when it cannot be read)',
	},
	{
		name: 'Get Work Email',
		value: 'getEmail',
		action: 'Get the work email of a person found before',
		description: 'Look up the verified work email of a person found before, by their ID (1 credit, refunded when none is found)',
	},
	{
		name: 'Preview',
		value: 'search',
		action: 'Count and preview people for free',
		description: 'Count the people who match a description and preview a few of them, names hidden. Free.',
	},
];

/**
 * The versions of the node. n8n saves only what differs from a default, so a default never changes under a workflow that
 * was built on it: version 1 opened on the free preview and without emails, version 2 opens on the people with them.
 */
const FIRST_VERSION = { '@version': [1] };
const FROM_VERSION_2 = { '@version': [{ _cnd: { gte: 2 } }] };

/**
 * PeopleSearch.im for n8n: find professionals from a plain-English description or exact filters, unlock their
 * profiles, find and verify work emails, and search companies, through the PeopleSearch.im REST API
 * (https://peoplesearch.im/api/v1). run.ts works through the rows it is given and answers.ts reads what the API says; the
 * node has no runtime dependencies. Previewing is free; unlocking a person costs 1 credit, a verified work email 1 more (refunded when none
 * is found), the lookups their stated credits (refunded when nothing is found).
 *
 * VERSION 2 (30 Dec 2026): a person is one flat item instead of `{ id, profile: {...} }`, emails still being looked for
 * are waited for, and an answer with nobody says why. A first try decides whether somebody stays: with Make, half of the
 * new accounts only ever ran the free search and saw names hidden, so a new node now opens on Find Many with emails.
 * Workflows built on version 1 keep their answers (answers.ts reads the node's version).
 */
export class PeopleSearch implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PeopleSearch.im',
		name: 'peopleSearch',
		icon: { light: 'file:peoplesearch.svg', dark: 'file:peoplesearch.dark.svg' },
		group: ['transform'],
		version: [1, 2],
		defaultVersion: 2,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Find people by job title, company or description, with their verified work emails',
		defaults: { name: 'PeopleSearch.im' },
		// The words n8n's node panel and its public catalog find this node by. They stand here, not in a PeopleSearch.node.json:
		// n8n's catalog takes only what the description itself carries (read on 23 Dec 2026), and its loader reads this first.
		codex: {
			categories: ['Sales', 'Marketing & Content'],
			subcategories: { Sales: ['Lead Generation', 'Enrichment'] },
			alias: [
				'Email Finder',
				'Find Emails',
				'Work Email',
				'Business Email',
				'Email Lookup',
				'Emails',
				'Verify Email',
				'Validate Email',
				'Email Verification',
				'Email Enrichment',
				'Lead Generation',
				'Leads',
				'Find Leads',
				'Enrich Leads',
				'Prospecting',
				'Prospects',
				'Enrichment',
				'Enrich',
				'Contact Enrichment',
				'Contacts',
				'Find Contacts',
				'Contact Data',
				'B2B Data',
				'B2B Contacts',
				'People Data',
				'LinkedIn',
				'LinkedIn Profile',
				'LinkedIn Email',
				'Find People',
				'Person',
				'Employees',
				'Decision Makers',
				'Job Title',
				'Company Search',
				'Company Data',
				'Companies',
				'Company Employees',
				'Recruiting',
				'Recruiter',
				'Sourcing',
				'Candidates',
				'Hiring Manager',
				'Sales',
				'CRM Enrichment',
			],
			resources: {
				credentialDocumentation: [{ url: 'https://peoplesearch.im/developers/n8n' }],
				primaryDocumentation: [{ url: 'https://peoplesearch.im/developers/n8n' }],
			},
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'peopleSearchApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Company', value: 'company' },
					{ name: 'Email', value: 'email' },
					{ name: 'Person', value: 'person' },
				],
				default: 'person',
			},

			// ---- Person ----
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['person'], ...FIRST_VERSION } },
				options: PERSON_OPERATIONS,
				default: 'search',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['person'], ...FROM_VERSION_2 } },
				options: PERSON_OPERATIONS,
				default: 'deliver',
			},
			{
				displayName: 'Description',
				name: 'query',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. Heads of Talent at fintech companies in London',
				description: 'Who to find, in plain English: a role, an industry, a company or website, a place, a company size',
				displayOptions: { show: { resource: ['person'], operation: ['search', 'deliver'] } },
			},
			{
				displayName: 'Company',
				name: 'atCompany',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. stripe.com',
				description: 'The company\'s website (most exact), its LinkedIn page or its name',
				displayOptions: { show: { resource: ['person'], operation: ['atCompany'] } },
			},
			{
				displayName: 'Job Titles',
				name: 'jobTitles',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. Head of Sales, VP Sales',
				description: 'Who to find there: one or more job titles separated by commas, or a role in your own words',
				displayOptions: { show: { resource: ['person'], operation: ['atCompany'] } },
			},
			{
				displayName: 'Number of People',
				name: 'perCompany',
				type: 'number',
				required: true,
				typeOptions: { minValue: 1, maxValue: 10 },
				default: 2,
				description: 'How many people to find at the company, at most. Each one new to your account costs 1 credit.',
				displayOptions: { show: { resource: ['person'], operation: ['atCompany'] } },
			},
			{
				displayName: 'LinkedIn URL',
				name: 'linkedinUrl',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. https://www.linkedin.com/in/williamhgates',
				description: 'The address of the person\'s LinkedIn profile',
				displayOptions: { show: { resource: ['person', 'email'], operation: ['byLinkedin', 'findByLinkedin'] } },
			},
			{
				displayName: 'Number of Previews',
				name: 'previewCount',
				type: 'number',
				required: true,
				typeOptions: { minValue: 1, maxValue: 25 },
				default: 10,
				description: 'How many masked previews to return (up to 25); the total number of matches always comes back',
				displayOptions: { show: { resource: ['person'], operation: ['search'] } },
			},
			{
				displayName: 'Number of People',
				name: 'count',
				type: 'number',
				required: true,
				typeOptions: { minValue: 1, maxValue: 100 },
				default: 5,
				description: 'How many people to find. Each one new to your account costs 1 credit.',
				displayOptions: { show: { resource: ['person'], operation: ['deliver'] } },
			},
			{
				displayName: 'With Verified Work Emails',
				name: 'withEmail',
				type: 'boolean',
				required: true,
				default: true,
				description: 'Whether to also look up each person\'s verified work email (1 more credit each, refunded when none is found)',
				displayOptions: { show: { resource: ['person'], operation: ['atCompany'] } },
			},
			{
				displayName: 'With Verified Work Emails',
				name: 'withEmail',
				type: 'boolean',
				required: true,
				default: false,
				description: 'Whether to also look up each person\'s verified work email (1 more credit each, refunded when none is found)',
				displayOptions: { show: { resource: ['person'], operation: ['deliver'], ...FIRST_VERSION } },
			},
			{
				displayName: 'With Verified Work Emails',
				name: 'withEmail',
				type: 'boolean',
				required: true,
				default: true,
				description: 'Whether to also look up each person\'s verified work email (1 more credit each, refunded when none is found)',
				displayOptions: { show: { resource: ['person'], operation: ['deliver'], ...FROM_VERSION_2 } },
			},
			{
				displayName: 'Only New People',
				name: 'newOnly',
				type: 'boolean',
				required: true,
				default: false,
				description: 'Whether to skip people your account already has and bring the next ones instead. Turn it on for a workflow that runs on a schedule, so each run finds someone new.',
				displayOptions: { show: { resource: ['person'], operation: ['deliver'] } },
			},
			{
				displayName: 'Person ID',
				name: 'personId',
				type: 'string',
				required: true,
				default: '',
				description: 'The ID of a person found before (the "ID" of a Find Many or Find at a Company result)',
				displayOptions: { show: { resource: ['person'], operation: ['getEmail'] } },
			},

			{
				displayName: 'Say Why When Nobody Is Found',
				name: 'explainEmpty',
				type: 'boolean',
				default: true,
				description: 'Whether to return one item with <code>found: false</code> and the reason when nobody fits. Turn it off to return nothing instead.',
				displayOptions: { show: { resource: ['person'], operation: ['atCompany', 'deliver'], ...FROM_VERSION_2 } },
			},

			// ---- Email ----
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['email'] } },
				options: [
					{
						name: 'Find by LinkedIn URL',
						value: 'findByLinkedin',
						action: 'Find a work email from a linkedin URL',
						description: 'Find the verified work email of the person behind a LinkedIn profile (3 credits, refunded when none is found)',
					},
					{
						name: 'Find by Name',
						value: 'findByName',
						action: 'Find a work email by name and company',
						description: 'Find a person\'s verified work email from their name and company (2 credits, refunded when none is found)',
					},
					{
						name: 'Verify',
						value: 'verify',
						action: 'Verify an email address',
						description: 'Check whether an email address will deliver (1 credit, free checks first)',
					},
				],
				default: 'findByName',
			},
			{
				displayName: 'First Name',
				name: 'firstName',
				type: 'string',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['person', 'email'], operation: ['findByName', 'findLinkedin'] } },
			},
			{
				displayName: 'Last Name',
				name: 'lastName',
				type: 'string',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['person', 'email'], operation: ['findByName', 'findLinkedin'] } },
			},
			{
				displayName: 'Company',
				name: 'company',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. stripe.com',
				description: 'The company\'s website (most exact) or its name',
				displayOptions: { show: { resource: ['email'], operation: ['findByName'] } },
			},
			{
				displayName: 'Company',
				name: 'employer',
				type: 'string',
				default: '',
				placeholder: 'e.g. stripe.com',
				description: 'Where they work: the company\'s website (most exact) or its name. A name only one person has needs neither this nor a job title.',
				displayOptions: { show: { resource: ['person'], operation: ['findLinkedin'] } },
			},
			{
				displayName: 'Job Title',
				name: 'jobTitle',
				type: 'string',
				default: '',
				placeholder: 'e.g. Head of Sales',
				description: 'Their job, to tell people with the same name apart',
				displayOptions: { show: { resource: ['person'], operation: ['findLinkedin'] } },
			},
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				placeholder: 'name@email.com',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['email'], operation: ['verify'] } },
			},

			// ---- Company ----
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['company'] } },
				options: [
					{
						name: 'Company & Domain Intel',
						value: 'companyIntel',
						action: 'Get the contacts tech stack and open jobs of a company',
						description: 'Pull live website emails, phones, tech stack, WHOIS age, MX/SPF/DMARC, and open jobs (1 credit)',
					},
					{
						name: 'Domain WHOIS & Age',
						value: 'domainWhois',
						action: 'Look up who registered a domain and when',
						description: 'Read authoritative RDAP/WHOIS registrar, creation date, age, expiry, and nameservers (1 credit)',
					},
					{
						name: 'Email Provider & DNS',
						value: 'emailProvider',
						action: 'Get the email provider of a domain',
						description: 'Detect Google Workspace, Microsoft 365, Mimecast, Proofpoint, SPF senders, and DMARC (1 credit)',
					},
					{
						name: 'Open Jobs',
						value: 'companyJobs',
						action: 'Get the open jobs of a company',
						description: 'Pull open roles from Greenhouse, Lever, Ashby, Workable, or SmartRecruiters (1 credit)',
					},
					{
						name: 'Search',
						value: 'search',
						action: 'Search companies',
						description: 'Find companies from a description: industry, place, size, keywords. Free.',
					},
					{
						name: 'Tech Stack Detector',
						value: 'techStack',
						action: 'Get the tech stack of a website',
						description: 'Identify CMS, ecommerce, analytics, CRM, payments, CDN, and frameworks live (1 credit)',
					},
					{
						name: 'Website Contacts',
						value: 'websiteContacts',
						action: 'Get the emails phones and socials on a website',
						description: 'Crawl homepage, contact, about, and legal pages for emails, phones, and socials (1 credit)',
					},
				],
				default: 'companyIntel',
			},
			{
				displayName: 'Domain',
				name: 'domain',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. stripe.com',
				description: 'Company domain or website URL to analyze live',
				displayOptions: {
					show: {
						resource: ['company'],
						operation: ['companyIntel', 'domainWhois', 'websiteContacts', 'techStack', 'emailProvider', 'companyJobs'],
					},
				},
			},
			{
				displayName: 'Description',
				name: 'companyQuery',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. Series B fintech companies in London',
				displayOptions: { show: { resource: ['company'], operation: ['search'] } },
			},
			{
				displayName: 'Limit',
				name: 'companyLimit',
				type: 'number',
				required: true,
				typeOptions: { minValue: 1, maxValue: 100 },
				default: 25,
				description: 'Max number of results to return',
				displayOptions: { show: { resource: ['company'], operation: ['search'] } },
			},
		],
	};

	async execute(this: IExecuteFunctions) {
		return await run.call(this);
	}
}
