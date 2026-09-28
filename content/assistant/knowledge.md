# ActEvidence AI assistant: knowledge file

<!--
The only content the AI assistant answers from (docs/ARCHITECTURE.md, "AI assistant"). The API
compiles this file in; web/scripts/assistant-knowledge.mjs checks it in every build.

Format:
- "## Pages": the site paths the assistant may name (one "- /path/ : title" per line).
- "## Site copy": short sections taken from the published pages. Keep them in step with the site.
- "## FAQ": one "### Question" per entry, followed by these metadata lines, then the answer:
    - id: short-kebab-id
    - reviewed: true | false             (owner review of the answer)
    - reviewer: name                     (who reviewed it)
    - reviewed_on: YYYY-MM-DD
    - legal_review: required | not required
    - legal_reviewed_on: YYYY-MM-DD      (Av. Elif Özel Yücetürk; required entries only)
  Metadata lines are removed before the text reaches the model.

A production build with PUBLIC_ENV__ASSISTANT=1 fails while any entry is unreviewed, or needs a legal
review that has no date. The API refuses to start in production with CHAT_ENABLED=true for the same
reason.
-->

## Pages

- /article-50-review/ : Article 50 Review
- /team-training/ : Team Training
- /sample-report/ : Sample report
- /resources/article-50-in-practice/ : Article 50 in practice
- /about/ : About
- /contact/ : Contact
- /privacy/ : Privacy
- /assistant/how-it-works/ : How our AI assistant works

## Site copy

### What ActEvidence is

ActEvidence is an independent education and review service focused on EU AI Act Article 50 transparency
for customer-facing AI. It teaches teams about the transparency obligations and reviews customer-facing
AI systems against the relevant Article 50 questions, documents what it observes and recommends practical
next steps. ActEvidence is not a law firm, a certification body or a notified body, and is not
affiliated with the European Commission. It does not issue compliance certificates or legal opinions.
Legal conclusions stay with the customer's legal counsel. ActEvidence is a brand of Blockforge Akademi
Eğitim Ltd. Şti. (Ankara, Türkiye).

### The Article 50 Review

A scoped, human-reviewed Article 50 transparency review of one customer-facing AI system or flow. A
person, not a tool, reviews what users actually see. Starting price: €490 for one system or flow,
subject to scope confirmation; the scope check confirms the system, the flow, the channels and the final
price. Examples of one system or flow: the chat assistant on a help centre (web and mobile app), a voice
agent answering a support line, an in-product feature that generates images for users, a newsletter on
matters of public interest drafted with AI.

What the customer receives: scope and role assumptions; the reviewed user-facing flow; evidence notes;
the relevant Article 50 questions (and the ones set aside, with the reason); prioritised actions; and a
review call to walk through the findings.

How it runs: scope check (the customer describes the system; ActEvidence confirms the scope, the role
assumptions and the price in writing), review (the agreed flow is walked as a user would, on the agreed
channels, recording evidence at each step), report (findings and evidence, structured like the sample
report), review call. Timing for each step is agreed during the scope check.

What is needed from the customer: access to the user-facing flow as a user would see it (for example a
public URL or a staging environment), a short description of the system, the vendor or model it relies
on and the markets it serves, and a contact who can answer product questions. No source code,
production credentials or personal data are needed.

What it is not: an educational and technical readiness review. It is not legal advice, not a formal
audit and not a compliance certificate, and it does not determine whether an organisation complies with
the AI Act.

Optional implementation support (for example reviewing revised disclosure wording or re-checking the
flow after release) is scoped and priced separately.

### Team Training

An applied Article 50 workshop for product, engineering, UX and design, customer support, marketing and
content, and compliance teams. Modules: provider and deployer roles; AI interaction disclosure;
synthetic-content marking; the narrow cases (emotion recognition, biometric categorisation, deepfakes,
public-interest text); a practical scenario exercise; an action plan. Delivered in English or Turkish;
length, group size and format are agreed in advance. The workshop is education, not legal advice.

### Article 50 basics, as the site explains them

Article 50 of the EU AI Act sets out transparency obligations for certain AI systems. Some obligations
fall on providers of AI systems and others on deployers; the same company can be both. It covers four
situations: AI systems that interact directly with people (providers); synthetic audio, image, video or
text, which must be marked in a machine-readable format (providers); emotion recognition and biometric
categorisation (deployers); deepfakes and AI-generated text published to inform the public on matters of
public interest (deployers). There are exceptions, for example where it is obvious that someone is
interacting with an AI system, or where AI-generated text has undergone human review or editorial
control. The information must be given in a clear and distinguishable manner at the latest at the time
of the first interaction or exposure. According to the European Commission, Article 50 applies from
2 August 2026; a limited grace period applies only to the marking obligation in Article 50(2), for AI
systems placed on the market before 2 August 2026, whose providers must comply from 2 December 2026.
The full guide is at /resources/article-50-in-practice/.

## FAQ

### What does ActEvidence do?
- id: what-we-do
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: not required
- legal_reviewed_on:

