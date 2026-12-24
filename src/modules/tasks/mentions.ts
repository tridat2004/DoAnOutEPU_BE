const MAX_MENTIONS = 20;

/** User IDs in the mention tags the comment editor writes: <span data-type="mention" data-id="..."> */
export function mentionedUserIds(html: string): string[] {
  const ids = (html.match(/<span\b[^>]*>/gi) ?? [])
    .filter((tag) => /\sdata-type="mention"/i.test(tag))
    .map((tag) => /\sdata-id="([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})"/i.exec(tag)?.[1])
    .filter((id): id is string => !!id)
    .map((id) => id.toLowerCase());
  return [...new Set(ids)].slice(0, MAX_MENTIONS);
}
