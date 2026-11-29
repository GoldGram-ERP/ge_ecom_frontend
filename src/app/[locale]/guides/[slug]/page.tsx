import type { Metadata } from "next";
import { localePath } from "@/i18n";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SiteHeader } from "@/components/header-client";
import { articleBody, articleTitle, guidePath } from "@/components/home-sections";
import { EntryFaq, EntryHeadCode, entryH1, JsonLd } from "@/components/seo-blocks";
import { fmt, hasLocale } from "@/i18n";
import { withHeadingIds } from "@/lib/toc";
import { cairoDate } from "@/lib/format";
import { articleBodyHtml, articleImage } from "@/lib/images";
import { SITE_URL, absoluteUrl, breadcrumbList, routeParams, siteImage } from "@/lib/seo";
import { getArticleBySlug, getBusiness, getSeoEntry, priceVars } from "@/lib/seo-data";
import { seoMetadata } from "@/lib/seo-page";
import { getArticle, getArticles } from "@/lib/server-api";
import { getTexts } from "@/lib/site-texts";
import type { Article } from "@/lib/types";

/**
 * A guide by its slug (PG-12). On a backend without slugs yet, the listing links by id, so a
 * number still finds its guide; once the guide has a slug, only the slug answers.
 */
const findGuide = cache(async (slug: string): Promise<Article | null> => {
  const bySlug = await getArticleBySlug(slug);
  if (bySlug) return bySlug;
  if (!/^\d+$/.test(slug)) return (await getArticles()).find((a) => a.slug === slug) ?? null;
  const byId = await getArticle(slug);
  return byId && !byId.slug ? byId : null;
});

const excerpt = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

// Built on the first visit and cached like every public page (TEC-02): without this list the page
// would be rendered on every request.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/[locale]/guides/[slug]">): Promise<Metadata> {
  const { locale, query, slug } = await routeParams(params);
  if (!hasLocale(locale)) return {};
  const article = await findGuide(slug);
  if (!article) return {};
  const image = article.imageIds[0] ? SITE_URL + articleImage(article, article.imageIds[0]) : undefined;
  return seoMetadata({
    locale,
    query,
    path: guidePath(article),
    type: "guide",
    entryType: "guide",
    key: article.slug || String(article.id),
    vars: { ...priceVars(null, locale), name: articleTitle(article, locale), title: articleTitle(article, locale), excerpt: excerpt(articleBody(article, locale)) },
    image,
    ogType: "article",
  });
}

export default async function GuidePage({ params }: PageProps<"/[locale]/guides/[slug]">) {
  const { locale, slug } = await routeParams(params);
  if (!hasLocale(locale)) notFound();
  const article = await findGuide(slug);
  if (!article) notFound();
  const key = article.slug || String(article.id);
  const [t, entry, business] = await Promise.all([getTexts(locale), getSeoEntry("guide", key), getBusiness()]);
  const title = articleTitle(article, locale);
  const brand = { "@type": "Organization", name: business.siteName[locale], url: SITE_URL };
  // NAV-04: a table of contents from the body's h2 headings, a byline, and links on to the main pages.
  const body = withHeadingIds(articleBodyHtml(articleBody(article, locale), article));

  return (
    <div className="page buy-page">
      {/* Article data (SCH-07) and its trail; text goes through jsonLd, which escapes "<". */}
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: title,
            datePublished: article.publishedAt,
            dateModified: entry?.updatedAt && entry.updatedAt > article.publishedAt ? entry.updatedAt : article.publishedAt,
            inLanguage: locale === "ar" ? "ar-EG" : "en",
            mainEntityOfPage: absoluteUrl(locale, guidePath(article)),
            ...(article.imageIds[0] ? { image: [SITE_URL + articleImage(article, article.imageIds[0])] } : {}),
            author: brand,
            publisher: { ...brand, logo: { "@type": "ImageObject", url: siteImage(business.logoPngUrl) || `${SITE_URL}/logo.png` } },
          },
          breadcrumbList([
            { name: t.pdp.home, path: "/", locale },
            { name: t.nav.guides, path: "/guides", locale },
            { name: entry?.breadcrumbLabel?.[locale] || title, path: guidePath(article), locale },
          ]),
        ]}
      />
      <EntryHeadCode entry={entry} />
      <SiteHeader />
      <div className="band-off">
        <div className="wrap">
          <article className="art-body" style={{ paddingTop: "var(--s8)" }}>
            <Link href={localePath(locale, `/guides`)}>{t.articles.back}</Link>
            <h1>{entryH1(entry, locale, title)}</h1>
            <p className="art-byline">
              {fmt(t.articles.by, { name: business.siteName[locale] })} · <time dateTime={article.publishedAt}>{cairoDate(article.publishedAt, locale)}</time>
            </p>
            {body.headings.length >= 2 ? (
              <nav className="art-toc" aria-label={t.articles.toc}>
                <p className="art-toc-title">{t.articles.toc}</p>
                <ol>
                  {body.headings.map((h) => (
                    <li key={h.id}>
                      <a href={`#${h.id}`}>{h.text}</a>
                    </li>
                  ))}
                </ol>
              </nav>
            ) : null}
            {/* Images live inline inside the body; no separate gallery, so nothing shows twice. */}
            {/* Body is sanitized on the server (fixed tag/style allowlist); safe to render. */}
            <div className="art-html" dangerouslySetInnerHTML={{ __html: body.html }} />
            <nav className="art-related" aria-label={t.articles.related}>
              <h2>{t.articles.related}</h2>
              <ul>
                {t.articles.links.map(([label, path]) => (
                  <li key={path}>
                    <Link href={localePath(locale, path)}>{label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          </article>
          <EntryFaq entry={entry} locale={locale} title={t.pages.faqTitle} />
        </div>
      </div>
    </div>
  );
}
