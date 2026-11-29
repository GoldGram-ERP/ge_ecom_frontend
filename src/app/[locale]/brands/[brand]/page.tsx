import type { Metadata } from "next";
import { absoluteUrl, breadcrumbList, itemListJsonLd, routeParams } from "@/lib/seo";
import { productName } from "@/lib/format";
import { localePath } from "@/i18n";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/header-client";
import { ShopGrid } from "@/components/ShopGrid";
import { hasLocale } from "@/i18n";
import { brandList } from "@/lib/analytics";
import { getTexts } from "@/lib/site-texts";
import { getPricesOrNull, getProducts } from "@/lib/server-api";
import { getSeoEntry, priceVars } from "@/lib/seo-data";
import { seoMetadata } from "@/lib/seo-page";
import { EntryFaq, EntryHeadCode, entryH1, EntryIntro, JsonLd } from "@/components/seo-blocks";

// A brand's own page: every piece that brand makes. /en/brands/btc, /ar/brands/btc.
// Built on the first visit and cached like every public page (TEC-02): without this list the page
// would be rendered on every request.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/[locale]/brands/[brand]">): Promise<Metadata> {
  const { locale, query, brand } = await routeParams(params);
  if (!hasLocale(locale)) return {};
  const product = (await getProducts()).find((p) => p.manufacturerSlug === brand);
  if (!product) return {};
  const name = locale === "ar" ? product.manufacturerAr : product.manufacturerEn;
  const prices = await getPricesOrNull();
  return seoMetadata({ locale, query, path: `/brands/${brand}`, type: "brand", entryType: "brand", key: brand, vars: { ...priceVars(prices, locale), name, brand: name } });
}

export default async function BrandPage({ params }: PageProps<"/[locale]/brands/[brand]">) {
  const { locale, brand } = await routeParams(params);
  if (!hasLocale(locale)) notFound();
  const [t, entry] = await Promise.all([getTexts(locale), getSeoEntry("brand", brand)]);
  const products = (await getProducts()).filter((p) => p.manufacturerSlug === brand);
  if (products.length === 0) notFound();
  const name = locale === "ar" ? products[0].manufacturerAr : products[0].manufacturerEn;

  return (
    <div className="page buy-page">
      {/* Brand, its trail and its pieces (PG-10). */}
      <JsonLd
        data={[
          { "@context": "https://schema.org", "@type": "Brand", name, url: absoluteUrl(locale, `/brands/${brand}`) },
          breadcrumbList([
            { name: t.pdp.home, path: "/", locale },
            { name: t.brands.title, path: "/brands", locale },
            { name: entry?.breadcrumbLabel?.[locale] || name, path: `/brands/${brand}`, locale },
          ]),
          itemListJsonLd(locale, products.map((p) => ({ name: productName(p, locale), path: `/shop/${p.slug}` }))),
        ]}
      />
      <SiteHeader />
      <div className="band-off">
        <div className="wrap">
          <section style={{ paddingTop: "var(--s8)" }}>
            <div className="shop-preset">
              <h1>{entryH1(entry, locale, name)}</h1>
              <Link href={localePath(locale, `/brands`)}>{t.brands.title}</Link>
            </div>
            <EntryHeadCode entry={entry} />
            <EntryIntro entry={entry} locale={locale} />
            <ShopGrid products={products} initial="all" list={brandList(brand, products[0].manufacturerEn)} />
            <EntryFaq entry={entry} locale={locale} title={t.pages.faqTitle} />
            <p className="buy-note">{t.shop.note}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
