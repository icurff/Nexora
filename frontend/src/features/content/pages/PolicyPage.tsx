import { ChevronRight } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { PageBreadcrumbs } from '../../catalog/components/catalog-components.js';

export function PolicyPage() {
  const { slug = 'shipping' } = useParams();
  const data: Record<
    string,
    { title: string; intro: string; sections: [string, string][] }
  > = {
    shipping: {
      title: 'Shipping policy',
      intro:
        'Nexora strives to deliver your choices quickly and in good condition.',
      sections: [
        [
          'Delivery times',
          'Orders are usually delivered within 2–4 business days, depending on location.',
        ],
        [
          'Shipping fees',
          'A standard 1,000 ₫ delivery fee applies to each order.',
        ],
        [
          'Order tracking',
          'You can track delivery progress in My orders.',
        ],
      ],
    },
    returns: {
      title: 'Returns & refunds',
      intro: 'If a product is not right for you, we are here to help.',
      sections: [
        [
          'Return window',
          'Return requests are accepted within 7 days of delivery.',
        ],
        [
          'Conditions',
          'Products must be unused, retain their tags, and include order information.',
        ],
        [
          'Contact support',
          'Email hello@nexora.vn for help with returns.',
        ],
      ],
    },
    privacy: {
      title: 'Privacy policy',
      intro:
        'We value your privacy and personal information.',
      sections: [
        [
          'Information collected',
          'Account and delivery information is used only to support your shopping experience.',
        ],
        [
          'Data protection',
          'Nexora takes appropriate measures to protect customer information.',
        ],
        [
          'Your rights',
          'You may request to view or update your account information at any time.',
        ],
      ],
    },
    terms: {
      title: 'Shopping terms',
      intro:
        'These basic terms help make shopping clear and convenient.',
      sections: [
        [
          'Placing orders',
          'Please review your products, address and payment method before confirming.',
        ],
        [
          'Payment',
          'Prices are shown in Vietnamese dong and include applicable taxes.',
        ],
        [
          'Support',
          'Contact Nexora customer support if you need help with an order.',
        ],
      ],
    },
  };
  const policy = data[slug] ?? data.shipping;
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <PageBreadcrumbs
        items={[{ label: 'Home', to: '/' }, { label: 'Policies' }]}
      />
      <div className="mt-4 grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="h-fit rounded-xl border border-line bg-surface p-5">
          <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
            HELP
          </span>
          <h2 className="mt-1.5 text-xl font-bold tracking-tight text-ink-950">
            Policies
          </h2>
          <div className="mt-4 flex flex-col gap-1">
            <Link
              className={`flex items-center justify-between rounded-md px-3 py-2 text-sm transition-colors ${
                slug === 'shipping'
                  ? 'bg-primary-50 font-semibold text-primary-700'
                  : 'text-ink-500 hover:bg-surface-2 hover:text-ink-900'
              }`}
              to="/policies/shipping"
            >
              Shipping <ChevronRight className="size-4 shrink-0" />
            </Link>
            <Link
              className={`flex items-center justify-between rounded-md px-3 py-2 text-sm transition-colors ${
                slug === 'returns'
                  ? 'bg-primary-50 font-semibold text-primary-700'
                  : 'text-ink-500 hover:bg-surface-2 hover:text-ink-900'
              }`}
              to="/policies/returns"
            >
              Returns & refunds <ChevronRight className="size-4 shrink-0" />
            </Link>
            <Link
              className={`flex items-center justify-between rounded-md px-3 py-2 text-sm transition-colors ${
                slug === 'privacy'
                  ? 'bg-primary-50 font-semibold text-primary-700'
                  : 'text-ink-500 hover:bg-surface-2 hover:text-ink-900'
              }`}
              to="/policies/privacy"
            >
              Privacy <ChevronRight className="size-4 shrink-0" />
            </Link>
            <Link
              className={`flex items-center justify-between rounded-md px-3 py-2 text-sm transition-colors ${
                slug === 'terms'
                  ? 'bg-primary-50 font-semibold text-primary-700'
                  : 'text-ink-500 hover:bg-surface-2 hover:text-ink-900'
              }`}
              to="/policies/terms"
            >
              Terms <ChevronRight className="size-4 shrink-0" />
            </Link>
          </div>
        </aside>
        <article className="min-w-0">
          <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
            NEXORA · UPDATED 2026
          </span>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-ink-950 sm:text-4xl">
            {policy.title}
          </h1>
          <p className="mt-3 max-w-[70ch] text-sm text-ink-500">
            {policy.intro}
          </p>
          {policy.sections.map(([title, body], index) => (
            <section key={title} className="mt-8 flex gap-4">
              <span className="shrink-0 pt-1 text-xs font-bold text-ink-300">
                0{index + 1}
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-ink-900">
                  {title}
                </h2>
                <p className="mt-1.5 text-sm text-ink-500">{body}</p>
              </div>
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