ActEvidence offers two services on EU AI Act Article 50 transparency: the Article 50 Review, a scoped,
human-reviewed review of one customer-facing AI system or flow, and Team Training, an applied workshop
for the teams who ship customer-facing AI. Both are educational and technical. They are not legal
advice.

### How much does an Article 50 review cost?
- id: pricing
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: not required
- legal_reviewed_on:

The review starts from €490 for one system or flow, subject to scope confirmation. The scope check
confirms the system, the flow, the channels and the final price in writing before any work starts.
Optional implementation support is scoped and priced separately.

### What is a scope check?
- id: scope-check
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: not required
- legal_reviewed_on:

It is the first step. You describe the AI system and where your users encounter it. ActEvidence replies
with the proposed scope, the role assumptions (for example whether you act as provider, deployer or
both) and the price, in writing.

### What counts as one system or flow?
- id: one-system
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: not required
- legal_reviewed_on:

For example: the chat assistant on your help centre, on web and in the mobile app; a voice agent
answering your support line; an in-product feature that generates images for users; or a newsletter on
matters of public interest drafted with AI. The scope check confirms what is included.

### What do I receive at the end of a review?
- id: deliverables
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: not required
- legal_reviewed_on:

A written findings and evidence report with the scope and role assumptions, the reviewed user-facing
flow, evidence notes, the relevant Article 50 questions, and prioritised actions, followed by a review
call with your team. You can see the structure in the sample report at /sample-report/.

### How long does a review take?
- id: timing
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: not required
- legal_reviewed_on:

The timing for each step (scope check, review, report and review call) is agreed with you during the
scope check. The website does not give a fixed duration.

### What do you need from us for a review?
- id: what-we-need
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: not required
- legal_reviewed_on:

Access to the user-facing flow as a user would see it (for example a public URL or a staging
environment), a short description of the system, the vendor or model it relies on and the markets it
serves, and a contact who can answer product questions. No source code, production credentials or
personal data are needed. Please do not send credentials by email or in this chat.

### Is the review legal advice or a compliance certificate?
- id: not-legal-advice
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: required
- legal_reviewed_on:

No. The Article 50 Review is an educational and technical readiness review. It is not legal advice, not
a formal audit and not a compliance certificate, and it does not determine whether an organisation
complies with the AI Act. For legal conclusions, consult qualified legal counsel.

### What is the Team Training workshop?
- id: training
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: not required
- legal_reviewed_on:

An applied, scenario-based Article 50 workshop for product, engineering, UX, support, marketing and
compliance teams. It covers provider and deployer roles, AI interaction disclosure, synthetic-content
marking, the narrow cases, a practical scenario exercise and an action plan. It is delivered in English
or Turkish, and the length, group size and format are agreed in advance.

### What is Article 50 of the EU AI Act about?
- id: article-50-overview
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: required
- legal_reviewed_on:

Article 50 sets out transparency obligations for certain AI systems. As the ActEvidence guide explains
it, it covers four situations: AI systems that interact directly with people, synthetic content that
must be marked in a machine-readable format, emotion recognition and biometric categorisation, and
deepfakes or AI-generated text published to inform the public on matters of public interest. Some
obligations fall on providers and others on deployers. The guide is at
/resources/article-50-in-practice/. Whether it applies to a specific system is a question for your
legal counsel.

### When does Article 50 apply?
- id: article-50-timing
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: required
- legal_reviewed_on:

According to the European Commission, Article 50 applies from 2 August 2026. The Commission describes a
limited grace period only for the machine-readable marking obligation in Article 50(2), for AI systems
placed on the market before 2 August 2026: their providers must comply from 2 December 2026.

### What is the difference between a provider and a deployer?
- id: provider-deployer
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: required
- legal_reviewed_on:

Article 50 places some obligations on providers of AI systems and others on deployers, and the AI Act
defines both terms. The same company can be one, the other, or both: for example, a business that
builds a chat assistant on a third-party model and offers it under its own name. A review writes this
down as an explicit assumption to check with your legal counsel; this assistant cannot decide it for
you.

### Can you tell me whether my product complies with Article 50?
- id: no-verdicts
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: required
- legal_reviewed_on:

No. This assistant cannot give legal advice or say whether a company, product or system complies with
the law. The Article 50 Review is an educational and technical review that documents what users see and
which questions are relevant, as a starting point for a conversation with your legal counsel. For
questions about your case, please email barbaros@actevidence.tech.

### What happens to what I type in this chat?
- id: chat-data
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: required
- legal_reviewed_on:

The conversation stays in your browser tab's memory and is gone when you close the tab. ActEvidence does
not store the content of messages; the server keeps only counts and error codes. Each message is sent
to the model provider, Anthropic, to generate the answer. Please do not share personal or confidential
information. Details are at /assistant/how-it-works/ and in the privacy notice at /privacy/.

### How can I talk to a person?
- id: contact
- reviewed: false
- reviewer:
- reviewed_on:
- legal_review: not required
- legal_reviewed_on:

Email barbaros@actevidence.tech. For a review, include which AI system or flow you want reviewed and
where your users encounter it; for a workshop, who will attend, which products are in focus and your
preferred language.
