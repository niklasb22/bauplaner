import type { TimelineEntry } from "@bauplaner/core";
import {
  Alert,
  AppShell,
  Button,
  Container,
  Group,
  NavLink,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { IconAddressBook, IconBook, IconHistory, IconListTree, IconSettings } from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  redirect,
  retainSearchParams,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { query, useProject, useStand } from "./api.ts";
import { formatTime } from "./components/History.tsx";
import { ContactsPage } from "./pages/ContactsPage.tsx";
import { DayPage } from "./pages/DayPage.tsx";
import { DiaryPage } from "./pages/DiaryPage.tsx";
import { PositionsPage } from "./pages/PositionsPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { TimelinePage } from "./pages/TimelinePage.tsx";

const NAV = [
  { to: "/tagebuch", label: "Tagebuch", icon: IconBook },
  { to: "/positionen", label: "Positionen", icon: IconListTree },
  { to: "/kontakte", label: "Kontakte", icon: IconAddressBook },
  { to: "/zeitachse", label: "Zeitachse", icon: IconHistory },
  { to: "/einstellungen", label: "Einstellungen", icon: IconSettings },
] as const;

/** Lädt alle Ansichten neu, sobald sich irgendwo etwas ändert (auch über MCP). */
function useLiveUpdates() {
  const client = useQueryClient();
  useEffect(() => {
    const events = new EventSource("/api/events");
    events.onmessage = () => void client.invalidateQueries();
    events.onopen = () => void client.invalidateQueries();
    return () => events.close();
  }, [client]);
}

function StandBanner({ stand }: { stand: number }) {
  const navigate = useNavigate();
  const entry = useQuery({
    queryKey: ["zeitachse_lesen", "stand", stand],
    queryFn: () => query<TimelineEntry[]>("zeitachse_lesen", { limit: 1, vorSeq: stand + 1 }),
  });
  const time = entry.data?.[0]?.zeitpunkt;
  return (
    <Alert color="yellow" mb="md">
      <Group justify="space-between">
        <Text size="sm">
          <b>Stand vom {time ? formatTime(time) : "…"}</b> (nur ansehen)
        </Text>
        <Button size="xs" onClick={() => void navigate({ to: ".", search: { stand: undefined } })}>
          Zum aktuellen Stand
        </Button>
      </Group>
    </Alert>
  );
}

function Layout() {
  useLiveUpdates();
  const project = useProject();
  const stand = useStand();
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <AppShell
      header={{ height: 52 }}
      navbar={{ width: 220, breakpoint: "sm", collapsed: { mobile: true } }}
      footer={{ height: { base: 60, sm: 0 } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" gap="sm" wrap="nowrap">
          <Title order={4}>Bauplaner</Title>
          <Text c="dimmed" truncate>
            {project.data?.name}
          </Text>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            component={Link}
            to={to}
            label={label}
            active={path.startsWith(to)}
            leftSection={<Icon size={18} />}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <Container size="md" p={0}>
          {stand !== undefined && <StandBanner stand={stand} />}
          <Outlet />
        </Container>
      </AppShell.Main>
      <AppShell.Footer hiddenFrom="sm">
        <Group h="100%" grow gap={0}>
          {NAV.map(({ to, label, icon: Icon }) => (
            <UnstyledButton
              key={to}
              component={Link}
              to={to}
              h="100%"
              c={path.startsWith(to) ? "blue" : "dimmed"}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon size={20} />
              <Text size="xs">{label}</Text>
            </UnstyledButton>
          ))}
        </Group>
      </AppShell.Footer>
    </AppShell>
  );
}

const rootRoute = createRootRoute({
  component: Layout,
  validateSearch: (search: Record<string, unknown>): { stand?: number } => ({
    stand: typeof search.stand === "number" ? search.stand : undefined,
  }),
  // Der gewählte Datenstand bleibt beim Wechseln der Seite erhalten.
  search: { middlewares: [retainSearchParams(["stand"])] },
});

const page = (path: string, component: () => React.JSX.Element) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

const routeTree = rootRoute.addChildren([
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    beforeLoad: () => {
      throw redirect({ to: "/tagebuch" });
    },
  }),
  page("/tagebuch", DiaryPage),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/tagebuch/$datum",
    component: DayPage,
    validateSearch: (search: Record<string, unknown>): { notiz?: string } => ({
      notiz: typeof search.notiz === "string" ? search.notiz : undefined,
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/positionen",
    component: PositionsPage,
    validateSearch: (search: Record<string, unknown>): { position?: string } => ({
      position: typeof search.position === "string" ? search.position : undefined,
    }),
  }),
  page("/kontakte", ContactsPage),
  page("/zeitachse", TimelinePage),
  page("/einstellungen", SettingsPage),
]);

export const router = createRouter({ routeTree });
