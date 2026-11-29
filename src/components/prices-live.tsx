"use client";

import Image from "next/image";
import { productImage } from "@/lib/images";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { MiniArt } from "@/components/chrome";
import { GoldCalculator } from "@/components/GoldCalculator";
import { FaqList } from "@/components/home-client";
import { PriceChart } from "@/components/PriceChart";
import { fmt, localePath } from "@/i18n";
import { cairoDate, cairoTime, changeLine, changeToday, karatLabel, pounds, poundsParts, productName, productSub, weightText } from "@/lib/format";
import { LISTS, selectItem } from "@/lib/analytics";
import { useLivePrices } from "@/lib/live-prices";
import { useLiveProducts } from "@/lib/live-products";
import { isWearable, type PriceHistory, type Prices, type Product } from "@/lib/types";
import { useListView } from "./analytics";
import { useI18n } from "./Providers";

/** A sentence whose {placeholders} are filled with elements: the numbers keep their own font. */
function rich(template: string, values: Record<string, ReactNode>): ReactNode[] {
  return template.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? <b key={i}>{values[part]}</b> : part));
}

/** What to buy at today's price: 24K bars of 1, 5 and 10 g and the gold pound, when the catalogue has them. */
function picks(products: Product[]): Product[] {
  const sold = products.filter((p) => p.inStock !== false);
  const bar = (grams: number) => sold.find((p) => p.karat === 24 && p.weightGrams === grams && p.category !== "coin" && !isWearable(p.category));
  const pound = sold.find((p) => p.category === "coin" && p.weightGrams === 8);
  return [bar(1), bar(5), bar(10), pound].filter((p): p is Product => Boolean(p));
}

/** Prices older than a day count as stale (PG-02). */
const STALE_MS = 24 * 60 * 60 * 1000;

/** The last point of each Cairo day, newest first. */
function dailyLast(points: PriceHistory["points"]): PriceHistory["points"] {
  const byDay = new Map<string, PriceHistory["points"][number]>();
  for (const point of points) {
    if (point.buyPiastres <= 0) continue;
    const day = new Date(point.at).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
    byDay.set(day, point);
  }
  return [...byDay.values()].reverse();
}

