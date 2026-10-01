// The resources index and the frame around an article. The article text itself is Markdown in
// src/content/resources/<locale>/. Source-list labels come from ui.sources.
export const resources = {
  meta: {
    title: 'Resources',
    description:
      'Practical articles on EU AI Act Article 50 transparency obligations, with dated links to official European Commission sources.',
  },
  hero: {
    eyebrow: 'Resources',
    title: 'Practical reading on Article 50.',
    lede: 'Plain-language articles on AI Act transparency obligations, each with a visible review date and links to official sources.',
  },
  index: {
    articlesTitle: 'Articles',
    /** Followed by a space and the date. */
    lastReviewed: 'Last reviewed',
  },
  article: {
    breadcrumb: 'Resources',
    lastReviewed: 'Last reviewed',
    published: 'Published',
    by: 'By',
    callout: {
      title: 'Not legal advice',
      text: 'This article is educational. It explains the text of Article 50 and official European Commission material as of the review date above. It does not assess any specific system and is not legal advice.',
    },
    cta: {
      review: 'Request an Article 50 review',
      training: 'Team training',
    },
  },
} as const;
