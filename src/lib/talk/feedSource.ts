/**
 * Talk reads go through the privacy views added in migration 0021
 * (community_posts_feed / post_replies_feed / post_reactions_feed), which hide
 * who wrote anonymous posts and require sign-in. Until that migration has been
 * run, the views don't exist — then we read the raw tables like before.
 */

type Kind = 'posts' | 'replies' | 'reactions';

const SOURCES: Record<Kind, { view: string; table: string }> = {
  posts: { view: 'community_posts_feed', table: 'community_posts' },
  replies: { view: 'post_replies_feed', table: 'post_replies' },
  reactions: { view: 'post_reactions_feed', table: 'post_reactions' },
};

// null = not checked yet this session.
let viewsAvailable: boolean | null = null;

export function isMissingRelation(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  return /could not find the table|does not exist/i.test(error.message ?? '');
}

export async function readFeed<T>(
  kind: Kind,
  run: (source: string) => PromiseLike<{ data: T | null; error: any }>,
): Promise<{ data: T | null; error: any }> {
  const { view, table } = SOURCES[kind];
  if (viewsAvailable !== false) {
    const res = await run(view);
    if (!isMissingRelation(res.error)) {
      if (!res.error) viewsAvailable = true;
      return res;
    }
    viewsAvailable = false;
  }
  return run(table);
}

/** Test hook. */
export function _resetFeedSource() {
  viewsAvailable = null;
}
