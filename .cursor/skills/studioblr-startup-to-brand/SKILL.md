---
name: studioblr-startup-to-brand
description: Runs Studio BLR's Startup to Brand client service as part of website building. Uncovers Brand DNA, assembles a brand persona, builds user personas, optionally audits founder personal brand, then produces website-ready messaging, tone, visual identity, and information architecture. Use when offering or delivering a client website, turning a startup into a brand, defining brand DNA or a brand persona, or when the user mentions Startup to Brand, Brand DNA, brand persona, or Studio BLR brand work.
---

# Studio BLR Startup to Brand

Studio BLR client service: turn a startup into a brand, then build the website from that brand. Brand work is a required first phase of a client site, not a side document.

Source method: *From Startup to Brand: A Toolkit* (Brand DNA → Brand Persona → Content → Personal Brand → User Persona). This skill is the facilitated delivery of that method. The agent generates the content. Do not tell the client to paste a persona into ChatGPT.

Read [toolkit.md](toolkit.md) for the canonical questions. Write artifacts with [templates.md](templates.md). See [examples.md](examples.md) for the quality bar.

## When to run

Run this skill when:

- Building or scoping a client website
- The client is a startup, founder-led company, or a brand that is still thin
- The user asks for Startup to Brand, Brand DNA, brand persona, visual identity, or website copy rooted in brand

If the user asks only to implement a page and a confirmed `brand/BRAND.md` already exists, use that file and skip rediscovery.

If this workspace is Studio BLR's own site (`studioblr.com`) and the request is about a client, write artifacts in the client project. Do not restyle Studio BLR as the client.

## Stance

- Studio BLR facilitates. The client's words win.
- Draft from existing materials first. Ask only for gaps.
- Mark inferred answers as hypotheses until the client or operator confirms them.
- Do not invent USP, values, founding conviction, or user research.
- Brand persona evolves. Date the files and note what is still open.
- Website decisions must trace back to Brand DNA, a persona, or a confirmed hypothesis.

## Workflow

Copy and track:

```
Startup to Brand:
- [ ] 1. Intake
- [ ] 2. Brand DNA
- [ ] 3. User personas
- [ ] 4. Personal brand (if founder-led)
- [ ] 5. Brand persona
- [ ] 6. Brand system and website brief
- [ ] 7. Write artifacts
- [ ] 8. Build the website from the brand
```

Do not start visual design or page implementation until steps 1–7 are confirmed, unless the user explicitly asks to skip brand work.

### 1. Intake

Collect what already exists before interviewing:

- Startup name, URL, deck, one-pager, socials
- Existing logo, colors, type, photography
- Who the website is for and what it must do (enquire, apply, buy, hire, raise)
- Founder names if the brand is founder-led

If a live site or deck exists, extract draft Brand DNA answers from it and list contradictions.

Ask the operator for missing source material. If the client is not in the chat, work from the brief and label assumptions.

### 2. Brand DNA

Uncover identity with the Brand DNA questions in [toolkit.md](toolkit.md). Cover every field:

- Name
- Big picture headline
- Who the startup serves
- How people should feel
- Three public figures or influencers they wish would talk about the work
- Founding conviction (3 sentences or less)
- Top 3 challenges
- 3 audiences needed to grow (stakeholders, talent, capital, customers as relevant)
- Why this team
- What is groundbreaking
- How the future looks after success
- USP
- Top 3–5 values

Interview in small rounds. One topic per question when the brief is thin. If materials already answer a field, propose the draft and ask for confirmation.

Push weak answers. "Innovation, integrity, excellence" is not a value set. A USP that any competitor could claim is not a USP. A headline that could sit on any startup homepage is not a big-picture headline.

### 3. User personas

Create 1–3 user personas for people the website must serve. Prefer interview notes or real customer descriptions. If none exist, draft research-based hypotheses and label them as such.

Each persona uses the toolkit fields: name, age, gender, job profile, salary (when relevant), education, description, goals, challenges, how the brand fits, hashtags, interests and groups, insights, recommendations.