export function GoldPricesView({
  initial,
  history,
  silverHistory,
  products: rendered,
  h1,
  intro,
  weights = [],
  faq,
  children,
}: {
  initial: Prices;
  history: PriceHistory;
  silverHistory: PriceHistory;
  products: Product[];
  /** The SEO entry's H1, when set (DSH-01). */
  h1?: string;
  /** Server-rendered: the entry's intro text, then its FAQ at the end. */
  intro?: ReactNode;
  /** Bar prices by weight (PG-02): each row links to its weight page. */
  weights?: { slug: string; label: string; fromPiastres: number }[];
  /** The entry's FAQ, in place of the built-in questions when set. */
  faq?: { q: string; a: string }[];
  children?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const { prices } = useLivePrices({ prices: initial });
  const products = useLiveProducts(rendered);
  const k24 = prices?.karats.find((k) => k.karat === 24) ?? prices?.karats[0];
  const k21 = prices?.karats.find((k) => k.karat === 21) ?? prices?.karats[0];
  const ounce = prices?.units.find((u) => u.unit === "ounce");
  const today = (pct: number) => changeLine(pct, locale, "");
  // PG-02: prices not published for a day are stale. The board's "today" change is then 0%, so the
  // change shown is against the last publish before the current one (every karat moves with the 21K
  // master, so one percentage serves them all), and the page says how old the prices are.
  const publishedAt = prices ? new Date(prices.updatedAt) : null;
  const [now] = useState(() => Date.now());
  const stale = publishedAt !== null && now - publishedAt.getTime() > STALE_MS;
  const goldSince = stale && prices ? changeToday(history.points, prices.master.buyPiastres, publishedAt) : null;
  const pctOf = (pct: number) => (stale ? (goldSince ?? 0) : pct);
  // The board carries no silver percentage; compute it as the backend does for gold.
  const silverPct = prices ? changeToday(silverHistory.points, prices.silver.buyPiastres, stale ? publishedAt! : undefined) : null;
  const silver = silverPct === null ? null : today(silverPct);
  // Units are priced from a karat, so they move with it: the ounce with 24K, the pound with 21K.
  const unitChange = (unit: "ounce" | "pound") => pctOf(unit === "ounce" ? (k24?.changePct ?? 0) : (k21?.changePct ?? 0));
  const unitName = (u: Prices["units"][number]) => `${u.unit === "ounce" ? t.board.ounce : t.board.pound} · ${fmt(t.board.unitWeight, { w: weightText(u.weightGrams) })}`;
  const toBuy = picks(products);
  useListView(LISTS.pricesBars, toBuy);

  if (!prices || !k24 || !k21) return null;

  return (
    <div className="band-off pr-band">
      <div className="wrap">
        <nav className="pr-crumb" aria-label={t.prices.crumbGold}>
          <Link href={localePath(locale, ``)}>{t.prices.crumbHome}</Link>
          <span aria-hidden="true">›</span>
          <span aria-current="page">{t.prices.crumbGold}</span>
        </nav>

        <section className="pr-head">
          <h1>{h1 || t.prices.titleEgypt}</h1>
          <p className="pr-summary">
            {rich(t.prices.summary, {
              k24: poundsParts(k24.buyPiastres).full,
              k21: poundsParts(k21.buyPiastres).full,
              time: cairoTime(prices.updatedAt),
            })}
          </p>
          <p className="pr-updated">
            <span className="live" />
            {fmt(t.prices.updated, { time: cairoTime(prices.updatedAt), date: cairoDate(prices.updatedAt, locale) })}
          </p>
          {stale ? <p className="pr-note pr-stale" role="note">{fmt(t.prices.staleNote, { date: cairoDate(prices.updatedAt, locale) })}</p> : null}
          {intro}
        </section>

        <div className="pr-layout">
          <section className="pr-main" aria-labelledby="pr-karats">
            <h2 id="pr-karats">{t.prices.karatsTitle}</h2>
            <table className="pr-table pr-karats">
              <thead>
                <tr>
                  <th scope="col">{t.board.perGram}</th>
                  <th scope="col">{t.prices.colBuy}</th>
                  <th scope="col">{t.prices.colSell}</th>
                  <th scope="col">{stale ? t.prices.colSince : t.prices.colToday}</th>
                </tr>
              </thead>
              <tbody>
                {prices.karats.map((k) => {
                  const change = today(pctOf(k.changePct));
                  return (
                    <tr key={k.karat}>
                      <th scope="row">{karatLabel(k.karat, t)}</th>
                      <td>{poundsParts(k.buyPiastres).full}</td>
                      <td>{poundsParts(k.sellPiastres).full}</td>
                      <td className={`pr-today${change.down ? " down" : ""}`}>{change.text}</td>
                    </tr>
                  );
                })}
                {prices.units.map((u) => {
                  const change = today(unitChange(u.unit));
                  return (
                    <tr key={u.unit}>
                      <th scope="row">{unitName(u)}</th>
                      <td>{pounds(u.buyPiastres)}</td>
                      <td>{pounds(u.sellPiastres)}</td>
                      <td className={`pr-today${change.down ? " down" : ""}`}>{change.text}</td>
                    </tr>
                  );
                })}
                <tr>
                  <th scope="row">
                    <Link className="pr-row-link" href={localePath(locale, `/silver-price-today`)}>
                      {t.prices.silverCard}
                    </Link>
                  </th>
                  <td>{poundsParts(prices.silver.buyPiastres).full}</td>
                  <td>{poundsParts(prices.silver.sellPiastres).full}</td>
                  <td className={silver ? `pr-today${silver.down ? " down" : ""}` : "pr-today none"}>{silver ? silver.text : "—"}</td>
                </tr>
              </tbody>
            </table>
            <p className="pr-note">{t.prices.perGram} · {t.prices.goldSub}</p>
            {/* Selling back is in the app (SELL-02): the column stays, as information. */}
            <Link className="pr-row-link" href={localePath(locale, `/app`)}>
              {t.prices.sellInApp}
            </Link>
          </section>

          <aside className="pr-side">
            {ounce ? (
              <article className="pr-card main pr-ounce">
                <h2 className="pr-k">{t.prices.ounceTitle}</h2>
                <b className="pr-buy">{pounds(ounce.buyPiastres)}</b>
                <span className="pr-unit">
                  {t.board.buy} · {t.product.egp}
                </span>
                <div className="pr-pair">
                  <span>{t.board.sell}</span>
                  <em>{pounds(ounce.sellPiastres)}</em>
                </div>
                <span className={`pr-chg${today(pctOf(k24.changePct)).down ? " down" : ""}`}>{changeLine(pctOf(k24.changePct), locale, stale ? "" : t.board.todayWord).text}</span>
                <p className="pr-ounce-note">{t.prices.ounceNote}</p>
              </article>
            ) : null}
            <GoldCalculator karats={prices.karats} />
          </aside>
        </div>

        <section className="pr-sec">
          <h2>{t.prices.movementTitle}</h2>
          {/* "Today" moved: only said when today's prices are published (PG-02). */}
          {stale ? null : (
            <p className="pr-move">
              {rich(t.prices.movementLine, { c21: today(k21.changePct).text, c24: today(k24.changePct).text })}
            </p>
          )}
          <PriceChart metal="gold" initial={history} initialDays={30} initialPrices={prices} />
          {/* The chart's numbers as a table, for readers and search engines (PG-02): the last price of each day. */}
          {history.points.length > 0 ? (
            <details className="pr-history">
              <summary>{t.prices.historyTable}</summary>
              <table className="pr-table">
                <thead>
                  <tr>
                    <th scope="col">{t.prices.historyDay}</th>
                    <th scope="col">{t.prices.historyBuy}</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyLast(history.points).map((point) => (
                    <tr key={point.at}>
                      <th scope="row">{cairoDate(point.at, locale)}</th>
                      <td>{poundsParts(point.buyPiastres).full}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ) : null}
        </section>

        {weights.length > 0 ? (
          <section className="pr-sec">
            <h2>{t.prices.weightsTitle}</h2>
            <table className="pr-table">
              <thead>
                <tr>
                  <th scope="col">{t.prices.weightCol}</th>
                  <th scope="col">{t.prices.fromCol}</th>
                </tr>
              </thead>
              <tbody>
                {weights.map((w) => (
                  <tr key={w.slug}>
                    <th scope="row">
                      <Link className="pr-row-link" href={localePath(locale, `/gold-bars/${w.slug}`)}>
                        {w.label}
                      </Link>
                    </th>
                    <td>
                      {pounds(w.fromPiastres)} <small className="egp">{t.product.egp}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        {toBuy.length > 0 ? (
          <section className="pr-sec">
            <h2>{t.prices.buyTitle}</h2>
            <div className="pr-buyrow">
              {toBuy.map((p, index) => {
                const photo = p.imageIds?.[0];
                return (
                  <Link className="pr-pick" href={localePath(locale, `/shop/${p.slug}`)} key={p.id} onClick={() => selectItem(p, LISTS.pricesBars, index)}>
                    {photo ? (
                      <span className="pr-pick-art">
                        <Image src={productImage(p, photo)} alt={productName(p, locale)} width={160} height={160} sizes="(max-width: 900px) 45vw, 210px" loading="lazy" />
                      </span>
                    ) : (
                      <MiniArt category={p.category} className="pr-pick-art" />
                    )}
                    <b>{productName(p, locale)}</b>
                    <span>{productSub(p, t)}</span>
                    <em>
                      {pounds(p.pricePiastres)} <small className="egp">{t.product.egp}</small>
                    </em>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}

        <div className="pr-sec pr-read">
          <section>
            <h2>{t.prices.driversTitle}</h2>
            {t.prices.drivers.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </section>
          <section>
            <h2>{t.prices.faqTitle}</h2>
            <FaqList items={faq?.length ? faq : t.prices.faq} id="pr-faq" />
          </section>
        </div>

        {children}

        <Link className="gold-btn pr-cta" href={localePath(locale, `/shop`)}>
          {t.prices.shop}
        </Link>

      </div>
    </div>
  );
}
