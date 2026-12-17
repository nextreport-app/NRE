const SOCIAL_LINKS = [
  { label: "GitHub", href: "https://github.com/nextreport", ariaLabel: "NextReport on GitHub" },
  { label: "X", href: "https://x.com/nextreportapp", ariaLabel: "X (Twitter)" },
  { label: "LinkedIn", href: "https://www.linkedin.com/company/nextreport", ariaLabel: "LinkedIn" },
  { label: "Facebook", href: "https://www.facebook.com/nextreportapp", ariaLabel: "Facebook" },
  { label: "Instagram", href: "https://www.instagram.com/nextreportapp/", ariaLabel: "Instagram" },
] as const;

function SocialIcon({ name }: { name: (typeof SOCIAL_LINKS)[number]["label"] }) {
  if (name === "Instagram") return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>;
  const paths = {
    Facebook: "M13.6 22v-9.1h3.1l.5-3.6h-3.6V7c0-1 .3-1.8 1.8-1.8h1.9V2.1c-.3 0-1.5-.1-2.8-.1-2.8 0-4.7 1.7-4.7 4.8v2.5H6.7v3.6h3.1V22z",
    X: "M18.9 2H22l-6.8 7.8L23.2 22H17l-4.8-7.3L5.8 22H2.6l7.9-9L2.8 2h6.4l4.4 6.7L18.9 2zm-1.1 18h1.7L8.3 3.9H6.5L17.8 20z",
    LinkedIn: "M5.4 7.8H1.8V22h3.6V7.8zM3.6 2a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2zM22 13.4c0-3.8-2-5.8-4.8-5.8-2.2 0-3.2 1.2-3.7 2V7.8H10V22h3.6v-7.9c0-2.1.4-4.1 2.9-4.1s2.5 2.4 2.5 4.3V22h3V13.4z",
    GitHub: "M12 .8a11.4 11.4 0 0 0-3.6 22.2c.6.1.8-.2.8-.6v-2.1c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.6-1.3-1.6-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.7 2.7 1.2 3.3.9.1-.7.4-1.2.7-1.5-2.6-.3-5.2-1.3-5.2-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.1 1.2a10.8 10.8 0 0 1 5.7 0c2.2-1.5 3.1-1.2 3.1-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.2 5.7.4.4.8 1.1.8 2.2v3.9c0 .4.2.7.8.6A11.4 11.4 0 0 0 12 .8z",
  };
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false"><path d={paths[name]}/></svg>;
}

/** Accessible social links with outlined circular brand icons. */
export function SocialLinksFooter() {
  return (
    <ul className="nre-footer-socials mt-3 flex flex-wrap gap-1" aria-label="Social media">
      {SOCIAL_LINKS.map((link) => (
        <li key={link.href}>
          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={link.ariaLabel}
            title={link.label}
            className="nre-footer-social-link"
          >
            <SocialIcon name={link.label} />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Legacy alias for the shared footer icon row. */
export function SocialLinks() {
  return <SocialLinksFooter />;
}
