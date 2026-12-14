import { mailHref, telHref, whatsappHref } from "@bauplaner/core";
import { ActionIcon, Anchor, Group } from "@mantine/core";
import { IconBrandWhatsapp, IconMail, IconPhone } from "@tabler/icons-react";

/** Öffnet den WhatsApp-Chat mit einer Handynummer, am Handy in der App. */
function WhatsApp({ phone }: { phone: string }) {
  const href = whatsappHref(phone);
  if (!href) return null;
  return (
    <ActionIcon
      component="a"
      href={href}
      target="_blank"
      rel="noreferrer"
      variant="subtle"
      color="green"
      size="lg"
      aria-label={`WhatsApp an ${phone}`}
      title="WhatsApp"
    >
      <IconBrandWhatsapp size={18} />
    </ActionIcon>
  );
}

/** Anklickbare Rufnummern und E-Mail-Adressen: Anruf beginnen, WhatsApp öffnen bzw. Mail schreiben. */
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
      {telefon.map((t) => (
        <Group key={t} gap={2} wrap="nowrap">
          {entry(t, telHref(t), <IconPhone size={16} aria-hidden />)}
          <WhatsApp phone={t} />
        </Group>
      ))}
      {email.map((e) => entry(e, mailHref(e), <IconMail size={16} aria-hidden />))}
    </Group>
  );
}
