import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import { createTheme, MantineProvider, MultiSelect, Select } from "@mantine/core";
import { DatesProvider } from "@mantine/dates";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import "dayjs/locale/de";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { fuzzyOptions } from "./fuzzy.ts";
import { BUILD, persister } from "./offline.ts";
import { router } from "./router.tsx";
import "./app.css";

// Damit eingetippte Daten im Format TT.MM.JJJJ verstanden werden.
dayjs.extend(customParseFormat);

const selection = { searchable: true, filter: fuzzyOptions, nothingFoundMessage: "Keine Treffer" };
const theme = createTheme({
  components: {
    Select: Select.extend({ defaultProps: selection }),
    MultiSelect: MultiSelect.extend({ defaultProps: selection }),
  },
});

// "always": Ohne Netz soll ein Fehler erscheinen statt stumm zu warten. Geladenes bleibt dabei sichtbar.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { networkMode: "always", retry: 1, gcTime: Number.POSITIVE_INFINITY },
    mutations: { networkMode: "always" },
  },
});

const persistence = {
  persister,
  buster: BUILD,
  maxAge: 30 * 24 * 60 * 60 * 1000,
  // Auch behalten, was beim letzten Auffrischen nicht erreichbar war.
  dehydrateOptions: {
    shouldDehydrateQuery: (query: { state: { data: unknown } }) => query.state.data !== undefined,
  },
};

// Nur im fertigen Build. Browser erlauben das nur unter https oder localhost.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js");
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <PersistQueryClientProvider client={queryClient} persistOptions={persistence}>
        <DatesProvider settings={{ locale: "de" }}>
          <RouterProvider router={router} />
        </DatesProvider>
      </PersistQueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