Write the persona as a short bio, not a job description. Replace the toolkit's leftover "How IAF fits" with "How [brand] fits".

Name one primary persona. The website is optimized for that person first.

### 4. Personal brand

Run this when the founder is the face of the company, the site will include a founder story, or the user asks for it.

Audit current public presence (LinkedIn, Instagram, site bio) against the fields in [toolkit.md](toolkit.md), then fill the refinement fields. The founder brand and the startup brand must be able to stand in the same room. Flag clashes in tone, imagery, or claims.

Skip this step for product brands with no public founder presence, and say that it was skipped.

### 5. Brand persona

Assemble the Brand Persona from Brand DNA. Do not add new claims.

| Persona block | From Brand DNA |
|---|---|
| Headline | Big picture |
| USP | USP |
| Brand DNA | Future after success; founding conviction; why this team |
| Values and associations | Values; desired feeling |
| Description | What is groundbreaking |
| Audiences | Who it serves; 3 audiences to grow |
| Interests | Public figures / influencers |
| Challenges | Top 3 challenges |

Keep the client's language where it is already sharp. Tighten only for clarity.

### 6. Brand system and website brief

Using the confirmed Brand Persona, produce the toolkit Content outputs, then translate them into a website brief.

Toolkit outputs (keep these):

1. One paragraph pitch (funder pitch when capital is an audience; otherwise the primary-audience pitch)
2. Three taglines
3. Positioning for each target audience
4. Style and tone
5. Five content types, with examples of the first three (Instagram only if social is in scope; otherwise site, email, or LinkedIn equivalents)
6. Visual identity: logo direction, palette, typography, imagery
7. Top 5 next steps, one line each

Website translation (required for this service):

- Homepage hero: headline, supporting line, primary CTA, proof
- Page list mapped to audiences and the primary user persona
- Homepage section outline
- Voice: 3 words, do/don't, sample sentences
- Visual identity specific enough to design from: named palette roles, type pairing with reasons, imagery subjects, what to avoid
- Trust and conversion: what a visitor must believe, and the proof the site can show

Visual identity must be specific to this brand. Reject generic startup defaults (Inter/cream/terracotta, purple gradient SaaS, interchangeable "modern and clean").

### 7. Write artifacts

Write these files in the client project:

```
brand/
  README.md
  dna.md
  personas.md
  personal-brand.md    # only if step 4 ran
  persona.md
  system.md
  BRAND.md             # single source of truth for the website build
```

Use [templates.md](templates.md). `BRAND.md` is the file later website work should read first.

If impeccable or another design skill expects `PRODUCT.md` / `DESIGN.md`, draft those from `brand/BRAND.md` after the brand is confirmed. Do not overwrite existing product or design files without asking.

Show the operator the Brand Persona, taglines, homepage hero, and visual direction for confirmation before building.

### 8. Build the website from the brand

After confirmation, implement the site so a visitor can feel the Brand DNA without reading the worksheet.

- Hero uses the confirmed headline or a close descendant
- Copy follows the tone and audience positioning
- Navigation and pages follow the website brief
- About / story uses conviction, team, and future-after-success
- Visual system uses the confirmed palette, type, and imagery
- Primary CTA matches the primary persona's goal
- Founder presence, if used, matches the personal brand refinement

Do not ship lorem ipsum, generic feature grids, or stock claims that the Brand DNA does not support.

## Quality bar

A pass needs all of the following:

- Every Brand DNA field is filled or explicitly marked unknown
- USP and headline could not be pasted onto a competitor site unchanged
- Brand Persona contains no claims absent from Brand DNA
- At least one user persona has goals, challenges, how the brand fits, insights, and recommendations
- Taglines, tone, and visual identity follow from the persona
- Website brief names pages, hero, CTA, and proof
- Open questions are listed, with owners

If a field is unknown, keep it unknown. Do not smooth it over with category language.
