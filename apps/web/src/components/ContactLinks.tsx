import { mailHref, telHref } from "@bauplaner/core";
import { Anchor, Group } from "@mantine/core";
import { IconMail, IconPhone } from "@tabler/icons-react";

/** Anklickbare Rufnummer und E-Mail-Adresse: Anruf beginnen bzw. Mail schreiben. */
export function ContactLinks({ telefon, email }: { telefon: string; email: string }) {
  const tel = telHref(telefon);
  const mail = mailHref(email);
  if (!telefon && !email) return null;
  const entry = (text: string, href: string | null, icon: React.ReactNode) =>
    text && (
      <Anchor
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
      {entry(telefon, tel, <IconPhone size={16} aria-hidden />)}
      {entry(email, mail, <IconMail size={16} aria-hidden />)}
    </Group>
  );
}
