// JSON-LD limited to facts we can state accurately: organisation identity and article metadata.
// No offers, ratings, reviews or credentials.
import { site } from '@/config/site';

export function organizationSchema() {
  const a = site.legalEntity.address;
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.name,
    url: site.url,
    logo: `${site.url}/icon-512.png`,
    email: site.contactEmail,
    slogan: site.tagline,
    parentOrganization: {
      '@type': 'Organization',
      legalName: site.legalEntity.name,
      address: {
        '@type': 'PostalAddress',
        streetAddress: a.street,
        addressLocality: a.locality,
        addressRegion: a.region,
        addressCountry: a.countryCode,
      },
    },
  };
}

export function articleSchema(input: {
  title: string;
  description: string;
  path: string;
  published: Date;
  modified: Date;
  authors: string[];
  /** BCP 47 tag of the article's language. */
  inLanguage: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.title,
    description: input.description,
    mainEntityOfPage: new URL(input.path, site.url).href,
    datePublished: input.published.toISOString().slice(0, 10),
    dateModified: input.modified.toISOString().slice(0, 10),
    author: input.authors.map((name) =>
      name === site.name ? { '@type': 'Organization', name, url: site.url } : { '@type': 'Person', name },
    ),
    publisher: { '@type': 'Organization', name: site.name, url: site.url },
    inLanguage: input.inLanguage,
  };
}
