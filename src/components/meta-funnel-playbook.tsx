export function MetaFunnelPlaybook() {
  const stages = [
    {
      name: "TOF · Reach new potential customers",
      audience:
        "Test broad or Advantage+ acquisition, relevant interest hypotheses, and eligible lookalikes from a high-quality seed. Compare these approaches rather than assuming one always wins.",
      creative:
        "Test distinct hooks, offers, copy, images and videos. Your 3–5 ads per test is a starting point only when the budget can give each a useful sample.",
      check:
        "Judge acquisition using the actual business result and downstream quality—not cheap clicks alone. Reuse proven concepts, but preserve a control when testing expansion.",
    },
    {
      name: "MOF · Help interested people decide",
      audience:
        "Consider website visitors, Instagram/Facebook engagement and video-view audiences. Your 30–180-day windows are examples: choose recency based on the buying cycle and eligible audience size.",
      creative:
        "Address objections with product demonstrations, comparisons, reviews, FAQs and proof. Match the ad promise to the destination.",
      check:
        "Check audience overlap, exclusions and frequency. A small warm audience may not justify a separate campaign; splitting it too finely can restrict delivery.",
    },
    {
      name: "BOF · Remove friction close to conversion",
      audience:
        "Consider recent product visitors, add-to-cart and checkout audiences where those events and audiences are available. A 30-day window is a starting hypothesis.",
      creative:
        "Use relevant catalog/product ads, clear shipping and returns, trustworthy proof and an appropriate offer. For leads, make the form and follow-up expectations clear.",
      check:
        "Test the actual checkout or form journey. Exclude recent purchasers when the goal is new purchases; use separate retention messaging if repeat purchases are appropriate.",
    },
  ];
  return (
    <details
      id="meta-funnel-playbook"
      className="nre-meta-section mt-5 scroll-mt-6 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
    >
      <summary className="cursor-pointer text-lg font-bold">
        Funnel playbook · turn an insight into a test
      </summary>
      <p className="mt-3 text-sm leading-relaxed text-dash-ink-secondary">
        Adapted from your TOF / MOF / BOF framework. This is an optional
        planning guide, not a finding that your account is missing these
        campaigns. We cannot infer funnel stages, audience eligibility or
        exclusions from campaign names.
      </p>
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {stages.map((s) => (
          <article
            key={s.name}
            className="min-w-0 rounded-xl border border-dash-border bg-dash-bg p-4"
          >
            <h3 className="font-bold">{s.name}</h3>
            <p className="mt-3 text-sm leading-relaxed">
              <strong>Audience hypothesis: </strong>
              {s.audience}
            </p>
            <p className="mt-3 text-sm leading-relaxed">
              <strong>Message to test: </strong>
              {s.creative}
            </p>
            <p className="mt-3 text-sm leading-relaxed">
              <strong>Before expanding: </strong>
              {s.check}
            </p>
          </article>
        ))}
      </div>
      <div className="mt-4 rounded-xl border border-dash-border p-3 text-sm leading-relaxed">
        <strong>Also plan for measurement and retention.</strong> Confirm event
        quality, consent, attribution windows, conversion lag, margins or
        qualified-lead value, sales follow-up and repeat-purchase behavior. Do
        not sum attributed conversions across different attribution systems. Audience membership
        and lookalike availability depend on Meta eligibility and the data you
        are entitled to use. A simpler consolidated structure may be a better
        control than three separate funnel campaigns.
      </div>
    </details>
  );
}
