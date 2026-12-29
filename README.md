# n8n-nodes-peoplesearch

This is an n8n community node. It lets you use [PeopleSearch.im](https://peoplesearch.im) in your n8n workflows.

PeopleSearch.im finds professionals from a plain-English description ("Heads of Talent at fintech companies in London"), unlocks their profiles (name, current title, company, location, LinkedIn URL) and finds their verified work emails, from a licensed B2B people database. It also finds a person's work email from their name and company, verifies email addresses, and searches companies.

[Installation](#installation) · [Operations](#operations) · [Credentials](#credentials) · [Compatibility](#compatibility) · [Usage](#usage) · [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation, and install the package `n8n-nodes-peoplesearch`.

## Operations

**Person**
- **Search**: count the people who match a description and preview a few of them. Free. Returns one item: `total` (how many match), `summary` (how the description was read) and `previews` (masked name, title, industry, company size, location).
- **Unlock Many**: unlock the full profiles of up to 100 people who match a description, optionally with their verified work emails. 1 credit a person new to your account, 1 more for each email found. Turn on **Only New People** in a workflow that runs on a schedule: it skips people you have unlocked before, so each run brings the next ones.
- **Get Work Email**: look up the verified work email of a person unlocked before. 1 credit, refunded when none is found.

**Email**
- **Find by Name**: a person's verified work email from their first name, last name and company (website or name). 2 credits, refunded when none is found.
- **Verify**: check whether an email address will deliver. 1 credit.

**Company**
- **Company & Domain Intel**: pull live website emails, phones, tech stack, WHOIS age, MX/SPF/DMARC, and open jobs (1 credit).
- **Domain WHOIS & Age**: read authoritative RDAP/WHOIS registrar, creation date, age, expiry, and nameservers (1 credit).
- **Email Provider & DNS**: detect Google Workspace, Microsoft 365, Mimecast, Proofpoint, SPF senders, and DMARC (1 credit).
- **Open Job Openings**: pull open roles from Greenhouse, Lever, Ashby, Workable, or SmartRecruiters (1 credit).
- **Search**: companies that fit a description (industry, place, size, keywords). Free.
- **Tech Stack Detector**: identify CMS, ecommerce, analytics, CRM, payments, CDN, and frameworks live (1 credit).
- **Website Contacts**: crawl homepage, contact, about, and legal pages for emails, phones, and socials (1 credit).

## Credentials

You need a PeopleSearch.im account and an API key:

1. Sign up at [peoplesearch.im](https://peoplesearch.im). New accounts get free credits; your first search is free.
2. Open the [Developers page](https://peoplesearch.im/developers) and create an API key.
3. In n8n, add a **PeopleSearch.im API** credential and paste the key. n8n checks it against your credit balance.

## Compatibility

Built and tested with n8n 1.x (n8n nodes API version 1). The node is declarative and has no runtime dependencies.

## Usage

- **Lead list in a sheet:** Manual Trigger, then PeopleSearch.im (Person, Unlock Many, "VPs of Sales at SaaS companies in Germany", 25 people, with emails), then Google Sheets (Append Row).
- **Enrich new CRM contacts:** your CRM's trigger, then PeopleSearch.im (Email, Find by Name) with the contact's first name, last name and company website, then update the contact with `email`.
- **Clean a list before sending:** a list of addresses, then PeopleSearch.im (Email, Verify), then an IF node on `verdict` equal to `deliverable`.
- **Ready-to-import Q1 workflow templates (Import from URL in n8n):**
  - Target-account morning research: `https://peoplesearch.im/n8n/account-research-google-sheets.json`
  - Hiring-signal recruiting pipeline (ATS jobs -> hiring managers & emails): `https://peoplesearch.im/n8n/hiring-signal-recruiting-pipeline.json`
  - Tech-stack ICP outbound pipeline (live tech stack -> decision makers & emails): `https://peoplesearch.im/n8n/tech-stack-icp-outbound.json`
  - Domain intelligence sheet enrichment (contacts, tech, WHOIS, MX, jobs): `https://peoplesearch.im/n8n/domain-intel-google-sheets.json`

Searching is free; credits are spent only on people unlocked and emails found. Anyone can ask to be left out at peoplesearch.im/opt-out.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [PeopleSearch.im API reference](https://peoplesearch.im/developers)
- [Pricing](https://peoplesearch.im/pricing)

## Pricing

- **Free starter credits:** every new account starts with 10 free credits (searching and previews are free).
- **Pay-as-you-go credit packs:** from $5 Trial (100 credits), $19 Starter (500 credits), $50 Scale (1,800 credits), $150 Agency (5,600 credits), up to $299 Enterprise Bulk (11,000 credits). Credits are valid for 12 months from purchase, and new accounts get +50% bonus credits on their first pack within 7 days.
- **Monthly Rollover Plans:** Starter ($19/mo for 600 credits), Growth ($49/mo for 1,800 credits), or Agency ($149/mo for 6,000 credits). Unused credits roll over every month.

See the step-by-step [n8n enrichment guide](https://peoplesearch.im/developers/n8n), downloadable [workflow templates](https://peoplesearch.im/developers/templates), or compare options on [peoplesearch.im/pricing](https://peoplesearch.im/pricing).
