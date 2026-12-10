/** Names are readable context; stable IDs keep renamed or duplicate clients unambiguous. */
export const automationHref = (id: string, name: string) =>
  `/reports/automation/${encodeURIComponent(name)}?client=${encodeURIComponent(id)}`;
