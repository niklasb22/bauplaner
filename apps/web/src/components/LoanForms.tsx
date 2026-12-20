import {
  addMonths,
  berlinDate,
  formatCents,
  initialRate,
  type LoanBooking,
  type LoanInfo,
  type LoanTerms,
  loanBalance,
  loanKinds,
  monthlyRate,
} from "@bauplaner/core";
import {
  Alert,
  Button,
  Checkbox,
  Divider,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useState } from "react";
import { formatMoney, moneyInput } from "../format.ts";

const percentage = { ...moneyInput, decimalScale: 4, suffix: " %", max: 100 };
const dateProps = { valueFormat: "DD.MM.YYYY", placeholder: "TT.MM.JJJJ", clearable: true };
const emptyTerms = (): LoanTerms => {
  const start = berlinDate();
  return {
    bank: "",
    bezeichnung: "",
    summe: 0,
    rate: 0,
    sollzins: 0,
    effektivzins: null,
    start,
    bindungBis: addMonths(start, 120),
    bereitAb: null,
    bereitZins: 0,
    methode: "30/360",
    tilgungAb: null,
    sonderMinimum: 0,
    sonderProzent: null,
    sonderNachVollauszahlung: false,
    notiz: "",
  };
};

export function TermsForm({
  initial,
  save,
  pending,
}: {
  initial?: LoanTerms;
  save: (terms: LoanTerms) => void;
  pending: boolean;
}) {
  const [t, set] = useState(initial ?? emptyTerms);
  const [tilgung, setTilgung] = useState<number | string>(
    initial ? Number(initialRate(initial).toFixed(4)) : 2,
  );
  const [manual, setManual] = useState(!!initial);
  const change = (changes: Partial<LoanTerms>) => set((prev) => ({ ...prev, ...changes }));
  const rate = manual ? t.rate : monthlyRate(t.summe, t.sollzins, Number(tilgung));
  const date = (key: "start" | "bindungBis" | "bereitAb" | "tilgungAb", label: string, required = false) => (
    <DateInput
      {...dateProps}
      label={label}
      required={required}
      value={t[key] || null}
      onChange={(v) => {
        if (key === "start" && v && t.start && !initial) {
          change({
            start: v,
            bindungBis: t.bindungBis === addMonths(t.start, 120) ? addMonths(v, 120) : t.bindungBis,
          });
        } else change({ [key]: v ?? (key === "start" || key === "bindungBis" ? "" : null) });
      }}
    />
  );
  return (
    <Stack
      component="form"
      onSubmit={(e) => {
        e.preventDefault();
        save({ ...t, rate });
      }}
    >
      <SimpleGrid cols={{ base: 1, xs: 2 }}>
        <TextInput
          label="Bank"
          required
          value={t.bank}
          onChange={(e) => change({ bank: e.currentTarget.value })}
        />
        <TextInput
          label="Bezeichnung"
          placeholder="z. B. Variante A"
          value={t.bezeichnung}
          onChange={(e) => change({ bezeichnung: e.currentTarget.value })}
        />
        <NumberInput
          {...moneyInput}
          required
          label="Darlehenssumme"
          value={t.summe || ""}
          onChange={(v) => change({ summe: Number(v) })}
        />
        {date("start", "Zusage / geplanter Beginn", true)}
        <NumberInput
          {...percentage}
          required
          label="Sollzins p. a."
          value={t.sollzins}
          onChange={(v) => change({ sollzins: Number(v) })}
        />
        <NumberInput
          {...percentage}
          label="Effektivzins p. a. laut Angebot"
          value={t.effektivzins ?? ""}
          onChange={(v) => change({ effektivzins: v === "" ? null : Number(v) })}
        />
        {date("bindungBis", "Zinsbindung bis", true)}
        <Select
          label="Zinsmethode"
          allowDeselect={false}
          value={t.methode}
          data={["30/360", "ACT/365", "ACT/360"]}
          onChange={(v) => change({ methode: v as LoanTerms["methode"] })}
        />
      </SimpleGrid>
      <Divider label="Rückzahlung" />
      <Checkbox
        label="Monatsrate direkt eingeben"
        checked={manual}
        onChange={(e) => {
          if (!manual) change({ rate });
          else if (t.summe) setTilgung(Number(initialRate(t).toFixed(4)));
          setManual(e.currentTarget.checked);
        }}
      />
      <SimpleGrid cols={{ base: 1, xs: 2 }}>
        {manual ? (
          <NumberInput
            {...moneyInput}
            required
            label="Monatsrate"
            value={t.rate || ""}
            onChange={(v) => change({ rate: Number(v) })}
          />
        ) : (
          <NumberInput
            {...percentage}
            required
            label="Anfängliche Tilgung p. a."
            value={tilgung}
            onChange={setTilgung}
          />
        )}
        {date("tilgungAb", "Erster Ratenmonat (optional)")}
      </SimpleGrid>
      <Text size="sm">
        Monatsrate <b>{formatMoney(rate)}</b>
        {t.summe > 0 &&
          manual &&
          " · Rechnerische Anfangstilgung " +
            initialRate(t).toLocaleString("de", { maximumFractionDigits: 3 }) +
            " %"}{" "}
        · Ohne Startdatum beginnt die Tilgung im Monat nach Vollauszahlung.
      </Text>
      {t.summe > 0 && rate <= (t.summe * t.sollzins) / 1200 && (
        <Alert color="orange">Die Monatsrate deckt bei Vollauszahlung keine laufende Tilgung ab.</Alert>
      )}
      <Divider label="Bereitstellung und Sondertilgung" />
      <SimpleGrid cols={{ base: 1, xs: 2 }}>
        <NumberInput
          {...percentage}
          label="Bereitstellungszins pro Monat"
          value={t.bereitZins}
          onChange={(v) => change({ bereitZins: Number(v) })}
        />
        {date("bereitAb", "Bereitstellungszinsen ab", t.bereitZins > 0)}
        <NumberInput
          {...percentage}
          label="Sondertilgung pro Jahr"
          placeholder="Ohne Grenze"
          description="Anteil der Darlehenssumme, 0 verbietet Sondertilgungen"
          value={t.sonderProzent ?? ""}
          onChange={(v) => change({ sonderProzent: v === "" ? null : Number(v) })}
        />
        <NumberInput
          {...moneyInput}
          label="Minimum je Sondertilgung"
          value={t.sonderMinimum}
          onChange={(v) => change({ sonderMinimum: Number(v) })}
        />
      </SimpleGrid>
      <Checkbox
        label="Sondertilgung erst im Folgemonat der Vollauszahlung"
        checked={t.sonderNachVollauszahlung}
        onChange={(e) => change({ sonderNachVollauszahlung: e.currentTarget.checked })}
      />
      <Textarea
        label="Notiz"
        autosize
        value={t.notiz}
        onChange={(e) => change({ notiz: e.currentTarget.value })}
      />
      <Button type="submit" loading={pending}>
        Konditionen speichern
      </Button>
    </Stack>
  );
}

