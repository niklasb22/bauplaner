import type { DayChat } from "@bauplaner/core";
import { Anchor, Group, Stack, Title } from "@mantine/core";
import { IconBrandWhatsapp } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { useDocumentLink } from "../documentLink.ts";
import { ChatView, chatDayAnchor } from "./ChatView.tsx";

/** Die WhatsApp-Nachrichten eines Tages erscheinen von selbst im Tagebuch. */
export function DayChats({ chats, datum }: { chats: DayChat[]; datum: string }) {
  const documentLink = useDocumentLink();
  if (chats.length === 0) return null;
  return (
    <>
      <Title order={4}>WhatsApp</Title>
      {chats.map((chat) => (
        <Stack key={chat.dokumentId} gap={4}>
          <Group gap={6} wrap="nowrap">
            <IconBrandWhatsapp size={18} aria-hidden style={{ flexShrink: 0 }} />
            <Anchor
              size="sm"
              fw={500}
              style={{ overflowWrap: "anywhere" }}
              renderRoot={(props) => (
                <Link {...props} {...documentLink(chat.dokumentId)} hash={chatDayAnchor(datum)} />
              )}
            >
              {chat.titel}
            </Anchor>
          </Group>
          <ChatView messages={chat.nachrichten} days={false} />
        </Stack>
      ))}
    </>
  );
}
