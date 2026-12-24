export const areCompatibleCarSlugs = (
  pageSlug: string | null | undefined,
  resolvedSlug: string | null | undefined,
): boolean => {
  if (!pageSlug || !resolvedSlug) return true;
  const page = pageSlug.toLowerCase();
  const resolved = resolvedSlug.toLowerCase();
  return page === resolved || page.startsWith(`${resolved}-`) || resolved.startsWith(`${page}-`);
};
