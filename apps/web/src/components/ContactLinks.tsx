import { mailHref, telHref } from "@bauplaner/core";
import { Anchor, Group } from "@mantine/core";
import { IconMail, IconPhone } from "@tabler/icons-react";

/** Anklickbare Rufnummern und E-Mail-Adressen: Anruf beginnen bzw. Mail schreiben. */
export function ContactLinks({ telefon, email }: { telefon: string[]; email: string[] }) {
  if (telefon.length === 0 && email.length === 0) return null;
  const entry = (text: string, href: string | null, icon: React.ReactNode) => (
    <Anchor
      key={text}
      component={href ? "a" : "span"}
      href={href ?? undefined}
      c={href ? undefined : "dimmed"}
      size="sm"
    >
      {/* Genug Höhe, um die Zeile am Handy sicher zu treffen. */}
      <Group gap={6} wrap="nowrap" py={6}>
        {icon}
        <span style={{ overflowWrap: "anywhere" }}>{text}</span>
      </Group>
    </Anchor>
  );
  return (
    <Group gap="lg">
      {telefon.map((t) => entry(t, telHref(t), <IconPhone size={16} aria-hidden />))}
      {email.map((e) => entry(e, mailHref(e), <IconMail size={16} aria-hidden />))}
    </Group>
  );
}
