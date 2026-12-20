import type { TimelineEntry } from "@bauplaner/core";
import {
  Alert,
  AppShell,
  Button,
  Container,
  type ElementProps,
  Group,
  Menu,
  NavLink,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import {
  IconAddressBook,
  IconAffiliate,
  IconBook,
  IconBuildingBank,
  IconBulb,
  IconCalendarStats,
  IconChecklist,
  IconCoinEuro,
  IconDots,
  IconFiles,
  IconListTree,
  IconRulerMeasure,
  IconSettings,
} from "@tabler/icons-react";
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
import { forwardRef, useEffect, useState } from "react";
import { query, useProject, useStand } from "./api.ts";
import { useNoStrayDrops } from "./components/DropZone.tsx";
import { ErrorScreen } from "./components/ErrorScreen.tsx";
import { formatTime } from "./components/History.tsx";
import { SearchButton } from "./components/SearchDialog.tsx";
import { ContactsPage } from "./pages/ContactsPage.tsx";
import { CostsPage } from "./pages/CostsPage.tsx";
import { DayPage } from "./pages/DayPage.tsx";
import { DiaryPage } from "./pages/DiaryPage.tsx";
import { DocumentsPage } from "./pages/DocumentsPage.tsx";
import { GraphPage } from "./pages/GraphPage.tsx";
import { LoansPage } from "./pages/LoansPage.tsx";
import { PlansPage } from "./pages/PlansPage.tsx";
import { PositionsPage } from "./pages/PositionsPage.tsx";
import { SchedulePage } from "./pages/SchedulePage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { TasksPage } from "./pages/TasksPage.tsx";
import { TimelinePage } from "./pages/TimelinePage.tsx";
import { WikiPage } from "./pages/WikiPage.tsx";

const NAV = [
  { to: "/tagebuch", label: "Tagebuch", icon: IconBook },
  { to: "/positionen", label: "Positionen", icon: IconListTree },
  { to: "/terminplan", label: "Termine", icon: IconCalendarStats },
  { to: "/kosten", label: "Kosten", icon: IconCoinEuro },
  { to: "/kredite", label: "Kredite", icon: IconBuildingBank },
  { to: "/aufgaben", label: "Aufgaben", icon: IconChecklist },
  { to: "/plaene", label: "Pläne", icon: IconRulerMeasure },
  { to: "/dokumente", label: "Dokumente", icon: IconFiles },
  { to: "/wissen", label: "Wissen", icon: IconBulb },
  { to: "/graph", label: "Graph", icon: IconAffiliate },
  { to: "/kontakte", label: "Kontakte", icon: IconAddressBook },
  { to: "/einstellungen", label: "Einstellungen", icon: IconSettings },
] as const;

const MOBILE = 4;

interface FooterItemProps extends ElementProps<"button"> {
  label: string;
  icon: typeof IconDots;
  active: boolean;
  to?: (typeof NAV)[number]["to"];
}

/** Eintrag der Leiste unten: mit Ziel ein Link, sonst ein Knopf (für das Menü). */
const FooterItem = forwardRef<HTMLButtonElement, FooterItemProps>(
  ({ label, icon: Icon, active, to, ...rest }, ref) => (
    <UnstyledButton
      {...rest}
      ref={ref}
      {...(to && { renderRoot: (props) => <Link {...props} to={to} /> })}
      h="100%"
      c={active ? "blue" : "dimmed"}
      style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
    >
      <Icon size={20} />
      <Text size="xs">{label}</Text>
    </UnstyledButton>
  ),
);

/** Lädt alle Ansichten neu, sobald sich irgendwo etwas ändert (auch über MCP). */
function useLiveUpdates() {
  const client = useQueryClient();
  const [connected, setConnected] = useState(true);
  useEffect(() => {
    let events: EventSource;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      clearTimeout(retry);
      events?.close();
      events = new EventSource("/api/events");
      events.onmessage = () => void client.invalidateQueries();
      events.onopen = () => {
        setConnected(true);
        void client.invalidateQueries();
      };
      events.onerror = () => {
        setConnected(false);
        // Manche Browser geben nach einem Netzfehler auf, dann selbst neu verbinden.
        if (events.readyState === EventSource.CLOSED) retry = setTimeout(connect, 5000);
      };
    };
    connect();
    window.addEventListener("online", connect);
    return () => {
      window.removeEventListener("online", connect);
      clearTimeout(retry);
      events.close();
    };
  }, [client]);
  return connected;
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
  useNoStrayDrops();
  const connected = useLiveUpdates();
  const project = useProject();
  const stand = useStand();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const section = path.startsWith("/zeitachse") ? "/einstellungen" : path;
  return (
    <AppShell
      header={{ height: 52 }}
      navbar={{ width: 220, breakpoint: "sm", collapsed: { mobile: true } }}
      footer={{ height: { base: 60, sm: 0 } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" gap="sm" wrap="nowrap">
          <img src="/icon.svg" alt="" width={28} height={28} style={{ borderRadius: 6 }} />
          <Title order={4}>Bauplaner</Title>
          <Text c="dimmed" truncate flex={1}>
            {project.data?.name}
          </Text>
          <SearchButton />
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" style={{ overflowY: "auto" }}>
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            component={Link}
            to={to}
            label={label}
            active={section.startsWith(to)}
            leftSection={<Icon size={18} />}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <Container size={path === "/terminplan" || path === "/graph" ? "xl" : "md"} p={0}>
          {!connected && (
            <Alert color="orange" mb="md">
              Keine Verbindung zum Server. Angezeigt wird der zuletzt geladene Stand, zum Ändern braucht es
              die Verbindung.
            </Alert>
          )}
          {stand !== undefined && <StandBanner stand={stand} />}
          <Outlet />
        </Container>
      </AppShell.Main>
      <AppShell.Footer hiddenFrom="sm">
        <Group h="100%" grow gap={0}>
          {NAV.slice(0, MOBILE).map(({ to, label, icon }) => (
            <FooterItem key={to} label={label} icon={icon} active={section.startsWith(to)} to={to} />
          ))}
          {/* "fixed" wie die Leiste, sonst klappt das Menü am Handy über den Rand hinaus und flackert. */}
          <Menu position="top-end" floatingStrategy="fixed">
            <Menu.Target>
              <FooterItem
                label="Mehr"
                icon={IconDots}
                active={NAV.slice(MOBILE).some(({ to }) => section.startsWith(to))}
              />
            </Menu.Target>
            <Menu.Dropdown>
              {NAV.slice(MOBILE).map(({ to, label, icon: Icon }) => (
                <Menu.Item key={to} component={Link} to={to} leftSection={<Icon size={16} />}>
                  {label}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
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
    validateSearch: (
      search: Record<string, unknown>,
    ): { notiz?: string; dokument?: string; aufgabe?: string } => ({
      aufgabe: typeof search.aufgabe === "string" ? search.aufgabe : undefined,
      notiz: typeof search.notiz === "string" ? search.notiz : undefined,
      dokument: typeof search.dokument === "string" ? search.dokument : undefined,
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/terminplan",
    component: SchedulePage,
    validateSearch: (search: Record<string, unknown>): { position?: string } => ({
      position: typeof search.position === "string" ? search.position : undefined,
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/kredite",
    component: LoansPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/kosten",
    component: CostsPage,
    validateSearch: (search: Record<string, unknown>): { rechnung?: string; ansicht?: string } => ({
      rechnung: typeof search.rechnung === "string" ? search.rechnung : undefined,
      ansicht: typeof search.ansicht === "string" ? search.ansicht : undefined,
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
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/plaene",
    component: PlansPage,
    validateSearch: (search: Record<string, unknown>): { dokument?: string } => ({
      dokument: typeof search.dokument === "string" ? search.dokument : undefined,
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/dokumente",
    component: DocumentsPage,
    validateSearch: (
      search: Record<string, unknown>,
    ): { dokument?: string; angebot?: string; rechnung?: string } => ({
      dokument: typeof search.dokument === "string" ? search.dokument : undefined,
      rechnung: typeof search.rechnung === "string" ? search.rechnung : undefined,
      angebot: typeof search.angebot === "string" ? search.angebot : undefined,
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/wissen",
    component: WikiPage,
    validateSearch: (search: Record<string, unknown>): { seite?: string } => ({
      seite: typeof search.seite === "string" ? search.seite : undefined,
    }),
  }),
  page("/graph", GraphPage),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/aufgaben",
    component: TasksPage,
    validateSearch: (search: Record<string, unknown>): { aufgabe?: string } => ({
      aufgabe: typeof search.aufgabe === "string" ? search.aufgabe : undefined,
    }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/kontakte",
    component: ContactsPage,
    validateSearch: (search: Record<string, unknown>): { kontakt?: string; dokument?: string } => ({
      dokument: typeof search.dokument === "string" ? search.dokument : undefined,
      kontakt: typeof search.kontakt === "string" ? search.kontakt : undefined,
    }),
  }),
  page("/zeitachse", TimelinePage),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/einstellungen",
    component: SettingsPage,
    validateSearch: (search: Record<string, unknown>): { dokument?: string } => ({
      dokument: typeof search.dokument === "string" ? search.dokument : undefined,
    }),
  }),
]);

export const router = createRouter({ routeTree, defaultErrorComponent: ErrorScreen });