export function BookingForm({
  loan,
  initial,
  save,
  pending,
}: {
  loan: LoanInfo;
  initial: LoanBooking;
  save: (booking: LoanBooking) => void;
  pending: boolean;
}) {
  const [entry, set] = useState(initial);
  const change = (changes: Partial<LoanBooking>) => set((e) => ({ ...e, ...changes }));
  const t = loan.konditionen;
  const balance = loanBalance(loan, entry.datum || berlinDate());
  const max =
    entry.art === "auszahlung" ? balance.abrufbar : entry.art === "sondertilgung" ? balance.rest : undefined;
  return (
    <Stack
      component="form"
      onSubmit={(e) => {
        e.preventDefault();
        save(entry);
      }}
    >
      <Select
        label="Buchungsart"
        allowDeselect={false}
        data={Object.entries(loanKinds).map(([value, label]) => ({ value, label }))}
        value={entry.art}
        onChange={(v) => change({ art: v as LoanBooking["art"], betrag: v === "rate" ? t.rate : 0 })}
      />
      <DateInput
        {...dateProps}
        required
        minDate={t.start}
        maxDate={t.bindungBis}
        label="Wertstellung"
        value={entry.datum || null}
        onChange={(v) => change({ datum: v ?? "", geplant: entry.geplant || (!!v && v > berlinDate()) })}
      />
      <NumberInput
        {...moneyInput}
        required
        label="Betrag"
        value={entry.betrag || ""}
        onChange={(v) => change({ betrag: Number(v) })}
      />
      {!("id" in initial) && max !== undefined && (
        <Text size="sm" c="dimmed">
          Gebuchter Stand vor dieser Eingabe · {entry.art === "auszahlung" ? "Abrufbar" : "Restschuld"}{" "}
          {formatCents(max)}
        </Text>
      )}
      {entry.art === "rate" && (
        <Text size="sm">
          Die Rate begleicht zuerst offene Sollzinsen. Der Rest tilgt das Darlehen. Bereitstellungszinsen
          separat buchen.
        </Text>
      )}
      {entry.art === "sondertilgung" && (
        <Text size="sm">
          Die Sondertilgung reduziert die Restschuld ab dem Folgetag. Bei Verrechnung zum Monatsende den
          letzten Kalendertag wählen.
        </Text>
      )}
      {!("id" in initial) && (entry.art === "zinsen" || entry.art === "bereitstellung") ? (
        <Button
          variant="light"
          onClick={() =>
            change({ betrag: (entry.art === "zinsen" ? balance.sollOffen : balance.bereitOffen) / 100 })
          }
        >
          Offenen Zinsbetrag übernehmen
        </Button>
      ) : null}
      <TextInput
        label="Verwendungszweck / Notiz"
        value={entry.notiz}
        onChange={(e) => change({ notiz: e.currentTarget.value })}
      />
      <Checkbox
        label="Nur planen"
        description="Geplante Beträge ändern den Ist-Stand nicht."
        checked={entry.geplant}
        onChange={(e) => change({ geplant: e.currentTarget.checked })}
      />
      <Button type="submit" loading={pending}>
        {entry.geplant ? "Planung speichern" : "Buchung speichern"}
      </Button>
    </Stack>
  );
}
