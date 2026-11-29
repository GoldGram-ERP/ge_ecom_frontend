"use client";

import Image from "next/image";
import { productImage } from "@/lib/images";
import { localePath } from "@/i18n";
import Link from "next/link";
import type { Dict, Locale } from "@/i18n";
import { artClass, artStyle, pounds, productName, productSub } from "@/lib/format";
import { LISTS, selectItem } from "@/lib/analytics";
import { useLiveProducts } from "@/lib/live-products";
import type { Product } from "@/lib/types";
import { useListView } from "./analytics";
import { CarouselScroller } from "./carousel-scroller";
import { AddButton } from "./ShopGrid";

/** Horizontal scroll-snap row of the shop's product cards, priced from the live catalogue. */
export function StarterCarousel({ products: rendered, locale, t, label }: { products: Product[]; locale: Locale; t: Dict; label: string }) {
  const products = useLiveProducts(rendered);
  useListView(LISTS.homePicks, products);
  return (
    <CarouselScroller label={label} locale={locale}>
      {products.map((p, index) => {
        const photo = p.imageIds?.[0];
        return (
          <article className="pcard" key={p.id}>
            <Link className="pc-link" href={localePath(locale, `/shop/${p.slug}`)} onClick={() => selectItem(p, LISTS.homePicks, index)}>
              {photo ? (
                <div className="pc-frame">
                  <Image className="pc-photo" src={productImage(p, photo)} alt={productName(p, locale)} width={328} height={328} sizes="210px" loading="lazy" />
                </div>
              ) : (
                <div className="niche">
                  <div className="stand" />
                  <div className="obj">
                    <div className={artClass(p.category)} style={artStyle(p.category, 0)} />
                  </div>
                </div>
              )}
              <div className="pc-name">{productName(p, locale)}</div>
              <div className="pc-sub">{productSub(p, t)}</div>
            </Link>
            <div className="pc-price">
              {pounds(p.pricePiastres)}
              <u>{t.product.egp}</u>
            </div>
            <AddButton product={p} list={LISTS.homePicks} index={index} />
          </article>
        );
      })}
    </CarouselScroller>
  );
}
