import type { WikiLink } from "@bauplaner/core";
import { Anchor, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";

/** Die Wissenseinträge, die auf etwas verweisen. */
export function WikiLinks({ pages, title = "Erwähnt im Wissen" }: { pages: WikiLink[]; title?: string }) {
  if (pages.length === 0) return null;
  return (
    <>
      <Title order={4}>{title}</Title>
      {pages.map((page) => (
        <Anchor
          key={page.id}
          size="sm"
          renderRoot={(props) => <Link {...props} to="/wissen" search={{ seite: page.id }} />}
        >
          {page.titel}
        </Anchor>
      ))}
    </>
  );
}
