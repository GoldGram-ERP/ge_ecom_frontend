import type { Metadata } from "next";
import { routeParams } from "@/lib/seo";
import { requestMetadata } from "@/lib/seo-page";
import { notFound } from "next/navigation";
import { SignInForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/AuthShell";
import { hasLocale } from "@/i18n";
import { getTexts } from "@/lib/site-texts";

// Rendered per request (it reads the visitor's request), never cached.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[locale]/sign-in">): Promise<Metadata> {
  const { locale } = await routeParams(params);
  if (!hasLocale(locale)) return {};
  return { ...(await requestMetadata(locale)), title: `${(await getTexts(locale)).auth.signInTitle} · GoldGram` };
}

export default async function SignInPage({ params, searchParams }: PageProps<"/[locale]/sign-in">) {
  const { locale } = await routeParams(params);
  if (!hasLocale(locale)) notFound();
  const t = await getTexts(locale);
  // Set when checkout sent the visitor here: go back there afterwards.
  const query = await searchParams;
  const toCheckout = query.next === "checkout";
  // A guest's order placed with an existing account's email sends that email.
  const email = typeof query.email === "string" ? query.email.slice(0, 254) : "";
  return (
    <AuthShell locale={locale} t={t} title={t.auth.signInTitle} sub={t.auth.signInSub} steps={t.auth.next.slice(1)}>
      <SignInForm toCheckout={toCheckout} initialEmail={email} />
    </AuthShell>
  );
}
