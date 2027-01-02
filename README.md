# n8n-nodes-peoplesearch

This is an n8n community node. It lets you use [PeopleSearch.im](https://peoplesearch.im) in your n8n workflows.

Give it a job title and a list of companies, or a description such as "Heads of Talent at fintech companies in London", and it brings back the people with their current title, company, location, LinkedIn URL and verified work email, one row a person. It also finds the work email or the LinkedIn profile of someone you already have, checks whether an email address will deliver, and reads live company data.

[Installation](#installation) · [Operations](#operations) · [Credentials](#credentials) · [Compatibility](#compatibility) · [Usage](#usage) · [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation, and install the package `n8n-nodes-peoplesearch`.

## Operations

**Person**
- **Find at a Company**: the people in a role at each company of your list, with their verified work emails (up to 10 at each). Takes a website or a name per row. 1 credit a person new to your account, 1 more for each email found.
- **Find Many**: up to 100 people who match a description, with their verified work emails. Same credits. Turn on **Only New People** in a workflow that runs on a schedule: it skips people you already have, so each run brings the next ones.
- **Find LinkedIn Profile**: a person's LinkedIn profile from their name and company. 2 credits, refunded when none is found.
- **Get by LinkedIn URL**: reads the profile behind a LinkedIn link: current job, company, work history, schools and skills. 2 credits, refunded when it cannot be read.
- **Get Work Email**: the verified work email of a person you found before without it. 1 credit, refunded when none is found.
- **Preview**: count the people who match a description and see a few of them with their names hidden. Free.

**Email**
- **Find by Name**: a person's verified work email from their first name, last name and company (website or name). 2 credits, refunded when none is found.
- **Find by LinkedIn URL**: the verified work email behind a LinkedIn profile link. 3 credits, refunded when none is found.
- **Verify**: check whether an email address will deliver. 1 credit.

**Company**
- **Company & Domain Intel**: pull live website emails, phones, tech stack, WHOIS age, MX/SPF/DMARC, and open jobs (1 credit).
- **Domain WHOIS & Age**: read authoritative RDAP/WHOIS registrar, creation date, age, expiry, and nameservers (1 credit).
- **Email Provider & DNS**: detect Google Workspace, Microsoft 365, Mimecast, Proofpoint, SPF senders, and DMARC (1 credit).
- **Open Jobs**: pull open roles from Greenhouse, Lever, Ashby, Workable, or SmartRecruiters (1 credit).
- **Search**: companies that fit a description (industry, place, size, keywords). Free.
- **Tech Stack Detector**: identify CMS, ecommerce, analytics, CRM, payments, CDN, and frameworks live (1 credit).
- **Website Contacts**: crawl homepage, contact, about, and legal pages for emails, phones, and socials (1 credit).

## Credentials

1. Open [peoplesearch.im/developers/n8n](https://peoplesearch.im/developers/n8n#api-keys) and create a free account. It comes with 10 credits, and your API key is waiting on that page.
2. In n8n, add a **PeopleSearch.im API** credential and paste the key. n8n checks it against your credit balance.

## Compatibility

Built and tested with n8n 1.x and 2.x (n8n nodes API version 1). No runtime dependencies. Workflows built on versions before 0.3.0 keep the shape of data they were built on.

## Usage

- **One role at a list of companies:** a sheet with a company website in each row, then PeopleSearch.im (Person, Find at a Company, job titles "head of sales or VP sales", 2 people each), then Google Sheets (Append Row).
- **Lead list in a sheet:** Manual Trigger, then PeopleSearch.im (Person, Find Many, "VPs of Sales at SaaS companies in Germany", 25 people), then Google Sheets (Append Row).
- **Enrich new CRM contacts:** your CRM's trigger, then PeopleSearch.im (Email, Find by Name) with the contact's first name, last name and company website, then update the contact with `email`.
- **Clean a list before sending:** a list of addresses, then PeopleSearch.im (Email, Verify), then an IF node on `verdict` equal to `deliverable`.

**Long lists.** The node works through your rows a few at a time. When a row cannot be answered, or the credits run out partway, everything found so far is still given back, and each row that was not reached says why in `reason`. So does a person whose email was not looked up because the credits or the free lookups ran out. A row for which nobody was found says so too, with `found` set to false (switch that off with **Say Why When Nobody Is Found**).

**Ready workflows** (Import from URL in n8n):

- Target-account morning research: `https://peoplesearch.im/n8n/account-research-google-sheets.json`
- Hiring-signal recruiting pipeline (ATS jobs -> hiring managers & emails): `https://peoplesearch.im/n8n/hiring-signal-recruiting-pipeline.json`
- Tech-stack ICP outbound pipeline (live tech stack -> decision makers & emails): `https://peoplesearch.im/n8n/tech-stack-icp-outbound.json`
- Domain intelligence sheet enrichment (contacts, tech, WHOIS, MX, jobs): `https://peoplesearch.im/n8n/domain-intel-google-sheets.json`

Previews are free; credits are spent only on people and emails found. Anyone can ask to be left out at peoplesearch.im/opt-out.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [PeopleSearch.im API reference](https://peoplesearch.im/developers)
- [Pricing](https://peoplesearch.im/pricing)

## Pricing

- **Free starter credits:** every new account starts with 10 free credits (previews are free).
- **Pay-as-you-go credit packs:** from $5 Trial (100 credits), $19 Starter (500 credits), $50 Scale (1,800 credits), $150 Agency (5,600 credits), up to $299 Enterprise Bulk (11,000 credits). Credits are valid for 12 months from purchase, and new accounts get +50% bonus credits on their first pack within 7 days.
- **Monthly Rollover Plans:** Starter ($19/mo for 600 credits), Growth ($49/mo for 1,800 credits), or Agency ($149/mo for 6,000 credits). Unused credits roll over for up to 12 months.

See the step-by-step [n8n enrichment guide](https://peoplesearch.im/developers/n8n), downloadable [workflow templates](https://peoplesearch.im/developers/templates), or compare options on [peoplesearch.im/pricing](https://peoplesearch.im/pricing).

## Q1 2027 Measured Accuracy & Multi-Assistant Ecosystem

- **Measured production accuracy (30d ending 2 Jan 2027, n=1,000 searches / 953 email lookups):** **85.7%** plain-English search match rate (**89.0%** industry+geo+role, **88.0%** company+role), **53.4%** live SMTP-verified work-email hit rate (**61.1%** Recruiting/HR, **60.0%** C-Suite), and **71,035 automatic 1-credit miss refunds** (`0` net email credits when no verified email is found). Full dataset: [Zenodo DOI 10.5281/zenodo.25889070](https://doi.org/10.5281/zenodo.25889070).
- **Verified n8n Cloud node:** `n8n-nodes-peoplesearch@0.3.1` (install directly from the n8n Cloud node panel or Settings > Community Nodes).
- **Also available across Claude, Perplexity, Gemini CLI, Cursor & AWS:** [Remote MCP Server](https://peoplesearch.im/mcp) (`im.peoplesearch/email-finder` v1.10.2 on Official MCP Registry), [Claude/Perplexity/Gemini Starter Kit](https://github.com/founden-bot/peoplesearch-claude-gemini-perplexity-kit), [AWS Marketplace](https://peoplesearch.im/developers/aws-marketplace), and [Global A2A Registry](https://www.a2a-registry.org/agent/im.peoplesearch.peoplesearchim).
