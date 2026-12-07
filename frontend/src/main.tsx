import { EventDateFields } from "./event-dates";
import { TimetableOverview, TimetableManagement } from "./timetable";
import { ConfirmDialog } from "./confirm-dialog";
import { birthdayOccursOnDay } from "./birthdays";
import React, { FormEvent, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import {
  Bell,
  Baby,
  BookOpen,
  BriefcaseBusiness,
  Bus,
  Cake,
  CalendarDays,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Circle,
  Download,
  Eye,
  EyeOff,
  Clapperboard,
  Copy,
  Drama,
  Dumbbell,
  Gift,
  Home,
  House,
  LogOut,
  Menu,
  MicVocal,
  Mop,
  Music,
  Palette,
  Palmtree,
  PawPrint,
  Plane,
  Plus,
  Paperclip,
  Search,
  Share2,
  Scissors,
  ShoppingCart,
  Stethoscope,
  Tags,
  Ticket,
  Train,
  Trash2,
  Upload,
  Utensils,
  UserPlus,
  Users,
  Wrench,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  api,
  AppNotification,
  Birthday,
  CalendarEvent,
  CalendarEventAttachment,
  CalendarEventNotification,
  ChangeRequest,
  Child,
  EventType,
  getSessionUser,
  Holiday,
  Institution,
  PersonAccess,
  SearchResult,
  setCsrf,
  Stay,
  User,
} from "./api";
import "./styles.css";
import "./people.css";
import "./clipboard";
import "./theme.css";
import "./calendar.css";
import "./dashboard.css";

type Screen =
  | "home"
  | "calendar"
  | "children"
  | "people"
  | "birthdays"
  | "waste"
  | "calendarTypes"
  | "holidays"
  | "planning"
  | "settings";
type HolidayPlanningDraft = Holiday & { child_id: number | null };
type PlanningItem = HolidayPlanningDraft & {
  id: string;
  kind: "FERIEN" | "FEIERTAG" | "BRUECKENTAG" | "FREI";
  responsible_user_id: number | null;
  starts_time?: string;
  ends_time?: string;
  note?: string | null;
};
type SectionAccess = { birthdays: number[]; waste_collection: number[] };
type WasteCalendarSetting = {
  id: string | null; name: string; owner_user_id: number | null; can_manage: boolean; can_delete: boolean; hidden_for_me: boolean;
  enabled: boolean; provider: "AWIDO" | "ICAL"; customer: string; city: string;
  street: string; calendar_url: string; color: string; visible_to_user_ids: number[];
  type_colors: Record<string, string>;
  waste_types: Array<{id:string;label:string;enabled:boolean}>;
  last_sync_at: string | null; last_result: { events?: number; removed?: number; years?: number[] } | null; last_error: string | null;
};
type CalendarSourceStatus = { id: number; name: string; kind: string; active: boolean; last_sync_at: string | null; last_result: Record<string, unknown> | null; last_error: string | null };
type CalendarColorPreferences = { holiday_color: string; birthday_color: string; school_color: string; waste_color: string };
type CalendarDisplayPreferences = { show_default_care: boolean };
type CustomCalendarType = { id: string; name: string; color: string; visible_to_user_ids: number[]; editable_by_user_ids: number[]; can_create?: boolean };
type CalendarTypeSettings = { standard_type_user_ids: Record<string, number[]>; custom_types: CustomCalendarType[] };
type ApplicationMeta = {
  version: string;
  latest_version: string | null;
  update_available: boolean;
  release_url: string | null;
  repository: string | null;
  changelog: string;
  update_check_error: string | null;
};
const labels = {
  home: "Übersicht",
  calendar: "Kalender",
  children: "Kinder",
  people: "Personen",
  birthdays: "Geburtstage",
  waste: "Abfallkalender",
  calendarTypes: "Terminarten",
  holidays: "Ferien & Feiertage",
  planning: "Planung zusammenstellen",
  settings: "Einstellungen",
};
const federalStates = [
  ["BW", "Baden-Württemberg"],
  ["BY", "Bayern"],
  ["BE", "Berlin"],
  ["BB", "Brandenburg"],
  ["HB", "Bremen"],
  ["HH", "Hamburg"],
  ["HE", "Hessen"],
  ["MV", "Mecklenburg-Vorpommern"],
  ["NI", "Niedersachsen"],
  ["NW", "Nordrhein-Westfalen"],
  ["RP", "Rheinland-Pfalz"],
  ["SL", "Saarland"],
  ["SN", "Sachsen"],
  ["ST", "Sachsen-Anhalt"],
  ["SH", "Schleswig-Holstein"],
  ["TH", "Thüringen"],
];
const eventTypeLabels: Record<EventType, string> = {
  STAY: "Betreuung",
  BIRTHDAY: "Geburtstag",
  GENERAL: "Allgemein",
  SCHOOL: "Schule",
  CLEANING: "Putzfrau",
  WASTE: "Abfallkalender",
  PRIVATE: "Privat",
  OTHER: "Sonstiges",
};
const childlessEventTypes = new Set<EventType>(["BIRTHDAY", "CLEANING", "WASTE"]);
const wasteTypeLabels: Record<string, string> = {
  bio: "Bioabfall", yellow: "Gelbe Tonne", residual: "Restabfall",
  paper: "Altpapier", hazardous: "Schadstoff / Sondermüll", other: "Sonstige Abfälle",
};
const sortedEventTypes = (types: EventType[]) =>
  [...types].sort((left, right) => {
    if (left === "OTHER") return 1;
    if (right === "OTHER") return -1;
    return eventTypeLabels[left].localeCompare(eventTypeLabels[right], "de");
  });
const eventDisplayColor = (event: CalendarEvent) =>
  event.event_type === "SCHOOL"
    ? "var(--school)"
    : event.event_type === "BIRTHDAY"
      ? "var(--birthday)"
      : event.event_type === "WASTE"
        ? event.color || "var(--waste, #5C8B58)"
      : event.color || "#8B6CC1";
const eventDisplayColors = (event: CalendarEvent, people: User[]) => [
  eventDisplayColor(event),
  ...(event.participant_user_ids || [])
    .map((id) => people.find((person) => person.id === id)?.color)
    .filter((color): color is string => !!color),
];
const eventColorGradient = (event: CalendarEvent, people: User[], light = false) => {
  const colors = eventDisplayColors(event, people);
  if (colors.length === 1) return light ? `color-mix(in srgb, ${colors[0]} 20%, white)` : colors[0];
  const stops = colors.flatMap((color, index) => {
    const value = light ? `color-mix(in srgb, ${color} 20%, white)` : color;
    return [`${value} ${(index / colors.length) * 100}%`, `${value} ${((index + 1) / colors.length) * 100}%`];
  });
  return `linear-gradient(135deg, ${stops.join(", ")})`;
};
const eventTypeDisplayColor = (type: EventType) => type === "SCHOOL" ? "var(--school)" : type === "BIRTHDAY" ? "var(--birthday)" : type === "WASTE" ? "var(--waste, #5C8B58)" : type === "STAY" ? "var(--green)" : type === "CLEANING" ? "#35A853" : type === "PRIVATE" ? "#9A477E" : type === "GENERAL" ? "#8B6CC1" : "#6F63B6";

const localDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function calendarEventOccursOnDay(event: CalendarEvent, day: Date, dayEnd: Date) {
  if (event.all_day) {
    const start = event.raw_data?.all_day_start;
    const end = event.raw_data?.all_day_end_exclusive;
    if (typeof start === "string" && typeof end === "string") {
      const dayKey = localDateKey(day);
      return start <= dayKey && dayKey < end;
    }
  }
  return new Date(event.starts_at) < dayEnd && new Date(event.ends_at) > day;
}

const normalizedHolidayName = (name: string) => name
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("de-DE")
  .replace(/\b(?:gesetzlicher\s+)?feiertag\b/g, "")
  .replace(/\b(?:he|hessen)\b/g, "")
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

function holidayNamesMatch(left: string, right: string) {
  const normalizedLeft = normalizedHolidayName(left),
    normalizedRight = normalizedHolidayName(right);
  return Boolean(normalizedLeft && normalizedRight) &&
    (normalizedLeft === normalizedRight ||
      (Math.min(normalizedLeft.length, normalizedRight.length) >= 7 &&
        (normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft))));
}

function schoolEventDuplicatesHoliday(event: CalendarEvent, holidays: Array<{ name:string; starts_on:string; ends_on:string }>) {
  const eventDate = localDateKey(new Date(event.starts_at));
  return event.category === "SCHOOL" && holidays.some((holiday) =>
    holiday.starts_on <= eventDate && eventDate <= holiday.ends_on && holidayNamesMatch(event.title, holiday.name),
  );
}

function calendarEventTiming(event: CalendarEvent) {
  if (event.all_day) {
    const startKey = event.raw_data?.all_day_start;
    const endKey = event.raw_data?.all_day_end_exclusive;
    if (typeof startKey === "string" && typeof endKey === "string") {
      const start = new Date(`${startKey}T12:00:00`);
      const endExclusive = new Date(`${endKey}T12:00:00`);
      const lastDay = new Date(endExclusive);
      lastDay.setDate(lastDay.getDate() - 1);
      const format = (date: Date) => date.toLocaleDateString("de-DE");
      return `${format(start)}${localDateKey(start) === localDateKey(lastDay) ? "" : ` – ${format(lastDay)}`} · ganztägig`;
    }
    return `${new Date(event.starts_at).toLocaleDateString("de-DE")} · ganztägig`;
  }
  return `${new Date(event.starts_at).toLocaleString("de-DE")} – ${new Date(event.ends_at).toLocaleString("de-DE")}`;
}

function calendarEventTimeOnDay(event: CalendarEvent, day: Date, dayEnd: Date) {
  if (event.all_day) return "";
  const startsAt = new Date(event.starts_at);
  const endsAt = new Date(event.ends_at);
  const time = (date: Date) => date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const startsBeforeOrAtDay = startsAt.getTime() <= day.getTime();
  const endsAfterOrAtDay = endsAt.getTime() >= dayEnd.getTime();
  if (startsBeforeOrAtDay && endsAfterOrAtDay) return "ganztägig";
  if (!startsBeforeOrAtDay && endsAfterOrAtDay) return `ab ${time(startsAt)}`;
  if (startsBeforeOrAtDay && !endsAfterOrAtDay) return `bis ${time(endsAt)}`;
  return `${time(startsAt)}–${time(endsAt)}`;
}

function clientId() {
  return globalThis.crypto?.randomUUID?.() ||
    `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function Field({
  label,
  name,
  type = "text",
  required = true,
  defaultValue,
  readOnly = false,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
  readOnly?: boolean;
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const isPassword = type === "password";
  return (
    <label>
      {label}
      {isPassword ? <span className="password-input">
        <input
          name={name}
          type={passwordVisible ? "text" : "password"}
          required={required}
          defaultValue={defaultValue}
          readOnly={readOnly}
        />
        <button type="button" className="password-toggle" onClick={() => setPasswordVisible((visible) => !visible)} aria-label={passwordVisible ? `${label} ausblenden` : `${label} anzeigen`} aria-pressed={passwordVisible}>
          {passwordVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </span> : <input name={name} type={type} required={required} defaultValue={defaultValue} readOnly={readOnly} />}
    </label>
  );
}

function PasswordFields({ passwordLabel = "Passwort", confirmationLabel = "Passwort bestätigen" }: { passwordLabel?: string; confirmationLabel?: string }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const longEnough = password.length >= 12;
  const matches = confirmation.length > 0 && password === confirmation;
  return (
    <div className="password-fields">
      <label>{passwordLabel}<PasswordInput name="password" value={password} onChange={setPassword} label={passwordLabel} /></label>
      <ul className="password-requirements" aria-label="Passwortanforderungen"><li className={longEnough ? "fulfilled" : ""}>{longEnough ? <CheckCircle2 aria-hidden="true" /> : <Circle aria-hidden="true" />} Mindestens 12 Zeichen</li></ul>
      <label>{confirmationLabel}<PasswordInput name="password_confirm" value={confirmation} onChange={setConfirmation} label={confirmationLabel} /></label>
      <p className={`password-match ${matches ? "fulfilled" : ""}`} aria-live="polite">{matches ? <CheckCircle2 aria-hidden="true" /> : <Circle aria-hidden="true" />}{matches ? "Die Passwörter stimmen überein." : "Beide Passwörter müssen übereinstimmen."}</p>
    </div>
  );
}

function PasswordInput({ name, value, onChange, label }: { name: string; value: string; onChange: (value: string) => void; label: string }) {
  const [visible, setVisible] = useState(false);
  return <span className="password-input"><input name={name} type={visible ? "text" : "password"} value={value} onChange={(event) => onChange(event.target.value)} required /><button type="button" className="password-toggle" onClick={() => setVisible((current) => !current)} aria-label={visible ? `${label} ausblenden` : `${label} anzeigen`} aria-pressed={visible}>{visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</button></span>;
}

function EventColorPicker({
  initialColor,
  people,
  children,
  allowedEventTypes,
}: {
  initialColor: string;
  people: User[];
  children: Child[];
  allowedEventTypes: EventType[];
}) {
  const [value, setValue] = useState(initialColor);
  const styles = getComputedStyle(document.documentElement);
  const sessionUser = getSessionUser();
  const allowedPeople = people.filter(
    (person) =>
      person.id !== sessionUser?.id &&
      (sessionUser?.role === "ADMIN" || sessionUser?.allowed_person_color_ids?.includes(person.id)),
  );
  const typeColors: Partial<Record<EventType, string>> = {
    STAY: styles.getPropertyValue("--green").trim(),
    BIRTHDAY: styles.getPropertyValue("--birthday").trim(),
    GENERAL: "#8B6CC1",
    SCHOOL: styles.getPropertyValue("--school").trim(),
    CLEANING: "#35A853",
    WASTE: styles.getPropertyValue("--waste").trim(),
    PRIVATE: "#9A477E",
    OTHER: "#6F63B6",
  };
  const candidates: Array<[string, string]> = [
    ["Meine Farbe", sessionUser?.color || ""],
    ...allowedPeople.map((person): [string, string] => [person.display_name, person.color]),
    ...children.map((child): [string, string] => [child.display_name, child.color]),
    ...sortedEventTypes(allowedEventTypes).map((type): [string, string] => [eventTypeLabels[type], typeColors[type] || ""]),
  ];
  const presets = candidates.filter(
    ([label, color], index) =>
      /^#[0-9a-f]{6}$/i.test(color) &&
      candidates.findIndex(([candidateLabel, candidate]) => candidateLabel === label && candidate.toLowerCase() === color.toLowerCase()) === index,
  );
  return (
    <fieldset className="event-color-picker">
      <legend>Farbe</legend>
      <div className="event-color-main">
        <input aria-label="Freie Farbe auswählen" name="color" type="color" value={value} onChange={(event) => setValue(event.target.value)} />
        <code>{value.toUpperCase()}</code>
      </div>
      <div className="event-color-presets" aria-label="Vordefinierte Farben">
        {presets.map(([label, color]) => (
          <button key={`${label}-${color}`} type="button" className={value.toLowerCase() === color.toLowerCase() ? "active" : ""} title={`${label}: ${color}`} onClick={() => setValue(color)}>
            <i style={{ backgroundColor: color }} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function AudiencePicker({
  people,
  initialValues,
  privateDefault = false,
}: {
  people: User[];
  initialValues: number[] | null | undefined;
  privateDefault?: boolean;
}) {
  const currentUserId = getSessionUser()?.id;
  const selectablePeople = people.filter((person) => person.id !== currentUserId);
  const initial = (initialValues ?? (privateDefault ? [] : selectablePeople.map((person) => person.id)))
    .filter((id) => id !== currentUserId);
  const [selected, setSelected] = useState<number[]>(initial),
    [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);
  const names = selectablePeople
    .filter((person) => selected.includes(person.id))
    .map((person) => person.display_name);
  const summary =
    selected.length === selectablePeople.length && selectablePeople.length > 0
      ? "Alle Personen"
      : names.length
        ? names.join(", ")
        : "Nur ich";
  return (
    <div className="audience-field">
      <span className="audience-label">Sichtbar für</span>
      {selected.map((id) => (
        <input key={id} type="hidden" name="visible_to_user_ids" value={id} />
      ))}
      <button
        type="button"
        className="audience-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span>{summary}</span>
        <b>{selected.length || 1}</b>
      </button>
      {open && createPortal(
        <>
          <button
            type="button"
            className="audience-backdrop"
            aria-label="Auswahl schließen"
            onClick={() => setOpen(false)}
          />
          <section className="audience-popover" role="dialog" aria-label="Sichtbare Personen auswählen">
            <header>
              <strong>Sichtbar für</strong>
              <button type="button" onClick={() => setOpen(false)}>×</button>
            </header>
            <div className="audience-list">
              {selectablePeople.map((person) => (
                <label key={person.id} className="audience-person-tag" style={{"--person-color":person.color} as React.CSSProperties}>
                  <input
                    type="checkbox"
                    checked={selected.includes(person.id)}
                    onChange={(event) =>
                      setSelected((current) =>
                        event.target.checked
                          ? [...current, person.id]
                          : current.filter((id) => id !== person.id),
                      )
                    }
                  />
                  <span><i>{person.display_name.slice(0,1).toUpperCase()}</i>{person.display_name}</span>
                </label>
              ))}
            </div>
            <p>Du selbst hast immer Zugriff.</p>
            <button type="button" className="audience-done" onClick={() => setOpen(false)}>Fertig</button>
          </section>
        </>,
        document.body,
      )}
    </div>
  );
}

type PickerItem = { id: string | number; label: string; color?: string; disabled?: boolean };
function MultiSelectPicker({ title, items, values, onChange, name, hint }: { title: string; items: PickerItem[]; values: Array<string | number>; onChange?: (values: Array<string | number>) => void; name?: string; hint?: string }) {
  const [open, setOpen] = useState(false), [internal, setInternal] = useState(values);
  useEffect(() => setInternal(values), [values.map(String).join(",")]);
  const selected = onChange ? values : internal;
  const update = (next: Array<string | number>) => { if (onChange) onChange(next); else setInternal(next); };
  const labels = items.filter((item) => selected.includes(item.id)).map((item) => item.label);
  return <div className="audience-field multi-select-field"><span className="audience-label">{title}</span>
    {name && selected.map((id) => <input key={String(id)} type="hidden" name={name} value={id}/>) }
    <button type="button" className="audience-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><span>{labels.length ? labels.join(", ") : "Keine Auswahl"}</span><b>{selected.length}</b></button>
    {open && createPortal(<><button type="button" className="audience-backdrop" aria-label="Auswahl schließen" onClick={() => setOpen(false)}/><section className="audience-popover" role="dialog" aria-label={`${title} auswählen`}><header><strong>{title}</strong><button type="button" onClick={() => setOpen(false)} aria-label="Schließen">×</button></header><div className="audience-list">{items.map((item) => <label key={String(item.id)} className={item.color ? "audience-person-tag" : ""} style={item.color ? {"--person-color":item.color} as React.CSSProperties : undefined}><input type="checkbox" checked={selected.includes(item.id)} disabled={item.disabled} onChange={(event) => update(event.target.checked ? [...selected,item.id] : selected.filter((id) => id !== item.id))}/><span>{item.color && <i>{item.label.slice(0,1).toUpperCase()}</i>}{item.label}</span></label>)}</div>{hint && <p>{hint}</p>}<button type="button" className="audience-done" onClick={() => setOpen(false)}>Fertig</button></section></>, document.body)}
  </div>;
}

function ChildStar({ child }: { child: Child }) {
  return <svg className="care-child-star" viewBox="0 0 100 100" role="img" aria-label={child.display_name}>
    <title>{child.display_name}</title>
    <path fill={child.color} d="M50 2 61.5 35.2 96.7 35.9 68.6 57.2 78.8 91 50 71.4 21.2 91 31.4 57.2 3.3 35.9 38.5 35.2Z" />
    <text x="50" y="60" textAnchor="middle">{child.display_name.slice(0, 1).toUpperCase()}</text>
  </svg>;
}

function CareMarkers({ child, responsible }: { child: Child; responsible: User }) {
  return <span className="care-markers" aria-label={`${responsible.display_name} betreut ${child.display_name}`}>
    <i className="care-person-marker" style={{ backgroundColor: responsible.color }} title={responsible.display_name}>
      {responsible.display_name.slice(0, 1).toUpperCase()}
    </i>
    <ChildStar child={child} />
  </span>;
}

function AnimeIcon({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 9.5C5 5.9 7.8 3 12 3s7 2.9 7 6.5V14c0 4-3 7-7 7s-7-3-7-7Z" />
    <path d="m5.4 10 3-4 .8 3 3-4 1.1 3 2.4-2 2.9 4" />
    <path d="M8 13.5h2M14 13.5h2M10 17c1.3.8 2.7.8 4 0" />
  </svg>;
}

function EventSymbol({ eventType, title, className }: { eventType?: EventType; title: string; className?: string }) {
  if (eventType === "WASTE") return <Trash2 className={className} />;
  if (eventType === "BIRTHDAY") return <Cake className={className} />;
  if (eventType === "SCHOOL") return <BookOpen className={className} />;
  if (eventType === "CLEANING") return <Mop className={className} />;
  const value = title.toLocaleLowerCase("de-DE");
  if (/anime|manga|cosplay/.test(value)) return <AnimeIcon className={className} />;
  if (/musical|theater|theatre|oper\b|operette/.test(value)) return <Drama className={className} />;
  if (/festival|messe\b|ausstellung|event|show\b/.test(value)) return <Ticket className={className} />;
  if (/konzert|musik|chor\b|band\b|singen|gesang/.test(value)) return <Music className={className} />;
  if (/karaoke|mikrofon/.test(value)) return <MicVocal className={className} />;
  if (/kino|film|movie/.test(value)) return <Clapperboard className={className} />;
  if (/arzt|ärzt|zahnarzt|therapie|impf|klinik|krankenhaus|physio/.test(value)) return <Stethoscope className={className} />;
  if (/fußball|fussball|handball|tennis|training|sport|turnier|fitness/.test(value)) return <Dumbbell className={className} />;
  if (/einkauf|einkaufen|supermarkt|lebensmittel/.test(value)) return <ShoppingCart className={className} />;
  if (/friseur|haarschnitt|schneiden/.test(value)) return <Scissors className={className} />;
  if (/urlaub|reise|flug|fliegen|flughafen/.test(value)) return <Plane className={className} />;
  if (/restaurant|essen|frühstück|mittagessen|abendessen|brunch/.test(value)) return <Utensils className={className} />;
  if (/auto|tüv|reifen|führerschein/.test(value)) return <Car className={className} />;
  if (/werkstatt|reparatur|handwerker|wartung/.test(value)) return <Wrench className={className} />;
  if (/hund|katze|tierarzt|haustier/.test(value)) return <PawPrint className={className} />;
  if (/geschenk|bescherung|weihnacht/.test(value)) return <Gift className={className} />;
  if (/arbeit|büro|meeting|besprechung|geschäftlich/.test(value)) return <BriefcaseBusiness className={className} />;
  if (/kita|kindergarten|krabbelgruppe|baby/.test(value)) return <Baby className={className} />;
  if (/bus|busfahrt/.test(value)) return <Bus className={className} />;
  if (/zug|bahn|bahnhof/.test(value)) return <Train className={className} />;
  if (/haus|wohnung|zuhause|umzug/.test(value)) return <House className={className} />;
  return null;
}

function Setup({ done }: { done: (u: User) => void }) {
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const d = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const r = await api<{ user: User; csrf_token: string }>("/setup/admin", {
        method: "POST",
        body: JSON.stringify(d),
      });
      setCsrf(r.csrf_token);
      done(r.user);
    } catch (x) {
      setError((x as Error).message);
    }
  }
  return (
    <main className="auth">
      <section className="auth-copy">
        <span className="eyebrow">Willkommen bei FamilienPlan</span>
        <h1>
          Gemeinsam planen.
          <br />
          Ruhiger durch den Alltag.
        </h1>
        <p>
          Kalender, Betreuungszeiten und Ferien an einem sicheren Ort – für alle, die
          Familie organisieren.
        </p>
      </section>
      <form className="panel" onSubmit={submit}>
        <div className="mark">FP</div>
        <h2>Ersteinrichtung</h2>
        <p className="muted">Lege das erste Administratorkonto an.</p>
        {error && <p className="error">{error}</p>}
        <div className="grid2">
          <Field label="Benutzername" name="username" />
          <Field label="Anzeigename" name="display_name" />
        </div>
        <Field label="E-Mail-Adresse" name="email" type="email" />
        <div className="grid2">
          <Field
            label="Vorname (optional)"
            name="first_name"
            required={false}
          />
          <Field
            label="Nachname (optional)"
            name="last_name"
            required={false}
          />
        </div>
        <PasswordFields />
        <button>
          FamilienPlan einrichten <ChevronRight size={18} />
        </button>
      </form>
    </main>
  );
}

function Login({ done }: { done: (u: User) => void }) {
  const [error, setError] = useState(""), [forgotOpen,setForgotOpen]=useState(false), [forgotMessage,setForgotMessage]=useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      const r = await api<{ user: User; csrf_token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          username: f.get("username"),
          password: f.get("password"),
          remember: !!f.get("remember"),
        }),
      });
      setCsrf(r.csrf_token);
      done(r.user);
    } catch (x) {
      setError((x as Error).message);
    }
  }
  return (
    <main className="auth">
      <section className="auth-copy">
        <span className="eyebrow">FamilienPlan</span>
        <h1>
          Alles Wichtige.
          <br />
          Für alle im Blick.
        </h1>
        <p>Ein ruhiger Ort für den lebhaften Familienalltag.</p>
      </section>
      <form className="panel login" onSubmit={submit}>
        <div className="mark">FP</div>
        <h2>Schön, dass du da bist</h2>
        <p className="muted">Melde dich an, um weiterzuplanen.</p>
        {error && <p className="error">{error}</p>}
        <Field label="Benutzername" name="username" />
        <Field label="Passwort" name="password" type="password" />
        <label className="check">
          <input type="checkbox" name="remember" /> Angemeldet bleiben
        </label>
        <button>
          Anmelden <ChevronRight size={18} />
        </button>
        <button type="button" className="link-button" onClick={()=>{setForgotOpen(true);setForgotMessage("")}}>Passwort vergessen?</button>
      </form>
      {forgotOpen && <div className="modal"><form className="panel" onSubmit={async(e)=>{e.preventDefault();setError("");try{const f=new FormData(e.currentTarget);const result=await api<{message:string}>("/auth/password/forgot",{method:"POST",body:JSON.stringify({email:f.get("email")})});setForgotMessage(result.message)}catch(x){setError((x as Error).message)}}}><button type="button" className="close" onClick={()=>setForgotOpen(false)}>×</button><h2>Passwort zurücksetzen</h2><p className="muted">Du erhältst einen eine Stunde gültigen Einmal-Link. Dein bisheriges Passwort wird nicht per E-Mail versendet.</p>{error&&<p className="error">{error}</p>}{forgotMessage?<><p className="success">{forgotMessage}</p><button type="button" onClick={()=>setForgotOpen(false)}>Schließen</button></>:<><Field label="E-Mail-Adresse" name="email" type="email"/><button>Reset-Link anfordern</button></>}</form></div>}
    </main>
  );
}

function ResetPassword() {
  const token=location.pathname.split("/reset-password/")[1]||"", [message,setMessage]=useState(""), [error,setError]=useState("");
  async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setError("");const f=new FormData(e.currentTarget);try{const result=await api<{message:string}>("/auth/password/reset",{method:"POST",body:JSON.stringify({token,password:f.get("password"),password_confirm:f.get("password_confirm")})});setMessage(result.message)}catch(x){setError((x as Error).message)}}
  return <main className="auth"><section className="auth-copy"><span className="eyebrow">FamilienPlan</span><h1>Neues Passwort festlegen.</h1></section>{message?<section className="panel"><h2>Passwort geändert</h2><p className="success">{message}</p><button onClick={()=>{history.replaceState({},"","/");location.reload()}}>Zur Anmeldung</button></section>:<form className="panel" onSubmit={submit}><h2>Passwort zurücksetzen</h2><p className="muted">Der Link kann nur einmal verwendet werden.</p>{error&&<p className="error">{error}</p>}<PasswordFields passwordLabel="Neues Passwort"/><button>Passwort speichern</button></form>}</main>
}

type DashboardItem = {
  id: string;
  title: string;
  detail: string;
  startsAt: Date;
  color: string;
  kind: "Termin" | "Betreuung" | "Geburtstag";
  eventType?: EventType;
  childId?: number | null;
  responsibleUserId?: number | null;
};
type CalendarTarget = {
  kind: "event" | "stay" | "birthday";
  id: number;
  startsAt: string;
  relatedIds?: number[];
  focusOnly?: boolean;
};

function calendarTargetFromLocation(): CalendarTarget | null {
  const params = new URLSearchParams(location.search);
  const startsAt = params.get("focus_date");
  if (!startsAt) return null;
  const eventId = Number(params.get("focus_event"));
  if (Number.isFinite(eventId) && eventId > 0) {
    return { kind: "event", id: eventId, startsAt, focusOnly: true };
  }
  const stayId = Number(params.get("focus_stay"));
  return {
    kind: "stay",
    id: Number.isFinite(stayId) && stayId > 0 ? stayId : -1,
    startsAt,
    focusOnly: true,
  };
}
type DashboardConflict = {
  key: string;
  childName: string;
  firstPerson: string;
  secondPerson: string;
  startsAt: Date;
  endsAt: Date;
  stayIds: number[];
};

function Dashboard({
  children,
  people,
  openCalendar,
  openCalendarItem,
}: {
  children: Child[];
  people: User[];
  openCalendar: (target?: CalendarTarget) => void;
  openCalendarItem: (target: CalendarTarget) => void;
}) {
  const now = new Date();
  const [items, setItems] = useState<DashboardItem[]>([]),
    [conflicts, setConflicts] = useState<DashboardConflict[]>([]),
    [requests, setRequests] = useState<ChangeRequest[]>([]),
    [visibleItems, setVisibleItems] = useState(8),
    [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState("");
  const date = new Intl.DateTimeFormat("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
  const childKey = children.map((child) => child.id).join(","),
    peopleColorKey = people.map((person) => `${person.id}:${person.color}`).join(",");
  useEffect(() => {
    let active = true;
    const from = new Date(),
      to = new Date(from.getTime() + 365 * 24 * 60 * 60 * 1000);
    setLoading(true);
    setLoadError("");
    Promise.all([
      api<CalendarEvent[]>(
        `/calendar?from_at=${from.toISOString()}&to_at=${to.toISOString()}`,
        { background: true },
      ),
      Promise.all(
        children.map((child) =>
          api<Stay[]>(
            `/children/${child.id}/stays?from_at=${from.toISOString()}&to_at=${to.toISOString()}`,
            { background: true },
          ),
        ),
      ),
      api<ChangeRequest[]>("/change-requests", { background: true }),
      api<Birthday[]>("/birthdays", { background: true }),
    ])
      .then(([events, staysByChild, openRequests, birthdays]) => {
        if (!active) return;
        const childNames = new Map(
          children.map((child) => [child.id, child.display_name]),
        );
        const upcoming: DashboardItem[] = [
          ...events.map((event) => ({
            id: `event-${event.id}`,
            title: `${event.title}${event.attachment_count > 0 ? " · 📎" : ""}`,
            detail: [
              event.child_id
                ? childNames.get(event.child_id)
                : event.event_type === "WASTE" || event.event_type === "CLEANING"
                  ? null
                  : "Ganze Familie",
              event.all_day ? "Ganztägig" : null,
            ]
              .filter(Boolean)
              .join(" · "),
            startsAt: new Date(event.starts_at),
            color: eventColorGradient(event, people),
            kind: "Termin" as const,
            eventType: event.event_type,
            childId: event.child_id,
          })),
          ...staysByChild.flat().map((stay) => ({
            id: `stay-${stay.id}`,
            title: stay.title || `${childNames.get(stay.child_id) || "Kind"} bei ${stay.responsible_display_name || "–"}`,
            detail: stay.note || "Betreuungszeit",
            startsAt: new Date(stay.starts_at),
            color: people.find((person) => person.id === stay.responsible_user_id)?.color || "var(--green)",
            kind: "Betreuung" as const,
            childId: stay.child_id,
            responsibleUserId: stay.responsible_user_id,
          })),
          ...birthdays.map((birthday) => {
            const birthDate = new Date(`${birthday.birth_date}T12:00:00`),
              next = new Date(from.getFullYear(), birthDate.getMonth(), birthDate.getDate(), 12);
            if (next < from) next.setFullYear(next.getFullYear() + 1);
            return {
              id: `birthday-${birthday.id}`,
              title: birthday.display_name,
              detail: "",
              startsAt: next,
              color: "var(--birthday)",
              kind: "Geburtstag" as const,
              eventType: "BIRTHDAY" as const,
            };
          }),
        ]
          .filter((item) => !Number.isNaN(item.startsAt.getTime()))
          .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
        const allStays = staysByChild.flat(),
          detectedConflicts: DashboardConflict[] = [];
        for (let firstIndex = 0; firstIndex < allStays.length; firstIndex += 1) {
          const first = allStays[firstIndex];
          for (let secondIndex = firstIndex + 1; secondIndex < allStays.length; secondIndex += 1) {
            const second = allStays[secondIndex];
            if (
              first.child_id !== second.child_id ||
              first.responsible_user_id === second.responsible_user_id ||
              first.parallel ||
              second.parallel
            ) continue;
            const startsAt = new Date(
                Math.max(new Date(first.starts_at).getTime(), new Date(second.starts_at).getTime()),
              ),
              endsAt = new Date(
                Math.min(new Date(first.ends_at).getTime(), new Date(second.ends_at).getTime()),
              );
            if (startsAt >= endsAt) continue;
            detectedConflicts.push({
              key: [first.id, second.id].sort((a, b) => a - b).join("-"),
              childName: childNames.get(first.child_id) || "Kind",
              firstPerson: first.responsible_display_name || "Unbekannt",
              secondPerson: second.responsible_display_name || "Unbekannt",
              startsAt,
              endsAt,
              stayIds: [first.id, second.id],
            });
          }
        }
        setItems(upcoming);
        setConflicts(
          detectedConflicts.sort(
            (a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
          ),
        );
        setRequests(openRequests);
      })
      .catch((error) => {
        if (active)
          setLoadError(
            error instanceof Error
              ? error.message
              : "Die nächsten Einträge konnten nicht geladen werden.",
          );
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [childKey, peopleColorKey]);
  const sessionUser = getSessionUser(),
    activeRequests = requests.filter((request) => request.status !== "DRAFT"),
    draftCount = requests.filter((request) => request.status === "DRAFT" && request.requested_by_id === sessionUser?.id).length,
    requestsToDecide = activeRequests.filter(
      (request) => request.affected_user_id === sessionUser?.id,
    ).length;
  function itemDate(value: Date) {
    return new Intl.DateTimeFormat("de-DE", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(value);
  }
  return (
    <>
      <header className="pagehead">
        <div>
          <span className="eyebrow">{date}</span>
          <h1>Familienüberblick</h1>
          <p>Alle vorhandenen Planungen auf einen Blick.</p>
        </div>
      </header>
      <div className="dashboard dashboardwide">
        {!!conflicts.length && (
          <section className="dashboardconflicts">
            <div className="sectiontitle">
              <h2>Planungskonflikte</h2>
              <span>{conflicts.length}</span>
            </div>
            <div className="conflictlist">
              {conflicts.slice(0, 8).map((conflict) => (
                <button
                  key={conflict.key}
                  onClick={() =>
                    openCalendar({
                      kind: "stay",
                      id: conflict.stayIds[0],
                      relatedIds: conflict.stayIds,
                      startsAt: conflict.startsAt.toISOString(),
                    })
                  }
                >
                  <strong>{conflict.childName} gleichzeitig bei {conflict.firstPerson} und {conflict.secondPerson}</strong>
                  <small>{itemDate(conflict.startsAt)} – {conflict.endsAt.toLocaleString("de-DE")}</small>
                  <ChevronRight size={18} />
                </button>
              ))}
              {conflicts.length > 8 && (
                <p>{conflicts.length - 8} weitere Konflikte werden im Kalender gekennzeichnet.</p>
              )}
            </div>
          </section>
        )}
        <TimetableOverview children={children}/>
        <section className="dashboardupcoming">
          <div className="sectiontitle">
            <h2>Als Nächstes</h2>
            {!!items.length && <button onClick={() => openCalendar()}>Zum Kalender</button>}
          </div>
          {loading ? (
            <div className="empty large"><p>Planungen werden geladen …</p></div>
          ) : loadError ? (
            <div className="empty large"><p>{loadError}</p></div>
          ) : items.length ? (
            <div className="timeline dashboardtimeline">
              {items.slice(0, visibleItems).map((item) => (
                <button
                  className="dashboarditem"
                  key={item.id}
                  onClick={() =>
                    openCalendarItem({
                      kind: item.id.startsWith("event-")
                        ? "event"
                        : item.id.startsWith("birthday-")
                          ? "birthday"
                          : "stay",
                      id: Number(item.id.split("-")[1]),
                      startsAt: item.startsAt.toISOString(),
                    })
                  }
                >
                  <i className="dashboard-colorbar" style={{ background: item.color }} />
                  <span className="dashboard-symbols" aria-hidden="true">
                    {item.kind === "Betreuung" && item.childId && item.responsibleUserId && children.find((child) => child.id === item.childId) && people.find((person) => person.id === item.responsibleUserId) ? (
                      <CareMarkers child={children.find((child) => child.id === item.childId)!} responsible={people.find((person) => person.id === item.responsibleUserId)!} />
                    ) : (
                      <>
                        <EventSymbol eventType={item.eventType} title={item.title} />
                        {item.childId && children.find((child) => child.id === item.childId) && <ChildStar child={children.find((child) => child.id === item.childId)!} />}
                      </>
                    )}
                  </span>
                  <span>
                    <strong>{item.title}</strong>
                    <small>{itemDate(item.startsAt)} · {item.kind}</small>
                    {item.detail && <small>{item.detail}</small>}
                  </span>
                  <ChevronRight size={18} />
                </button>
              ))}
              {visibleItems < items.length && (
                <button
                  className="dashboardmore"
                  onClick={() => setVisibleItems((current) => current + 8)}
                >
                  Weitere anzeigen ({items.length - visibleItems})
                </button>
              )}
            </div>
          ) : (
            <div className="empty large">
              <CalendarDays />
              <h3>Noch keine Termine</h3>
              <p>In den nächsten zwölf Monaten ist nichts eingetragen.</p>
            </div>
          )}
        </section>
        <aside className={`action ${activeRequests.length || draftCount ? "hasrequests" : ""}`}>
          <span>
            <CheckCircle2 />
          </span>
          <div>
            <h3>{activeRequests.length ? `${activeRequests.length} offene ${activeRequests.length === 1 ? "Abstimmung" : "Abstimmungen"}` : draftCount ? `${draftCount} ${draftCount === 1 ? "Entwurf" : "Entwürfe"}` : "Keine offenen Abstimmungen"}</h3>
            <p>{activeRequests.length ? (requestsToDecide ? `${requestsToDecide} ${requestsToDecide === 1 ? "Anfrage wartet" : "Anfragen warten"} auf deine Entscheidung.` : "Deine Anfrage wartet noch auf eine Rückmeldung.") : draftCount ? "Noch nicht versendet – bitte prüfen und freigeben." : "Neue Anfragen werden hier angezeigt."}</p>
          </div>
          {!!(activeRequests.length || draftCount) && <button onClick={() => openCalendar()}>Ansehen</button>}
        </aside>
      </div>
    </>
  );
}

function InstitutionPicker({
  kind,
  initial,
}: {
  kind: "school" | "care";
  initial?: Child;
}) {
  const prefix = kind;
  const title = kind === "school" ? "Schule" : "Betreuung";
  const [results, setResults] = useState<Institution[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  function apply(item: Institution, form: HTMLFormElement) {
    (form.elements.namedItem(prefix) as HTMLInputElement).value = item.name;
    (form.elements.namedItem(prefix + "_city") as HTMLInputElement).value =
      item.city || "";
    (form.elements.namedItem(prefix + "_url") as HTMLInputElement).value =
      item.website || "";
    (
      form.elements.namedItem(prefix + "_calendar_url") as HTMLInputElement
    ).value = item.calendar_url || "";
    if (kind === "school") {
      (form.elements.namedItem("school_address") as HTMLInputElement).value =
        item.address || "";
      (
        form.elements.namedItem("school_state_code") as HTMLSelectElement
      ).value = item.state_code || "";
    }
    setMessage(
      item.calendar_url
        ? "Kalenderquelle erkannt und übernommen."
        : item.website
          ? "Homepage übernommen; dort wurde noch kein öffentlicher Kalender erkannt."
          : "Einrichtung übernommen.",
    );
  }
  async function search(e: React.MouseEvent<HTMLButtonElement>) {
    const form = e.currentTarget.form!;
    const name = (form.elements.namedItem(prefix) as HTMLInputElement).value;
    const city = (form.elements.namedItem(prefix + "_city") as HTMLInputElement)
      .value;
    if (name.trim().length < 2 || city.trim().length < 2) {
      setMessage("Bitte Name und Ort eingeben.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const q = new URLSearchParams({ kind, name, city });
      if (kind === "care") {
        const careUrl = (
          form.elements.namedItem("care_url") as HTMLInputElement
        ).value;
        const schoolUrl = (
          form.elements.namedItem("school_url") as HTMLInputElement
        ).value;
        if (careUrl || schoolUrl)
          q.set("context_url", careUrl || schoolUrl);
      }
      const found = await api<Institution[]>("/institutions/search?" + q);
      setResults(found);
      if (found.length === 1) apply(found[0], form);
      else if (!found.length)
        setMessage(
          "Kein Eintrag im öffentlichen Einrichtungsverzeichnis oder auf der gewählten Schulhomepage gefunden. Prüfe die Schreibweise oder speichere Name und Ort manuell.",
        );
    } catch (x) {
      setMessage((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function choose(item: Institution, e: React.MouseEvent<HTMLButtonElement>) {
    apply(item, e.currentTarget.form!);
    setResults([]);
  }
  return (
    <fieldset className="institution">
      <legend>{title}</legend>
      <div className="grid2">
        <Field
          label={`${title} (Name)`}
          name={prefix}
          required={false}
          defaultValue={(initial?.[prefix] as string) || ""}
        />
        <Field
          label="Ort"
          name={prefix + "_city"}
          required={false}
          defaultValue={
            (initial?.[`${prefix}_city` as keyof Child] as string) || ""
          }
        />
      </div>
      <Field
        label={`${title}-Homepage (optional)`}
        name={prefix + "_url"}
        type="url"
        required={false}
        defaultValue={
          (initial?.[`${prefix}_url` as keyof Child] as string) || ""
        }
      />
      {kind === "school" && (
        <>
          <Field
            label="Schuladresse"
            name="school_address"
            required={false}
            defaultValue={initial?.school_address || ""}
          />
          <label>
            Bundesland
            <select
              name="school_state_code"
              defaultValue={initial?.school_state_code || ""}
            >
              <option value="">Bitte auswählen</option>
              {federalStates.map(([code, name]) => (
                <option value={code} key={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <Field
        label="Öffentliche Kalenderadresse (optional)"
        name={prefix + "_calendar_url"}
        type="url"
        required={false}
        defaultValue={
          (initial?.[`${prefix}_calendar_url` as keyof Child] as string) || ""
        }
      />
      <button
        type="button"
        className="secondary"
        onClick={search}
        disabled={busy}
      >
        {busy ? "Suche läuft …" : `${title} suchen`}
      </button>
      {message && <p className="hint">{message}</p>}
      {results.length > 0 && (
        <div className="suggestions">
          {results.map((r, i) => (
            <button
              type="button"
              key={r.address || i}
              onClick={(e) => choose(r, e)}
            >
              <strong>{r.name}</strong>
              <small>{r.address}</small>
              {r.calendar_url && <span>Kalender gefunden</span>}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}

function Children({
  items,
  reload,
  people,
}: {
  items: Child[];
  reload: () => void;
  people: User[];
}) {
  const isAdmin = getSessionUser()?.role === "ADMIN";
  const [editing, setEditing] = useState<Child | null | undefined>(undefined),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d: Record<string, unknown> = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    if (d.birth_date === "") d.birth_date = null;
    if (d.default_responsible_user_id === "")
      d.default_responsible_user_id = null;
    else if (d.default_responsible_user_id)
      d.default_responsible_user_id = Number(d.default_responsible_user_id);
    if (d.school_state_code === "") d.school_state_code = null;
    try {
      await api(editing ? `/children/${editing.id}` : "/children", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify(d),
      });
      setEditing(undefined);
      reload();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  return (
    <>
      <header className="pagehead">
        <div>
          <span className="eyebrow">Familie</span>
          <h1>Kinder</h1>
          <p>
            {isAdmin
              ? "Profile und Einrichtungen verwalten."
              : "Für dich freigegebene Kinder."}
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={() => {
              setError("");
              setEditing(null);
            }}
          >
            <Plus size={18} /> Kind anlegen
          </button>
        )}
      </header>
      <div className="cards">
        {items.map((c) => (
          <article className="childcard" key={c.id}>
          <button className="child-profile"
            disabled={!isAdmin}
            onClick={() => {
              if (!isAdmin) return;
              setError("");
              setEditing(c);
            }}
          >
            <div className="avatar" style={{backgroundColor:c.color,color:"white"}}>{c.display_name[0]}</div>
            <h2>{c.display_name}</h2>
            <p>
              {c.school || "Keine Schule hinterlegt"}
              {c.school_class && ` · ${c.school_class}`}
            </p>
            <span className="tag">
              {isAdmin ? "Bearbeiten" : "Nur Ansicht"}
            </span>
          </button>
          <TimetableManagement child={c}/>
          </article>
        ))}
      </div>
      {isAdmin && editing !== undefined && (
        <div className="modal">
          <form className="panel childform" onSubmit={submit}>
            <button
              type="button"
              className="close"
              onClick={() => setEditing(undefined)}
            >
              ×
            </button>
            <h2>{editing ? "Kind bearbeiten" : "Kind anlegen"}</h2>
            {error && <p className="error">{error}</p>}
            <div className="grid2">
              <label>
                Vorname
                <input
                  name="first_name"
                  required
                  defaultValue={editing?.first_name}
                />
              </label>
              <label>
                Nachname
                <input
                  name="last_name"
                  required
                  defaultValue={editing?.last_name}
                />
              </label>
            </div>
            <label>
              Anzeigename
              <input
                name="display_name"
                required
                defaultValue={editing?.display_name}
              />
            </label>
            <label>
              Geburtsdatum
              <input
                name="birth_date"
                type="date"
                defaultValue={editing?.birth_date || ""}
              />
            </label>
            <label>
              Kinderfarbe
              <div className="themepicker">
                <input name="color" type="color" defaultValue={editing?.color || "#426B5E"} />
                <span>Farbe für Stern und Kinderprofil</span>
              </div>
            </label>
            <label>
              Wohnt bei
              <select
                name="default_responsible_user_id"
                defaultValue={editing?.default_responsible_user_id || ""}
              >
                <option value="">Nicht festgelegt</option>
                {people.map((person) => (
                  <option value={person.id} key={person.id}>
                    {person.display_name}
                  </option>
                ))}
              </select>
            </label>
            <InstitutionPicker
              key={"school" + (editing?.id || "new")}
              kind="school"
              initial={editing || undefined}
            />
            <label>
              Klasse
              <input
                name="school_class"
                defaultValue={editing?.school_class || ""}
              />
            </label>
            {editing && (
              <>
                <input type="hidden" name="care" value={editing.care || ""} />
                <input type="hidden" name="care_city" value={editing.care_city || ""} />
                <input type="hidden" name="care_url" value={editing.care_url || ""} />
                <input type="hidden" name="care_calendar_url" value={editing.care_calendar_url || ""} />
              </>
            )}
            <label>
              Notizen
              <textarea name="notes" defaultValue={editing?.notes || ""} />
            </label>
            <button>Speichern</button>
          </form>
        </div>
      )}
    </>
  );
}

const localDateTime = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const localInputToIso = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("Ungültiger Datum-/Uhrzeitwert");
  const local = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
  );
  if (Number.isNaN(local.getTime())) throw new Error("Ungültiger Datum-/Uhrzeitwert");
  return local.toISOString();
};
const localDayStart = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());
const nextLocalDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);


function PdfAttachmentViewer({ url, title }: { url: string; title: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [viewerSize, setViewerSize] = useState(0);
  const [pdfError, setPdfError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | undefined;
    import("pdfjs-dist").then(({ getDocument, GlobalWorkerOptions }) => {
      if (cancelled) return;
      GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      task = getDocument({ url, withCredentials:true });
      task.promise.then((document) => { if (!cancelled) setPdf(document); }).catch(() => { if (!cancelled) setPdfError("Das PDF konnte nicht angezeigt werden."); });
    });
    return () => { cancelled = true; task?.destroy(); };
  }, [url]);
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver(() => setViewerSize((value) => value + 1));
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!pdf || !canvasRef.current || !containerRef.current) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | undefined;
    pdf.getPage(pageNumber).then((page) => {
      if (cancelled || !canvasRef.current || !containerRef.current) return;
      const natural = page.getViewport({ scale:1 });
      const availableWidth = Math.max(100, containerRef.current.clientWidth - 24);
      const availableHeight = Math.max(100, containerRef.current.clientHeight - 24);
      const scale = Math.min(availableWidth / natural.width, availableHeight / natural.height) * zoom;
      const viewport = page.getViewport({ scale });
      const pixelRatio = window.devicePixelRatio || 1;
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width * pixelRatio);
      canvas.height = Math.floor(viewport.height * pixelRatio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      const context = canvas.getContext("2d");
      if (!context) return;
      renderTask = page.render({ canvas, canvasContext:context, viewport, transform:pixelRatio === 1 ? undefined : [pixelRatio, 0, 0, pixelRatio, 0, 0] });
      renderTask.promise.catch((error: { name?: string }) => { if (error?.name !== "RenderingCancelledException") setPdfError("Die PDF-Seite konnte nicht dargestellt werden."); });
    });
    return () => { cancelled = true; renderTask?.cancel(); };
  }, [pdf, pageNumber, zoom, viewerSize]);

  return <div className="pdf-viewer-body">
    <div className="pdf-controls" aria-label="PDF-Steuerung">
      <button type="button" onClick={() => setZoom((value) => Math.max(.5, value - .25))} aria-label="Verkleinern"><ZoomOut size={19}/></button>
      <button type="button" onClick={() => setZoom(1)}>Einpassen</button>
      <button type="button" onClick={() => setZoom((value) => Math.min(4, value + .25))} aria-label="Vergrößern"><ZoomIn size={19}/></button>
      {pdf && pdf.numPages > 1 && <><button type="button" disabled={pageNumber === 1} onClick={() => setPageNumber((value) => value - 1)}><ChevronLeft size={18}/></button><span>Seite {pageNumber} / {pdf.numPages}</span><button type="button" disabled={pageNumber === pdf.numPages} onClick={() => setPageNumber((value) => value + 1)}><ChevronRight size={18}/></button></>}
    </div>
    <div className="pdf-canvas-area" ref={containerRef}>{pdfError ? <p className="error">{pdfError}</p> : <canvas ref={canvasRef} aria-label={title}/>}</div>
  </div>;
}

function EventAttachments({ event, editable, onCountChange }: { event: CalendarEvent; editable: boolean; onCountChange?: (count: number) => void }) {
  const [items, setItems] = useState<CalendarEventAttachment[]>([]);
  const [viewerItem, setViewerItem] = useState<CalendarEventAttachment | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [attachmentError, setAttachmentError] = useState("");
  const [attachmentDeleteChoice, setAttachmentDeleteChoice] = useState<CalendarEventAttachment | null>(null);
  const loadAttachments = () => api<CalendarEventAttachment[]>(`/calendar/${event.id}/attachments`).then((result) => {
    setItems(result);
    onCountChange?.(result.length);
  }).catch((failure) => setAttachmentError((failure as Error).message));
  useEffect(() => { loadAttachments(); }, [event.id]);
  useEffect(() => {
    if (!viewerItem) return;
    window.history.pushState({ attachmentViewer: true }, "");
    const closeOnBack = () => setViewerItem(null);
    window.addEventListener("popstate", closeOnBack);
    return () => window.removeEventListener("popstate", closeOnBack);
  }, [viewerItem?.id]);
  useEffect(() => {
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!viewport) return;
    viewport.content = viewerItem
      ? "width=device-width,initial-scale=1,maximum-scale=5,user-scalable=yes,viewport-fit=cover"
      : "width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover";
    return () => {
      viewport.content = "width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover";
    };
  }, [viewerItem]);

  function closeViewer() {
    if (window.history.state?.attachmentViewer) window.history.back();
    else setViewerItem(null);
  }

  async function uploadFiles(files: FileList | File[]) {
    setAttachmentError("");
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        const body = new FormData();
        body.append("file", file);
        await api(`/calendar/${event.id}/attachments`, { method:"POST", body });
      }
      await loadAttachments();
    } catch (failure) {
      setAttachmentError((failure as Error).message);
    } finally { setBusy(false); }
  }

  async function removeAttachment(item: CalendarEventAttachment) {
    try {
      await api(`/calendar/${event.id}/attachments/${item.id}`, { method:"DELETE" });
      setAttachmentDeleteChoice(null);
      await loadAttachments();
    } catch (failure) { setAttachmentError((failure as Error).message); }
  }

  function downloadAttachment(item: CalendarEventAttachment) {
    const link = document.createElement("a");
    link.href = `/api/v1/calendar/${event.id}/attachments/${item.id}/file`;
    link.download = item.original_name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function shareAttachment(item: CalendarEventAttachment) {
    setAttachmentError("");
    try {
      const response = await fetch(`/api/v1/calendar/${event.id}/attachments/${item.id}/file`, { credentials:"include" });
      if (!response.ok) throw new Error("Das Dokument konnte nicht zum Teilen geladen werden.");
      const sharedFile = new File([await response.blob()], item.original_name, { type:item.content_type });
      if (navigator.share && (!navigator.canShare || navigator.canShare({ files:[sharedFile] }))) {
        await navigator.share({ title:item.original_name, files:[sharedFile] });
      } else {
        downloadAttachment(item);
      }
    } catch (failure) {
      if ((failure as DOMException).name !== "AbortError") setAttachmentError((failure as Error).message);
    }
  }

  return <section className="event-attachments">
    <h3><Paperclip size={18}/> Dokumente {items.length > 0 && <span>{items.length}</span>}</h3>
    {items.length > 0 ? <ul>{items.map((item) => <li key={item.id}>
      <button type="button" className="attachment-open" onClick={() => setViewerItem(item)} title="Dokument öffnen">
        <Download size={17}/><span><strong>{item.original_name}</strong><small>{(item.size / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits:1 })} MB</small></span>
      </button>
      {editable && <button type="button" className="attachment-delete" onClick={() => setAttachmentDeleteChoice(item)} aria-label={`${item.original_name} löschen`}><Trash2 size={17}/></button>}
    </li>)}</ul> : <p className="attachment-empty">Noch keine Dokumente angehängt.</p>}
    {editable && <label className={`attachment-dropzone${dragging ? " dragging" : ""}${busy ? " busy" : ""}`}
      onDragEnter={(e) => { e.preventDefault(); setDragging(true); }} onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files); }}>
      <Upload size={20}/><span>{busy ? "Wird hochgeladen …" : "Dateien hier ablegen oder auswählen"}</span>
      <small>PDF, Bilder und Textdokumente · maximal 15 MB je Datei</small>
      <input type="file" multiple disabled={busy} accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.odt,.txt" onChange={(e) => { if (e.target.files?.length) uploadFiles(e.target.files); e.target.value = ""; }}/>
    </label>}
    {attachmentError && <p className="error">{attachmentError}</p>}
    {attachmentDeleteChoice && <ConfirmDialog
      title="Dokument löschen?"
      message={`„${attachmentDeleteChoice.original_name}“ wird dauerhaft gelöscht.`}
      confirmLabel="Dokument löschen"
      danger
      onCancel={() => setAttachmentDeleteChoice(null)}
      onConfirm={() => removeAttachment(attachmentDeleteChoice)}
    />}
    {viewerItem && createPortal(<div className="attachment-viewer" role="dialog" aria-modal="true" aria-label={viewerItem.original_name}>
      <header>
        <button type="button" onClick={closeViewer} aria-label="Zurück zum Termin"><ChevronLeft size={22}/> Zurück</button>
        <strong>{viewerItem.original_name}</strong>
        <nav aria-label="Dokumentaktionen">
          <button type="button" onClick={() => downloadAttachment(viewerItem)} title="Dokument herunterladen"><Download size={20}/><span>Download</span></button>
          <button type="button" onClick={() => shareAttachment(viewerItem)} title="Dokument teilen"><Share2 size={20}/><span>Teilen</span></button>
        </nav>
      </header>
      {viewerItem.content_type === "application/pdf"
        ? <PdfAttachmentViewer url={`/api/v1/calendar/${event.id}/attachments/${viewerItem.id}/file`} title={viewerItem.original_name}/>
        : <iframe src={`/api/v1/calendar/${event.id}/attachments/${viewerItem.id}/file`} title={viewerItem.original_name}/>}
      {attachmentError && <p className="attachment-viewer-error">{attachmentError}</p>}
    </div>, document.body)}
  </section>;
}

function CalendarScreen({
  children,
  people,
  holidayDraft,
  holidayDraftConsumed,
  target,
  targetMode = "calendar",
  onTargetViewClose,
}: {
  children: Child[];
  people: User[];
  holidayDraft?: HolidayPlanningDraft | null;
  holidayDraftConsumed?: () => void;
  target?: CalendarTarget | null;
  targetMode?: "calendar" | "dialog";
  onTargetViewClose?: () => void;
}) {
  const [events, setEvents] = useState<CalendarEvent[]>([]),
    [eventSeries, setEventSeries] = useState<CalendarEvent[]>([]),
    [stays, setStays] = useState<Stay[]>([]),
    [series, setSeries] = useState<Stay[]>([]),
    [requests, setRequests] = useState<ChangeRequest[]>([]),
    [eventNotificationDrafts, setEventNotificationDrafts] = useState<CalendarEventNotification[]>([]),
    [requestsLoaded, setRequestsLoaded] = useState(false),
    [requestHistory, setRequestHistory] = useState<ChangeRequest[] | null>(null),
    [holidays, setHolidays] = useState<Array<Holiday & { state: string }>>([]),
    [customBirthdays, setCustomBirthdays] = useState<Birthday[]>([]),
    [birthdayDialog, setBirthdayDialog] = useState<{ birthday: Birthday | null; legacyEvent?: CalendarEvent } | null>(null),
    [pendingPreview, setPendingPreview] = useState<{ request: ChangeRequest; entry: NonNullable<ChangeRequest["calendar_previews"]>[number] } | null>(null),
    [customEventTypes, setCustomEventTypes] = useState<CustomCalendarType[]>([]),
    [selectedCustomTypeId, setSelectedCustomTypeId] = useState(""),
    [open, setOpen] = useState<"event" | "stay" | null>(null),
    [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null),
    [eventEditScope, setEventEditScope] = useState<
      "occurrence" | "future" | "series"
    >("occurrence"),
    [eventDeleteChoice, setEventDeleteChoice] =
      useState<CalendarEvent | null>(null),
    [editingStay, setEditingStay] = useState<Stay | null>(null),
    [stayToConvert, setStayToConvert] = useState<Stay | null>(null),
    [editingStaySource, setEditingStaySource] = useState<Stay | null>(null),
    [stayRangeMode, setStayRangeMode] = useState<"full" | "day">("full"),
    [counterRequest, setCounterRequest] = useState<ChangeRequest | null>(null),
    [editingDraftRequest, setEditingDraftRequest] = useState<ChangeRequest | null>(null),
    [draftDeleteEditor, setDraftDeleteEditor] = useState<ChangeRequest | null>(null),
    [draftDeleteChoice, setDraftDeleteChoice] = useState<ChangeRequest | null>(null),
    [rejectingRequest, setRejectingRequest] =
      useState<ChangeRequest | null>(null),
    [groupReview, setGroupReview] = useState<ChangeRequest | null>(null),
    [approvingRequest, setApprovingRequest] = useState<ChangeRequest | null>(null),
    [groupReviewItems, setGroupReviewItems] = useState<
      NonNullable<ChangeRequest["proposed_data"]["items"]>
    >([]),
    [groupReviewBusy, setGroupReviewBusy] = useState(false),
    [editScope, setEditScope] = useState<"occurrence" | "future" | "series">(
      "occurrence",
    ),
    [adminChoice, setAdminChoice] = useState<{
      stayId: number;
      update: Record<string, unknown>;
    } | null>(null),
    [adminCreateChoice, setAdminCreateChoice] = useState<Record<
      string,
      unknown
    > | null>(null),
    [createDraft, setCreateDraft] = useState<Record<string, unknown> | null>(
      null,
    ),
    [createConflicts, setCreateConflicts] = useState<Stay[]>([]),
    [repeatKind, setRepeatKind] = useState("once"),
    [eventRepeatKind, setEventRepeatKind] = useState("once"),
    [eventType, setEventType] = useState<EventType>("GENERAL"),
    [eventNotifyParticipants, setEventNotifyParticipants] = useState(false),
    [eventAllDay, setEventAllDay] = useState(true),
    [adminDeleteChoice, setAdminDeleteChoice] = useState<{
      stayId: number;
      scope: "occurrence" | "future" | "series";
    } | null>(null),
    [deleteProposalChoice, setDeleteProposalChoice] = useState<{
      stayId: number;
      scope: "occurrence" | "future" | "series";
      label: string;
    } | null>(null),
    [dayCreateChoice, setDayCreateChoice] = useState<{
      day: Date;
      holidays: Array<Holiday & { state: string }>;
    } | null>(null),
    [selectedDay, setSelectedDay] = useState<Date | null>(null),
    [mobileSelectedDay, setMobileSelectedDay] = useState(() =>
      target ? new Date(target.startsAt) : new Date(),
    ),
    [readOnlyInfo, setReadOnlyInfo] = useState<{ title: string; message: string; event?: CalendarEvent } | null>(null),
    [error, setError] = useState(""),
    [hiddenEventTypes, setHiddenEventTypes] = useState<EventType[]>(() => {
      try { return JSON.parse(localStorage.getItem("familienplan-calendar-hidden-types") || "[]"); }
      catch { return []; }
    }),
    [showDefaultCare, setShowDefaultCare] = useState(false),
    [month, setMonth] = useState(() => {
      const initial = target ? new Date(target.startsAt) : new Date();
      return new Date(initial.getFullYear(), initial.getMonth(), 1);
    });
  const openedTargetRef = useRef("");
  const requestLoadVersion = useRef(0);
  const now = new Date(),
    canWriteCalendar = getSessionUser()?.role !== "VIEWER" || customEventTypes.some((type) => type.can_create),
    availableEventTypes = getSessionUser()?.role === "ADMIN"
      ? sortedEventTypes(Object.keys(eventTypeLabels) as EventType[])
      : sortedEventTypes(Array.from(new Set([...(getSessionUser()?.allowed_event_types || []), "PRIVATE" as EventType]))),
    creatableEventTypes = getSessionUser()?.role === "VIEWER" ? [] : availableEventTypes,
    monthStart = new Date(month.getFullYear(), month.getMonth(), 1),
    firstWeekday = (monthStart.getDay() + 6) % 7,
    from = new Date(month.getFullYear(), month.getMonth(), 1 - firstWeekday),
    to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 42),
    days = Array.from(
      { length: 42 },
      (_, index) =>
        new Date(from.getFullYear(), from.getMonth(), from.getDate() + index),
    );
  const mobileSelectedDayEnd = new Date(
      mobileSelectedDay.getFullYear(),
      mobileSelectedDay.getMonth(),
      mobileSelectedDay.getDate() + 1,
    ),
    mobileDayEvents = events.filter((event) =>
      !hiddenEventTypes.includes(event.event_type) &&
      calendarEventOccursOnDay(event, mobileSelectedDay, mobileSelectedDayEnd),
    ),
    mobileDayStays = stays.filter((stay) =>
      availableEventTypes.includes("STAY") &&
      !hiddenEventTypes.includes("STAY") &&
      new Date(stay.starts_at) < mobileSelectedDayEnd &&
      new Date(stay.ends_at) > mobileSelectedDay,
    ),
    mobileDayHolidays = holidays.filter((holiday) =>
      new Date(`${holiday.starts_on}T00:00:00`) < mobileSelectedDayEnd &&
      new Date(`${holiday.ends_on}T23:59:59`) >= mobileSelectedDay,
    ),
    mobileDayBirthdays = !availableEventTypes.includes("BIRTHDAY") || hiddenEventTypes.includes("BIRTHDAY") ? [] : [
      ...children.filter((child) => child.birth_date).map((child) => ({ name:child.display_name, birthDate:child.birth_date!, birthday:undefined as Birthday | undefined })),
      ...people.filter((person) => person.birth_date).map((person) => ({ name:person.display_name, birthDate:person.birth_date!, birthday:undefined as Birthday | undefined })),
      ...customBirthdays.map((birthday) => ({ name:birthday.display_name, birthDate:birthday.birth_date, birthday })),
    ].filter((birthday) => {
      return birthdayOccursOnDay(birthday.birthDate, mobileSelectedDay);
    }).map((birthday) => ({ ...birthday, age:mobileSelectedDay.getFullYear() - new Date(`${birthday.birthDate}T00:00:00`).getFullYear() }));
  function showBirthday(birthday?: Birthday) {
    if (birthday && (getSessionUser()?.role === "ADMIN" || birthday.created_by_id === getSessionUser()?.id)) {
      setBirthdayDialog({ birthday });
    } else {
      setReadOnlyInfo({ title: birthday ? `Geburtstag von ${birthday.display_name}` : "Geburtstag",
        message: birthday ? "Dieser Geburtstag ist für dich freigegeben. Änderungen nimmt die Person vor, die ihn angelegt hat." : "Dieser Geburtstag stammt aus den Personendaten. Änderungen erfolgen beim Kind oder bei der Person." });
    }
  }
  useEffect(() => {
    setPendingPreview((current) => {
      if (!current) return null;
      const request = requests.find((item) => item.id === current.request.id);
      const entry = request?.calendar_previews?.find((item) => item.id === current.entry.id);
      return request && entry ? {request, entry} : null;
    });
  }, [requests]);
  const sessionUserId = getSessionUser()?.id;
  const [requestBatchBusy, setRequestBatchBusy] = useState<"send" | "resend" | "copy" | null>(null);
  const [eventNotificationBatchBusy, setEventNotificationBatchBusy] = useState<"send" | null>(null);
  const [selectedDraftRequestIds, setSelectedDraftRequestIds] = useState<number[]>([]);
  const [selectedEventNotificationIds, setSelectedEventNotificationIds] = useState<number[]>([]);
  const [selectedResendRequestIds, setSelectedResendRequestIds] = useState<number[]>([]);
  const [requestNotice, setRequestNotice] = useState("");
  const draftRequests = requests.filter((request) => request.status === "DRAFT" && request.requested_by_id === sessionUserId);
  const visibleRequests = requests.filter((request) => request.status !== "DRAFT");
  const resendableRequests = visibleRequests.filter((request) => canResendRequest(request));
  const pendingEntries = [...draftRequests, ...visibleRequests].flatMap((request) => (request.calendar_previews || []).map((entry) => ({request, entry})));
  const pendingOnDay = (day: Date, end: Date) => availableEventTypes.includes("STAY") && !hiddenEventTypes.includes("STAY")
    ? pendingEntries.filter(({entry}) => new Date(entry.starts_at) < end && new Date(entry.ends_at) > day) : [];
  const pendingStatusLabel = (preview: { request: ChangeRequest; entry: NonNullable<ChangeRequest["calendar_previews"]>[number] }) => preview.request.status === "DRAFT"
    ? "Entwurf"
    : preview.entry.action === "DELETE" ? "Löschung angefragt" : "Bestätigung ausstehend";
  const pendingTitle = (preview: { request: ChangeRequest; entry: NonNullable<ChangeRequest["calendar_previews"]>[number] }) => preview.request.status === "DRAFT"
    ? `${preview.entry.title} · Entwurf`
    : `${preview.entry.title} · Bestätigung von ${preview.request.affected_user_name} ausstehend`;
  useEffect(() => {
    setSelectedDraftRequestIds((current) => current.filter((id) => draftRequests.some((request) => request.id === id)));
    setSelectedResendRequestIds((current) => current.filter((id) => resendableRequests.some((request) => request.id === id)));
    setSelectedEventNotificationIds((current) => current.filter((id) => eventNotificationDrafts.some((item) => item.id === id)));
  }, [requests, eventNotificationDrafts]);
  useEffect(() => {
    if (open === "event" && eventType === "BIRTHDAY" && !editingEvent) {
      setOpen(null);
      setBirthdayDialog({birthday:null});
    }
  }, [open, eventType, editingEvent]);
  function load() {
    const currentRequestLoadVersion = ++requestLoadVersion.current;
    api<CalendarEvent[]>(
      `/calendar?from_at=${from.toISOString()}&to_at=${to.toISOString()}`,
    ).then(setEvents);
    api<ChangeRequest[]>("/change-requests").then((nextRequests) => {
      if (currentRequestLoadVersion === requestLoadVersion.current) {
        setRequests(nextRequests);
        setRequestsLoaded(true);
      }
    }).catch(() => {
      if (currentRequestLoadVersion === requestLoadVersion.current) setRequestsLoaded(true);
    });
    api<CalendarEventNotification[]>("/calendar-event-notifications")
      .then(setEventNotificationDrafts)
      .catch(() => setEventNotificationDrafts([]));
    api<Stay[]>("/stay-series").then(setSeries);
    api<CalendarEvent[]>("/calendar-series").then(setEventSeries);
    api<Birthday[]>("/birthdays").then(setCustomBirthdays);
    api<CustomCalendarType[]>("/calendar-event-types", {cache:"no-store"}).then(setCustomEventTypes);
    Promise.all(
      children.map((c) =>
        api<Stay[]>(
          `/children/${c.id}/stays?from_at=${from.toISOString()}&to_at=${to.toISOString()}`,
        ),
      ),
    ).then((v) => setStays(v.flat()));
    const states = [
      ...new Set(
        children
          .map((child) => child.school_state_code)
          .filter((state): state is string => !!state),
      ),
    ];
    Promise.all(
      states.map((state) =>
        api<Holiday[]>(
          `/holidays?year=${month.getFullYear()}&state=${state}`,
        ).then((items) => items.map((item) => ({ ...item, state }))),
      ),
    ).then((values) => setHolidays(values.flat()));
  }
  function draftStay(request: ChangeRequest): Stay | null {
    const proposal = request.proposed_data;
    const preview = request.calendar_previews?.[0];
    const before = request.before_data;
    const startsAt = proposal.starts_at || preview?.starts_at || before.starts_at;
    const endsAt = proposal.ends_at || preview?.ends_at || before.ends_at;
    const childId = request.child_id || preview?.child_id;
    const responsibleId = proposal.responsible_user_id || before.responsible_user_id;
    if (!startsAt || !endsAt || !childId || !responsibleId) return null;
    return {
      id: request.object_id,
      child_id: childId,
      responsible_user_id: responsibleId,
      responsible_display_name: request.affected_user_name,
      starts_at: startsAt,
      ends_at: endsAt,
      status: "DRAFT",
      title: proposal.title !== undefined ? proposal.title : before.title || null,
      note: proposal.note !== undefined ? proposal.note : before.note || null,
      parallel: proposal.parallel === true,
      recurrence_rule_id: proposal.recurrence_interval_weeks ? request.id : null,
      recurrence_interval_weeks: proposal.recurrence_interval_weeks || null,
      recurrence_frequency: proposal.recurrence_frequency || "WEEKLY",
      recurrence_day_of_month: proposal.recurrence_day_of_month || null,
      recurrence_until: proposal.recurrence_until || null,
    };
  }
  function draftRepeatKind(request: ChangeRequest) {
    const proposal = request.proposed_data;
    const interval = proposal.recurrence_interval_weeks || 1;
    if (!proposal.recurrence_interval_weeks) return "once";
    if (proposal.recurrence_frequency === "MONTHLY") {
      return proposal.recurrence_day_of_month ? "monthlyDay" : interval === 1 ? "monthlySame" : "monthlyCustom";
    }
    return interval <= 4 ? `weekly${interval}` : "weeklyCustom";
  }
  function openDraftEditor(request: ChangeRequest) {
    if (request.proposed_data.action === "GROUP_CREATE") {
      openGroupReview(request);
      return;
    }
    if (request.proposed_data.action === "DELETE") {
      setDraftDeleteEditor(request);
      return;
    }
    const stay = draftStay(request);
    if (!stay) {
      setError("Dieser Entwurf kann nicht mehr bearbeitet werden.");
      return;
    }
    setEditingDraftRequest(request);
    setEditingStay(stay);
    setEditingStaySource(null);
    setStayRangeMode("full");
    setEditScope((request.proposed_data.scope || "occurrence") as "occurrence" | "future" | "series");
    setRepeatKind(draftRepeatKind(request));
    setSelectedDay(new Date(stay.starts_at));
    setCounterRequest(null);
    setError("");
    setOpen("stay");
  }
  async function sendDrafts(requestIds: number[]) {
    if (!requestIds.length) return;
    setRequestBatchBusy("send");
    setError("");
    try {
      await api("/change-requests/send-batch", {
        method: "POST",
        body: JSON.stringify({ request_ids: requestIds }),
      });
      setSelectedDraftRequestIds([]);
      setRequestNotice(requestIds.length === 1 ? "Die Anfrage wurde versendet." : `${requestIds.length} Anfragen wurden je Empfänger zusammengefasst versendet.`);
      load();
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setRequestBatchBusy(null);
    }
  }
  async function sendEventNotificationDrafts(notificationIds: number[]) {
    if (!notificationIds.length) return;
    setEventNotificationBatchBusy("send");
    setError("");
    try {
      await api("/calendar-event-notifications/send-batch", {
        method: "POST",
        body: JSON.stringify({ notification_ids: notificationIds }),
      });
      setSelectedEventNotificationIds([]);
      setRequestNotice(notificationIds.length === 1 ? "Die Termin-Information wurde zum Versand gegeben." : `${notificationIds.length} Termin-Informationen wurden zum Versand gegeben.`);
      load();
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setEventNotificationBatchBusy(null);
    }
  }
  async function deleteEventNotificationDraft(item: CalendarEventNotification) {
    setError("");
    try {
      await api(`/calendar-event-notifications/${item.id}`, { method: "DELETE" });
      load();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function deleteDraft(request: ChangeRequest) {
    setError("");
    try {
      await api(`/change-requests/${request.id}/draft`, { method: "DELETE" });
      setDraftDeleteChoice(null);
      setDraftDeleteEditor(null);
      setGroupReview(null);
      load();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function saveGroupDraft(send = false) {
    if (!groupReview) return;
    if (!groupReviewItems.length) {
      setError("Ein Entwurf muss mindestens einen Zeitraum enthalten.");
      return;
    }
    setGroupReviewBusy(true);
    setError("");
    try {
      const items = groupReviewItems.map(({ comment: _comment, ...item }) => item);
      await api(`/change-requests/${groupReview.id}/draft`, {
        method: "PUT",
        body: JSON.stringify({ proposed_data: { ...groupReview.proposed_data, items } }),
      });
      if (send) await api(`/change-requests/${groupReview.id}/send`, { method: "POST" });
      setGroupReview(null);
      setGroupReviewItems([]);
      load();
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setGroupReviewBusy(false);
    }
  }
  useEffect(() => {
    const requestId = new URLSearchParams(location.search).get("request");
    if (!requestId || !requestsLoaded || !requests.some((item) => String(item.id) === requestId)) return;
    const element = document.getElementById(`planning-request-${requestId}`);
    if (element) {
      if (!window.matchMedia("(max-width: 900px)").matches) {
        element.scrollIntoView({ behavior: "auto", block: "center" });
      }
      element.classList.add("request-highlight");
      window.setTimeout(() => element.classList.remove("request-highlight"), 5000);
    }
  }, [requests, requestsLoaded]);
  useEffect(load, [children.length, month.getFullYear(), month.getMonth()]);
  useEffect(() => {
    api<CalendarDisplayPreferences>("/settings/calendar-display")
      .then((preferences) => setShowDefaultCare(preferences.show_default_care))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (open === "event" && !editingEvent && getSessionUser()?.role === "VIEWER" && !selectedCustomTypeId) {
      const first = customEventTypes.find((type) => type.can_create);
      if (first) { setEventType("OTHER"); setSelectedCustomTypeId(first.id); }
    }
  }, [open, editingEvent, customEventTypes, selectedCustomTypeId]);
  useEffect(() => {
    const refresh = () => load();
    window.addEventListener("familienplan:data-changed", refresh);
    return () => window.removeEventListener("familienplan:data-changed", refresh);
  }, [children.length, month.getFullYear(), month.getMonth()]);
  useEffect(() => {
    if (!target || targetMode === "dialog") return;
    const targetDate = new Date(target.startsAt);
    if (
      targetDate.getFullYear() !== month.getFullYear() ||
      targetDate.getMonth() !== month.getMonth()
    ) {
      setMonth(new Date(targetDate.getFullYear(), targetDate.getMonth(), 1));
    }
  }, [target, targetMode]);
  useEffect(() => {
    if (!target || targetMode === "dialog") return;
    if (window.matchMedia("(max-width: 900px)").matches) return;
    const requestId = new URLSearchParams(location.search).get("request");
    if (requestId && !requestsLoaded) return;
    if (requestId && requests.some((item) => String(item.id) === requestId)) return;
    const element = document.querySelector<HTMLElement>(
      target.id > 0
        ? `[data-calendar-target="${target.kind}-${target.id}"]`
        : `[data-calendar-date="${localDateKey(new Date(target.startsAt))}"]`,
    );
    if (element) {
      window.setTimeout(
        () => element.scrollIntoView({ behavior: "smooth", block: "center" }),
        80,
      );
    }
  }, [target, events, stays, requests, requestsLoaded, targetMode]);
  useEffect(() => {
    if (!holidayDraft) return;
    const child = children.find((item) => item.id === holidayDraft.child_id);
    const startsAt = new Date(`${holidayDraft.starts_on}T00:00:00`);
    const endsAt = new Date(`${holidayDraft.ends_on}T00:00:00`);
    endsAt.setDate(endsAt.getDate() + 1);
    setMonth(new Date(startsAt.getFullYear(), startsAt.getMonth(), 1));
    setCreateDraft({
      child_id: child?.id,
      responsible_user_id:
        child?.default_responsible_user_id || getSessionUser()?.id,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      title: `Ferien: ${holidayDraft.name}`,
    });
    setSelectedDay(startsAt);
    setEditingStay(null);
    setEditingDraftRequest(null);
    setRepeatKind("once");
    setOpen("stay");
    holidayDraftConsumed?.();
  }, [holidayDraft]);
  async function eventSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    let startsAt = new Date(localInputToIso(String(f.get("starts_at"))));
    let endsAt = new Date(localInputToIso(String(f.get("ends_at"))));
    if (eventAllDay) {
      startsAt = localDayStart(startsAt);
      endsAt = nextLocalDay(startsAt);
    }
    const eventInterval =
      eventRepeatKind === "once"
        ? null
        : eventRepeatKind === "weekly2"
          ? 2
          : eventRepeatKind === "weeklyCustom" ||
              eventRepeatKind === "monthlyCustom"
            ? Number(f.get("event_repeat_custom")) || null
            : 1;
    const eventMonthly = eventRepeatKind.startsWith("monthly");
    try {
      const notificationQuery = `participant_notifications=${eventNotifyParticipants ? "prepare" : "none"}`;
      await api(
        editingEvent
          ? `/calendar/${editingEvent.id}?scope=${eventEditScope}&${notificationQuery}`
          : `/calendar?${notificationQuery}`,
        {
        method: editingEvent ? "PUT" : "POST",
        body: JSON.stringify({
          title: f.get("title"),
          description: f.get("description") || null,
          starts_at: startsAt.toISOString(),
          ends_at: endsAt.toISOString(),
          all_day: eventAllDay,
          category: "FAMILY",
          event_type: eventType,
          custom_type_label: selectedCustomTypeId ? customEventTypes.find((type) => type.id === selectedCustomTypeId)?.name : f.get("custom_type_label") || null,
          child_id: childlessEventTypes.has(eventType) ? null : Number(f.get("child_id")) || null,
          color: f.get("color"),
          participant_user_ids: f.getAll("participant_user_ids").map(Number),
          is_private: false,
          // Sichtbarkeit ergibt sich aus Rubrik- und Kinderfreigaben.
          visible_to_user_ids: eventType === "PRIVATE" ? f.getAll("visible_to_user_ids").map(Number) : null,
          recurrence_frequency: eventInterval
            ? eventMonthly
              ? "MONTHLY"
              : "WEEKLY"
            : null,
          recurrence_interval: eventInterval,
          recurrence_day_of_month:
            eventRepeatKind === "monthlyDay"
              ? Number(f.get("event_recurrence_day")) || null
              : null,
          recurrence_until:
            eventInterval && f.get("event_until")
              ? localInputToIso(String(f.get("event_until")) + "T23:59")
              : null,
        }),
        },
      );
      if (stayToConvert) {
        await api(`/stays/${stayToConvert.id}?scope=${editScope}`, { method: "DELETE" });
      }
      setOpen(null);
      setEditingEvent(null);
      setStayToConvert(null);
      setSelectedDay(null);
      setEventRepeatKind("once");
      setEventNotifyParticipants(false);
      load();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function deleteEvent() {
    if (!eventDeleteChoice) return;
    setError("");
    try {
      const scope = eventDeleteChoice.recurrence_group
        ? eventEditScope
        : "occurrence";
      await api(`/calendar/${eventDeleteChoice.id}?scope=${scope}`, {
        method: "DELETE",
      });
      setEventDeleteChoice(null);
      setEditingEvent(null);
      setOpen(null);
      load();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function staySubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const repeat =
      repeatKind === "once"
        ? null
        : repeatKind === "weekly2"
          ? 2
          : repeatKind === "weekly3"
            ? 3
            : repeatKind === "weekly4"
              ? 4
              : repeatKind === "weeklyCustom" || repeatKind === "monthlyCustom"
                ? Number(f.get("repeat_custom")) || null
                : 1;
    const monthly = repeatKind.startsWith("monthly");
    try {
      const payload = {
        child_id: Number(f.get("child_id")),
        responsible_user_id: Number(f.get("responsible_user_id")),
        starts_at: localInputToIso(String(f.get("starts_at"))),
        ends_at: localInputToIso(String(f.get("ends_at"))),
        status: "CONFIRMED",
        title: String(f.get("title") || "").trim() || null,
        note: f.get("note") || null,
        recurrence_interval_weeks: repeat,
        recurrence_frequency: monthly ? "MONTHLY" : "WEEKLY",
        recurrence_day_of_month:
          repeatKind === "monthlyDay"
            ? Number(f.get("recurrence_day_of_month")) || null
            : null,
        recurrence_until:
          repeat && f.get("until")
            ? localInputToIso(String(f.get("until")) + "T23:59")
            : null,
        parallel: editingDraftRequest?.proposed_data.parallel === true || (!editingStay && !editingDraftRequest && f.get("parallel") === "on"),
      };
      if (editingDraftRequest) {
        const proposedData = editingDraftRequest.proposed_data.action === "CREATE"
          ? { ...payload, action: "CREATE", scope: repeat ? "series" : "occurrence" }
          : {
              starts_at: payload.starts_at,
              ends_at: payload.ends_at,
              responsible_user_id: payload.responsible_user_id,
              title: payload.title,
              note: payload.note,
              scope: editScope,
              preserve_remainder: stayRangeMode === "day",
              ...(editScope === "series" ? {
                recurrence_interval_weeks: payload.recurrence_interval_weeks,
                recurrence_frequency: payload.recurrence_frequency,
                recurrence_day_of_month: payload.recurrence_day_of_month,
                recurrence_until: payload.recurrence_until,
              } : {}),
            };
        await api(`/change-requests/${editingDraftRequest.id}/draft`, {
          method: "PUT",
          body: JSON.stringify({ proposed_data: proposedData }),
        });
        setOpen(null);
        setEditingStay(null);
        setEditingDraftRequest(null);
        setSelectedDay(null);
        load();
        return;
      }
      const stayToChange = editingStay;
      if (stayToChange) {
        const update = {
          starts_at: payload.starts_at,
          ends_at: payload.ends_at,
          responsible_user_id: payload.responsible_user_id,
          title: payload.title,
          note: payload.note,
          scope: editScope,
          preserve_remainder: stayRangeMode === "day",
          ...(editScope === "series" && editingStay?.recurrence_rule_id
            ? {
                recurrence_interval_weeks: payload.recurrence_interval_weeks,
                recurrence_frequency: payload.recurrence_frequency,
                recurrence_day_of_month: payload.recurrence_day_of_month,
                recurrence_until: payload.recurrence_until,
              }
            : {}),
        };
        const isAdmin = getSessionUser()?.role === "ADMIN";
        if (isAdmin && !counterRequest) {
          setAdminChoice({ stayId: stayToChange.id, update });
          setOpen(null);
          return;
        }
        await api(
          counterRequest
            ? `/change-requests/${counterRequest.id}/decision`
            : isAdmin
              ? `/stays/${stayToChange.id}`
              : `/stays/${stayToChange.id}/proposals`,
          {
            method: counterRequest ? "POST" : isAdmin ? "PUT" : "POST",
            body: JSON.stringify(
              counterRequest
                ? { decision: "COUNTER", counter_proposal: update }
                : update,
            ),
          },
        );
      } else {
        if (getSessionUser()?.role === "ADMIN") {
          setAdminCreateChoice(payload);
          setOpen(null);
          return;
        }
        const proposalPath = payload.parallel ? "/stay-proposals?parallel=true" : "/stay-proposals";
        await api(proposalPath, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      setOpen(null);
      setEditingStay(null);
      setCounterRequest(null);
      setCreateDraft(null);
      load();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  function openCalendarEvent(
    event: CalendarEvent,
    scope: "occurrence" | "future" | "series" = "occurrence",
  ) {
    const customDefinition = customEventTypes.find((type) => type.name === event.custom_type_label);
    const mayEditEvent = getSessionUser()?.role !== "VIEWER" || Boolean(customDefinition?.can_create);
    if (!mayEditEvent || (event.event_type === "PRIVATE" && event.created_by_id !== getSessionUser()?.id)) {
      const start = new Date(event.starts_at), end = new Date(event.ends_at);
      setReadOnlyInfo({ title:event.title, message:`${start.toLocaleString("de-DE")} – ${end.toLocaleString("de-DE")}${event.description ? `\n\n${event.description}` : ""}\n\nDu besitzt Leserechte und kannst diesen Termin deshalb nicht bearbeiten.`, event });
      return;
    }
    if (event.event_type === "BIRTHDAY" && !event.source_id && (getSessionUser()?.role === "ADMIN" || event.created_by_id === getSessionUser()?.id)) {
      setBirthdayDialog({birthday:null, legacyEvent:event});
      return;
    }
    const interval = event.recurrence_interval || 1;
    setEventRepeatKind(
      event.recurrence_frequency === "MONTHLY"
        ? interval === 1
          ? "monthlySame"
          : "monthlyCustom"
        : interval === 1
          ? "weekly1"
          : interval === 2
            ? "weekly2"
            : "weeklyCustom",
    );
    setEditingDraftRequest(null);
    setEditingEvent(event);
    setEventNotifyParticipants(false);
    setEventType(event.event_type || "GENERAL");
    setSelectedCustomTypeId(customEventTypes.find((type) => type.name === event.custom_type_label)?.id || "");
    setEventAllDay(event.all_day);
    setEventEditScope(scope);
    setOpen("event");
    setError("");
  }
  function showCalendarEvent(event: CalendarEvent) {
    if (event.source_id) {
      const timing = calendarEventTiming(event);
      const details = event.description?.trim() ? `\n\n${event.description.trim()}` : "";
      setReadOnlyInfo({
        title: event.title,
        event,
        message: `${timing}${details}\n\n${event.event_type === "WASTE"
          ? "Dieser Termin wurde aus dem externen Abfallkalender übernommen. Änderungen erfolgen an der Onlinequelle oder über die Einrichtung des Abfallkalenders."
          : event.event_type === "SCHOOL"
            ? "Dieser Termin wurde aus dem Schulkalender übernommen. Änderungen erfolgen an der Onlinequelle der Schule."
            : "Dieser Termin wurde aus einer externen Kalenderquelle übernommen und kann hier nicht bearbeitet werden."}`,
      });
    } else openCalendarEvent(event);
  }
  useEffect(() => {
    if (!target) {
      openedTargetRef.current = "";
      return;
    }
    const targetKey = `${target.kind}-${target.id}-${target.startsAt}`;
    if (openedTargetRef.current === targetKey) return;
    if (target.focusOnly) {
      openedTargetRef.current = targetKey;
      return;
    }
    if (target.kind === "event") {
      const event = events.find((item) => item.id === target.id);
      if (!event) return;
      openedTargetRef.current = targetKey;
      showCalendarEvent(event);
      return;
    }
    if (target.kind === "stay") {
      const stay = stays.find((item) => item.id === target.id);
      if (!stay) return;
      openedTargetRef.current = targetKey;
      openDay(new Date(target.startsAt), [stay], stay);
      return;
    }
    const birthday = customBirthdays.find((item) => item.id === target.id);
    if (!birthday) return;
    openedTargetRef.current = targetKey;
    showBirthday(birthday);
  }, [target, events, stays, customBirthdays, customEventTypes]);
  function childrenForHoliday(holiday: Holiday & { state: string }) {
    return children.filter((child) => child.school_state_code === holiday.state);
  }
  function holidayAudience(holiday: Holiday & { state: string }) {
    const affected = childrenForHoliday(holiday);
    const schoolChildren = children.filter((child) => child.school_state_code);
    if (affected.length === schoolChildren.length && schoolChildren.length > 1) return "Alle Kinder";
    if (affected.length <= 2) return affected.map((child) => child.display_name).join(", ");
    return `${affected.length} Kinder`;
  }
  function holidayDetails(holiday: Holiday & { state: string }) {
    const names = childrenForHoliday(holiday).map((child) => child.display_name).join(", ");
    return `Dieser Ferienzeitraum wird automatisch anhand des hinterlegten Bundeslandes erzeugt und kann nicht direkt im Kalender bearbeitet werden.${names ? `\n\nBetroffene Kinder: ${names}` : ""}`;
  }
  function openDay(day: Date, dayStays: Stay[], selectedStay?: Stay) {
    const source = selectedStay || dayStays[0] || null;
    if (!canWriteCalendar) {
      if (source) setReadOnlyInfo({ title:source.title || `Betreuungszeit: ${children.find((child)=>child.id===source.child_id)?.display_name || "Kind"}`, message:`Bei ${source.responsible_display_name || "Person"}\n${new Date(source.starts_at).toLocaleString("de-DE")} – ${new Date(source.ends_at).toLocaleString("de-DE")}${source.note ? `\n\n${source.note}` : ""}\n\nDu besitzt Leserechte und kannst diese Betreuungszeit deshalb nicht bearbeiten.` });
      return;
    }
    const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const dayEnd = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate() + 1,
    );
    setSelectedDay(day);
    setEditingStaySource(source);
    setStayRangeMode("full");
    setEditingStay(source);
    setEditingDraftRequest(null);
    setCounterRequest(null);
    setEditScope("occurrence");
    setError("");
    setOpen("stay");
  }
  function changeStayRange(mode: "full" | "day") {
    setStayRangeMode(mode);
    if (!editingStaySource || !selectedDay) return;
    if (mode === "full") {
      setEditingStay(editingStaySource);
      return;
    }
    const dayStart = new Date(
      selectedDay.getFullYear(),
      selectedDay.getMonth(),
      selectedDay.getDate(),
    );
    const dayEnd = new Date(
      selectedDay.getFullYear(),
      selectedDay.getMonth(),
      selectedDay.getDate() + 1,
    );
    setEditingStay({
      ...editingStaySource,
      starts_at: new Date(
        Math.max(new Date(editingStaySource.starts_at).getTime(), dayStart.getTime()),
      ).toISOString(),
      ends_at: new Date(
        Math.min(new Date(editingStaySource.ends_at).getTime(), dayEnd.getTime()),
      ).toISOString(),
    });
  }
  async function decide(
    request: ChangeRequest,
    decision: "APPROVE" | "REJECT",
    comment?: string,
  ) {
    setError("");
    try {
      await api(`/change-requests/${request.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision, comment }),
      });
      setApprovingRequest(null);
      setRejectingRequest(null);
      load();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function resendRequests(requestIds: number[], copyToSelf: boolean) {
    if (!requestIds.length) return;
    setRequestBatchBusy(copyToSelf ? "copy" : "resend");
    setRequestNotice("");
    setError("");
    try {
      await api("/change-requests/resend-batch", {
        method: "POST",
        body: JSON.stringify({ request_ids: requestIds, copy_to_self: copyToSelf }),
      });
      setSelectedResendRequestIds([]);
      setRequestNotice(copyToSelf
        ? (requestIds.length === 1 ? "Die Kopie wurde an deine E-Mail-Adresse gesendet." : `${requestIds.length} Anfragen wurden in einer Kopie an deine E-Mail-Adresse zusammengefasst.`)
        : (requestIds.length === 1 ? "Die aktuelle Anfrage wurde erneut gesendet." : `${requestIds.length} Anfragen wurden je Empfänger zusammengefasst erneut gesendet.`));
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setRequestBatchBusy(null);
    }
  }
  function canResendRequest(request: ChangeRequest) {
    return getSessionUser()?.role === "ADMIN" || request.requested_by_id === sessionUserId || request.affected_user_id === sessionUserId;
  }
  function mergePreviewNotice(request: ChangeRequest) {
    if (!request.merge_previews?.length) return null;
    const format = (value: string) => new Date(value).toLocaleString("de-DE");
    return (
      <div className="request-warning" role="note">
        <strong>Hinweis zur Zusammenführung</strong>
        {request.merge_previews.map((preview) => (
          <span key={`${preview.existing_starts_at}-${preview.existing_ends_at}-${preview.merged_ends_at}`}>
            Dieser Vorschlag überschneidet sich mit einer bestehenden Betreuung vom {format(preview.existing_starts_at)} bis {format(preview.existing_ends_at)}. Nach der Bestätigung entsteht daraus eine gemeinsame Betreuung vom {format(preview.merged_starts_at)} bis {format(preview.merged_ends_at)}.
          </span>
        ))}
      </div>
    );
  }
  function requestMailActions(request: ChangeRequest) {
    if (!canResendRequest(request)) return null;
    return <>
      <button type="button" className="secondary" onClick={() => resendRequests([request.id], false)} disabled={requestBatchBusy !== null}>
        {requestBatchBusy === "resend" ? "Wird gesendet …" : "Nochmals senden"}
      </button>
      <button type="button" className="secondary" onClick={() => resendRequests([request.id], true)} disabled={requestBatchBusy !== null}>
        {requestBatchBusy === "copy" ? "Wird gesendet …" : "Kopie an mich"}
      </button>
    </>;
  }
  function requestSelectionControl(request: ChangeRequest) {
    if (resendableRequests.length <= 1 || !canResendRequest(request)) return requestMailActions(request);
    return (
      <label className="request-select">
        <input
          type="checkbox"
          checked={selectedResendRequestIds.includes(request.id)}
          onChange={(event) => setSelectedResendRequestIds((current) => event.target.checked
            ? [...current, request.id]
            : current.filter((id) => id !== request.id))}
        />
        <span>Auswählen</span>
      </label>
    );
  }
  function openGroupReview(request: ChangeRequest) {
    setGroupReview(request);
    setGroupReviewItems((request.proposed_data.items || []).map((item) => ({ ...item })));
    setError("");
  }
  function updateGroupReview(index: number, change: Record<string, unknown>) {
    setGroupReviewItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...change } : item));
  }
  async function decideGroup(decision: "APPROVE" | "REJECT" | "COUNTER") {
    if (!groupReview) return;
    if (decision === "REJECT" && !groupReviewItems.some((item) => item.comment?.trim())) {
      setError("Bitte hinterlasse bei mindestens einem Abschnitt eine Begründung.");
      return;
    }
    setGroupReviewBusy(true);
    setError("");
    try {
      await api(`/change-requests/${groupReview.id}/decision`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          item_comments: Object.fromEntries(groupReviewItems.map((item, index) => [String(index + 1), item.comment || ""]).filter(([, comment]) => comment)),
          counter_proposal: decision === "COUNTER" ? {
            action: "GROUP_CREATE",
            title: groupReview.proposed_data.title,
            items: groupReviewItems.map(({ stay_id: _stayId, ...item }) => item),
          } : null,
        }),
      });
      setGroupReview(null);
      setGroupReviewItems([]);
      load();
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setGroupReviewBusy(false);
    }
  }
  function openCounter(request: ChangeRequest) {
    const proposal = request.proposed_data;
    const preview = request.calendar_previews?.[0];
    const existingStay = stays.find((item) => item.id === request.object_id);
    const childId = existingStay?.child_id ?? request.child_id ?? preview?.child_id;
    if (!childId || !proposal.starts_at || !proposal.ends_at || !proposal.responsible_user_id) {
      setError("Dieser Vorschlag kann nicht als Gegenvorschlag geöffnet werden.");
      return;
    }
    const stay: Stay = existingStay || {
      id: request.object_id,
      child_id: childId,
      responsible_user_id: proposal.responsible_user_id,
      responsible_display_name: proposal.responsible_user_name || request.affected_user_name,
      starts_at: proposal.starts_at,
      ends_at: proposal.ends_at,
      status: "PROPOSED",
      title: proposal.title ?? null,
      note: proposal.note ?? null,
      parallel: proposal.parallel === true,
      recurrence_rule_id: proposal.recurrence_interval_weeks ? request.id : null,
      recurrence_interval_weeks: proposal.recurrence_interval_weeks || null,
      recurrence_frequency: proposal.recurrence_frequency || "WEEKLY",
      recurrence_day_of_month: proposal.recurrence_day_of_month || null,
      recurrence_until: proposal.recurrence_until || null,
    };
    setEditingStay({
      ...stay,
      starts_at: proposal.starts_at,
      ends_at: proposal.ends_at,
      responsible_user_id: proposal.responsible_user_id,
      title: proposal.title === undefined ? stay.title : proposal.title,
      note: proposal.note ?? null,
    });
    setSelectedDay(new Date(proposal.starts_at));
    setEditingStaySource(null);
    setStayRangeMode("full");
    setEditingDraftRequest(null);
    setCounterRequest(request);
    setRepeatKind(draftRepeatKind(request));
    setEditScope((proposal.scope || "occurrence") as "occurrence" | "future" | "series");
    setError("");
    setOpen("stay");
  }
  function openSeries(stay: Stay) {
    if (!canWriteCalendar) return;
    const interval = stay.recurrence_interval_weeks || 1;
    setRepeatKind(
      stay.recurrence_frequency === "MONTHLY"
        ? interval === 1
          ? "monthlySame"
          : "monthlyCustom"
        : interval >= 1 && interval <= 4
          ? `weekly${interval}`
          : "weeklyCustom",
    );
    setEditingStay(stay);
    setEditingDraftRequest(null);
    setSelectedDay(new Date(stay.starts_at));
    setCounterRequest(null);
    setEditScope("series");
    setError("");
    setOpen("stay");
  }
  async function applyAdminChange(asProposal: boolean) {
    if (!adminChoice) return;
    setError("");
    try {
      await api(
        asProposal
          ? `/stays/${adminChoice.stayId}/proposals`
          : `/stays/${adminChoice.stayId}`,
        {
          method: asProposal ? "POST" : "PUT",
          body: JSON.stringify(adminChoice.update),
        },
      );
      setAdminChoice(null);
      setEditingStay(null);
      load();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function applyAdminCreate(asProposal: boolean) {
    if (!adminCreateChoice) return;
    setError("");
    try {
      const proposalPath = asProposal && adminCreateChoice.parallel === true ? "/stay-proposals?parallel=true" : "/stay-proposals";
      await api(asProposal ? proposalPath : "/stays", {
        method: "POST",
        body: JSON.stringify(adminCreateChoice),
      });
      setAdminCreateChoice(null);
      setEditingStay(null);
      load();
    } catch (x) {
      setError((x as Error).message);
      api<Stay[]>("/stays/conflicts", {
        method: "POST",
        body: JSON.stringify(adminCreateChoice),
      })
        .then(setCreateConflicts)
        .catch(() => setCreateConflicts([]));
    }
  }
  async function removeStay() {
    if (!editingStay) return;
    if (getSessionUser()?.role === "ADMIN") {
      setAdminDeleteChoice({ stayId: editingStay.id, scope: editScope });
      setOpen(null);
      setError("");
      return;
    }
    const label =
      editScope === "series"
        ? "die gesamte Serie"
        : editScope === "future"
          ? "diesen und alle zukünftigen Termine"
          : "diese Betreuungszeit";
    setDeleteProposalChoice({
      stayId: editingStay.id,
      scope: editScope,
      label,
    });
    setOpen(null);
  }
  async function sendDeletionProposal() {
    if (!deleteProposalChoice) return;
    setError("");
    try {
      await api(
        `/stays/${deleteProposalChoice.stayId}/deletion-proposals?scope=${deleteProposalChoice.scope}`,
        { method: "POST" },
      );
      setDeleteProposalChoice(null);
      setEditingStay(null);
      load();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function applyAdminDeletion(asProposal: boolean) {
    if (!adminDeleteChoice) return;
    setError("");
    try {
      await api(
        asProposal
          ? `/stays/${adminDeleteChoice.stayId}/deletion-proposals?scope=${adminDeleteChoice.scope}`
          : `/stays/${adminDeleteChoice.stayId}?scope=${adminDeleteChoice.scope}`,
        { method: asProposal ? "POST" : "DELETE" },
      );
      setAdminDeleteChoice(null);
      setEditingStay(null);
      load();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  function draftRequestDetails(request: ChangeRequest): React.ReactNode {
    const proposal = request.proposed_data;
    const before = request.before_data;
    const scopeLabel =
      proposal.scope === "series"
        ? "gesamte Serie"
        : proposal.scope === "future"
          ? "dieser und alle zukünftigen Termine"
          : "einzelne Betreuungszeit";
    const previousPerson = people.find((person) => person.id === before.responsible_user_id);
    const proposedPerson = people.find((person) => person.id === proposal.responsible_user_id);
    const dateRange = (startsAt?: string, endsAt?: string) => startsAt && endsAt
      ? `${new Date(startsAt).toLocaleString("de-DE")} – ${new Date(endsAt).toLocaleString("de-DE")}`
      : "Noch kein Zeitraum angegeben";
    const inclusiveDateRange = (startsAt?: string, endsAt?: string) => startsAt && endsAt
      ? `${new Date(startsAt).toLocaleDateString("de-DE")} – ${new Date(new Date(endsAt).getTime() - 1).toLocaleDateString("de-DE")}`
      : "Noch kein Zeitraum angegeben";
    const draftTag = <span className="tag">Entwurf</span>;
    if (proposal.action === "GROUP_CREATE") {
      return <>
        <strong>{draftTag} Gemeinsame Planung „{proposal.title || "Gemeinsame Planung"}“</strong>
        <small>Für {request.affected_user_name} · {proposal.items?.length || 0} Zeiträume</small>
        <div className="grouprequestitems">
          {(proposal.items || []).map((item, index) => (
            <span key={item.stay_id || index}>
              <b>{item.name}</b> · {children.find((child) => child.id === item.child_id)?.display_name || "Kind"} bei {people.find((person) => person.id === item.responsible_user_id)?.display_name || "unbekannt"} · {inclusiveDateRange(item.starts_at, item.ends_at)}
            </span>
          ))}
        </div>
      </>;
    }
    if (proposal.action === "DELETE") {
      return <>
        <strong>{draftTag} Löschung einer Betreuungszeit</strong>
        <small className="change-comparison">
          <b>{request.child_name || "Kind"}</b>
          <span>Bisher bei: {previousPerson?.display_name || before.responsible_user_name || "unbekannt"}</span>
          <span>Bisheriger Zeitraum: {dateRange(before.starts_at, before.ends_at)}</span>
          <span>Umfang: {scopeLabel}</span>
        </small>
        <small>Für {request.affected_user_name}</small>
      </>;
    }
    if (proposal.action === "CREATE") {
      return <>
        <strong>{draftTag} Neue Betreuungszeit</strong>
        <small className="change-comparison">
          <b>{request.child_name || "Kind"} bei {proposedPerson?.display_name || proposal.responsible_user_name || "unbekannt"}</b>
          <span>Zeitraum: {dateRange(proposal.starts_at, proposal.ends_at)}</span>
          {proposal.title && <span>Titel: {proposal.title}</span>}
          {proposal.note && <span>Notiz: {proposal.note}</span>}
          {proposal.recurrence_interval_weeks && <span>Wiederholung: alle {proposal.recurrence_interval_weeks} {proposal.recurrence_interval_weeks === 1 ? "Woche" : "Wochen"}{proposal.recurrence_until ? ` bis ${new Date(proposal.recurrence_until).toLocaleDateString("de-DE")}` : ""}</span>}
        </small>
        <small>Für {request.affected_user_name}</small>
      </>;
    }
    return <>
      <strong>{draftTag} Änderung einer Betreuungszeit</strong>
      <small className="change-comparison">
        <b>{request.child_name || "Kind"}</b>
        {before.responsible_user_id !== proposal.responsible_user_id && (
          <span>Person: {previousPerson?.display_name || before.responsible_user_name || "unbekannt"} → {proposedPerson?.display_name || proposal.responsible_user_name || "unbekannt"}</span>
        )}
        {(before.starts_at !== proposal.starts_at || before.ends_at !== proposal.ends_at) && (
          <span>Zeitraum: {dateRange(before.starts_at, before.ends_at)} → {dateRange(proposal.starts_at, proposal.ends_at)}</span>
        )}
        {proposal.title !== undefined && before.title !== proposal.title && <span>Titel: {before.title || "–"} → {proposal.title || "–"}</span>}
        {proposal.note !== undefined && before.note !== proposal.note && <span>Notiz: {before.note || "–"} → {proposal.note || "–"}</span>}
        <span>Umfang: {scopeLabel}</span>
      </small>
      <small>Für {request.affected_user_name}</small>
    </>;
  }
  function mobileDayAgenda(position: "top" | "bottom") {
    return <section className={`mobile-day-agenda mobile-agenda-${position}`} aria-live={position === "top" ? "polite" : "off"}>
      <h3>{mobileSelectedDay.toLocaleDateString("de-DE", { weekday:"long", day:"2-digit", month:"long" })}</h3>
      {mobileDayEvents.length === 0 && mobileDayStays.length === 0 && mobileDayBirthdays.length === 0 && mobileDayHolidays.length === 0 && pendingOnDay(mobileSelectedDay, mobileSelectedDayEnd).length === 0 && <p>Keine Einträge an diesem Tag.</p>}
      {pendingOnDay(mobileSelectedDay, mobileSelectedDayEnd).map((preview) => <button className={`pending-agenda${preview.request.status === "DRAFT" ? " draft" : ""}`} key={`${position}-${preview.entry.id}`} onClick={() => { setError(""); setPendingPreview(preview); }}>
        <i className="agenda-entry-icon"><Clock/></i><span><strong>{preview.entry.title}</strong><small>{pendingStatusLabel(preview)}</small></span><ChevronRight/>
      </button>)}
      {mobileDayEvents.map((event) => <button key={`${position}-mobile-event-${event.id}`} onClick={() => showCalendarEvent(event)} style={{"--entry-color":eventDisplayColor(event),"--entry-background":eventColorGradient(event, people)} as React.CSSProperties}>
        <i className="agenda-entry-icon" aria-hidden="true"><EventSymbol eventType={event.event_type} title={event.title} />{!EventSymbol({eventType:event.event_type,title:event.title}) && <i className="agenda-color-dot" />}</i>
        <span><strong>{event.title}</strong><small>{calendarEventTiming(event)}</small></span>
        {event.child_id && children.find((child) => child.id === event.child_id) && <ChildStar child={children.find((child) => child.id === event.child_id)!} />}
        {event.attachment_count > 0 && <i className="agenda-attachment-badge" aria-label={event.attachment_count === 1 ? "Ein Dokument angehängt" : `${event.attachment_count} Dokumente angehängt`}><Paperclip/></i>}
        <ChevronRight />
      </button>)}
      {mobileDayStays.map((stay) => <button key={`${position}-mobile-stay-${stay.id}`} onClick={() => openDay(mobileSelectedDay, mobileDayStays, stay)} style={{"--entry-color":people.find((person) => person.id === stay.responsible_user_id)?.color || "var(--green)"} as React.CSSProperties}>
        <i className="agenda-entry-icon care" aria-hidden="true">{children.find((child) => child.id === stay.child_id) && people.find((person) => person.id === stay.responsible_user_id) && <CareMarkers child={children.find((child) => child.id === stay.child_id)!} responsible={people.find((person) => person.id === stay.responsible_user_id)!} />}</i>
        <span><strong>{children.find((child) => child.id === stay.child_id)?.display_name || "Betreuung"} bei {stay.responsible_display_name || people.find((person) => person.id === stay.responsible_user_id)?.display_name || "Person"}</strong><small>{calendarEventTiming({starts_at:stay.starts_at,ends_at:stay.ends_at,all_day:false} as CalendarEvent)}</small></span><ChevronRight />
      </button>)}
      {mobileDayBirthdays.map((birthday) => <button key={`${position}-mobile-birthday-${birthday.name}-${birthday.birthDate}`} onClick={() => showBirthday(birthday.birthday)} style={{"--entry-color":"var(--birthday)"} as React.CSSProperties}>
        <i className="agenda-entry-icon" aria-hidden="true"><Cake /></i><span><strong>{birthday.name} wird {birthday.age}</strong><small>Geburtstag</small></span><ChevronRight />
      </button>)}
      {mobileDayHolidays.map((holiday) => <button key={`${position}-mobile-holiday-${holiday.state}-${holiday.name}`} onClick={() => setReadOnlyInfo({title:holiday.name,message:holidayDetails(holiday)})} style={{"--entry-color":"var(--holiday)"} as React.CSSProperties}>
        <i className="agenda-entry-icon" aria-hidden="true"><i className="agenda-color-dot" /></i><span><strong>{holiday.name}</strong><small>{holidayAudience(holiday) || "Ferien"}</small></span><ChevronRight />
      </button>)}
    </section>;
  }
  return (
    <>
      <header className="pagehead">
        <div>
          <span className="eyebrow">Planung</span>
          <h1>Kalender</h1>
          <p>Alle Einträge als Termine mit passender Terminart planen.</p>
        </div>
      </header>
      {eventNotificationDrafts.length > 0 && (
        <section className="change-requests draft-requests">
          <h2>Termin-Informationen</h2>
          <p className="muted">Diese Informationen sind vorgemerkt, aber noch nicht versendet.</p>
          {requestNotice && <p className="success">{requestNotice}</p>}
          {error && !open && <p className="error">{error}</p>}
          {eventNotificationDrafts.length > 1 && (
            <div className="request-bulk-actions">
              <label className="request-select">
                <input
                  type="checkbox"
                  checked={selectedEventNotificationIds.length === eventNotificationDrafts.length}
                  onChange={(event) => setSelectedEventNotificationIds(event.target.checked ? eventNotificationDrafts.map((item) => item.id) : [])}
                />
                <span>Alle Informationen auswählen</span>
              </label>
              <button
                type="button"
                className="secondary"
                disabled={!selectedEventNotificationIds.length || eventNotificationBatchBusy !== null}
                onClick={() => sendEventNotificationDrafts(selectedEventNotificationIds)}
              >
                {eventNotificationBatchBusy === "send" ? "Wird versendet …" : "Ausgewählte versenden"}
              </button>
            </div>
          )}
          {eventNotificationDrafts.map((item) => (
            <article key={item.id}>
              <div>
                <strong>{item.event_title}</strong>
                <small>
                  An {item.recipient_user_name} · {item.all_day
                    ? new Date(item.starts_at).toLocaleDateString("de-DE")
                    : `${new Date(item.starts_at).toLocaleString("de-DE")} – ${new Date(item.ends_at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`}
                  {item.child_name ? ` · ${item.child_name}` : ""}
                </small>
              </div>
              <div className="request-actions">
                {eventNotificationDrafts.length > 1 && (
                  <label className="request-select">
                    <input
                      type="checkbox"
                      checked={selectedEventNotificationIds.includes(item.id)}
                      onChange={(event) => setSelectedEventNotificationIds((current) => event.target.checked
                        ? [...current, item.id]
                        : current.filter((id) => id !== item.id))}
                    />
                    <span>Auswählen</span>
                  </label>
                )}
                <button className="secondary" onClick={() => sendEventNotificationDrafts([item.id])} disabled={eventNotificationBatchBusy !== null}>
                  {eventNotificationBatchBusy === "send" ? "Wird versendet …" : "Information versenden"}
                </button>
                <button className="secondary danger" onClick={() => deleteEventNotificationDraft(item)}>Entfernen</button>
              </div>
            </article>
          ))}
        </section>
      )}
      {draftRequests.length > 0 && (
        <section className="change-requests draft-requests">
          <h2>Entwürfe</h2>
          <p className="muted">Diese Anfragen sind noch nicht versendet. Du kannst sie prüfen, ändern oder vollständig löschen.</p>
          {error && !open && <p className="error">{error}</p>}
          {draftRequests.length > 1 && (
            <div className="request-bulk-actions">
              <label className="request-select">
                <input
                  type="checkbox"
                  checked={selectedDraftRequestIds.length === draftRequests.length}
                  onChange={(event) => setSelectedDraftRequestIds(event.target.checked ? draftRequests.map((request) => request.id) : [])}
                />
                <span>Alle Entwürfe auswählen</span>
              </label>
              <button
                type="button"
                className="secondary"
                disabled={!selectedDraftRequestIds.length || requestBatchBusy !== null}
                onClick={() => sendDrafts(selectedDraftRequestIds)}
              >
                {requestBatchBusy === "send" ? "Wird gesendet …" : "Ausgewählte Anfragen versenden"}
              </button>
            </div>
          )}
          {draftRequests.map((request) => {
            return <article key={request.id}>
              <div>
                {draftRequests.length > 1 && (
                  <label className="request-select">
                    <input
                      type="checkbox"
                      checked={selectedDraftRequestIds.includes(request.id)}
                      onChange={(event) => setSelectedDraftRequestIds((current) => event.target.checked
                        ? [...current, request.id]
                        : current.filter((id) => id !== request.id))}
                    />
                    <span>Auswählen</span>
                  </label>
                )}
                {draftRequestDetails(request)}
              </div>
              <div className="request-actions">
                <button onClick={() => openDraftEditor(request)}>Bearbeiten</button>
                {draftRequests.length <= 1 && <button className="secondary" onClick={() => sendDrafts([request.id])} disabled={requestBatchBusy !== null}>{requestBatchBusy === "send" ? "Wird gesendet …" : "Anfrage versenden"}</button>}
                <button className="secondary danger" onClick={() => deleteDraft(request)}>Entwurf löschen</button>
              </div>
            </article>;
          })}
        </section>
      )}
      {visibleRequests.length > 0 && (
        <section className="change-requests">
          <h2>Offene Abstimmungen</h2>
          {requestNotice && <p className="success">{requestNotice}</p>}
          {error && !open && <p className="error">{error}</p>}
          {resendableRequests.length > 1 && (
            <div className="request-bulk-actions">
              <label className="request-select">
                <input
                  type="checkbox"
                  checked={selectedResendRequestIds.length === resendableRequests.length}
                  onChange={(event) => setSelectedResendRequestIds(event.target.checked ? resendableRequests.map((request) => request.id) : [])}
                />
                <span>Alle offenen Anfragen auswählen</span>
              </label>
              <button
                type="button"
                className="secondary"
                disabled={!selectedResendRequestIds.length || requestBatchBusy !== null}
                onClick={() => resendRequests(selectedResendRequestIds, false)}
              >
                {requestBatchBusy === "resend" ? "Wird gesendet …" : "Ausgewählte nochmals senden"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={!selectedResendRequestIds.length || requestBatchBusy !== null}
                onClick={() => resendRequests(selectedResendRequestIds, true)}
              >
                {requestBatchBusy === "copy" ? "Wird gesendet …" : "Ausgewählte als Kopie an mich"}
              </button>
            </div>
          )}
          {visibleRequests.map((request) => {
            const proposal = request.proposed_data;
            const before = request.before_data;
            const canDecide = getSessionUser()?.id === request.affected_user_id;
            const scopeLabel =
              proposal.scope === "series"
                ? "gesamte Serie"
                : proposal.scope === "future"
                  ? "dieser und alle zukünftigen Termine"
                  : "einzelne Betreuungszeit";
            const previousPerson = people.find(
              (person) => person.id === before.responsible_user_id,
            );
            const proposedPerson = people.find(
              (person) => person.id === proposal.responsible_user_id,
            );
            return (
              <article key={request.id} id={`planning-request-${request.id}`}>
                <div>
                  <strong>{request.requested_by_name}</strong>{" "}
                  {proposal.action === "GROUP_CREATE" ? (
                    <>
                      sendet die Gruppenplanung „{proposal.title || "Gemeinsame Planung"}“.
                      <div className="grouprequestitems">
                        {(proposal.items || []).map((item, index) => (
                          <span key={item.stay_id || index}>
                            <b>{item.name}</b> · {children.find((child) => child.id === item.child_id)?.display_name || "Kind"} bei {people.find((person) => person.id === item.responsible_user_id)?.display_name || "unbekannt"} · {new Date(item.starts_at).toLocaleDateString("de-DE")} – {new Date(new Date(item.ends_at).getTime() - 1).toLocaleDateString("de-DE")}
                          </span>
                        ))}
                      </div>
                    </>
                  ) : proposal.action === "DELETE" ? (
                    <>
                      schlägt die Löschung einer Betreuungszeit vor.
                      <small>
                        {request.child_name || "Kind"} · bisher bei{" "}
                        {previousPerson?.display_name || before.responsible_user_name || "unbekannt"} ·{" "}
                        {before.starts_at
                          ? new Date(before.starts_at).toLocaleString("de-DE")
                          : ""}{" "}
                        –{" "}
                        {before.ends_at
                          ? new Date(before.ends_at).toLocaleString("de-DE")
                          : ""}{" "}
                        · {scopeLabel}
                      </small>
                    </>
                  ) : proposal.action === "CREATE" ? (
                    <>
                      schlägt eine neue Betreuungszeit bei{" "}
                      <strong>
                        {proposedPerson?.display_name || proposal.responsible_user_name || "unbekannt"}
                      </strong>{" "}
                      vor.
                      {proposal.title && <strong>{proposal.title}</strong>}
                      {proposal.note && <span>{proposal.note}</span>}
                      <small>
                        {new Date(proposal.starts_at!).toLocaleString("de-DE")}{" "}
                        – {new Date(proposal.ends_at!).toLocaleString("de-DE")}
                        {proposal.recurrence_interval_weeks
                          ? ` · Periodisch alle ${proposal.recurrence_interval_weeks} ${proposal.recurrence_interval_weeks === 1 ? "Woche" : "Wochen"}${proposal.recurrence_until ? ` bis ${new Date(proposal.recurrence_until).toLocaleDateString("de-DE")}` : ""}`
                          : ""}
                      </small>
                    </>
                  ) : (
                    <>
                      schlägt eine Änderung vor.
                      <small className="change-comparison">
                        <b>{request.child_name || "Kind"}</b>
                        {before.responsible_user_id !==
                          proposal.responsible_user_id && (
                          <span>
                            Person: {previousPerson?.display_name || before.responsible_user_name || "unbekannt"}{" "}
                            → {proposedPerson?.display_name || proposal.responsible_user_name || "unbekannt"}
                          </span>
                        )}
                        {(before.starts_at !== proposal.starts_at ||
                          before.ends_at !== proposal.ends_at) && (
                          <span>
                            Zeitraum:{" "}
                            {new Date(before.starts_at!).toLocaleString("de-DE")}{" "}
                            – {new Date(before.ends_at!).toLocaleString("de-DE")}{" "}
                            →{" "}
                            {new Date(proposal.starts_at!).toLocaleString(
                              "de-DE",
                            )}{" "}
                            –{" "}
                            {new Date(proposal.ends_at!).toLocaleString("de-DE")}
                          </span>
                        )}
                        {proposal.title !== undefined && before.title !== proposal.title && (
                          <span>Titel: {before.title || "–"} → {proposal.title || "–"}</span>
                        )}
                        {before.note !== proposal.note && (
                          <span>
                            Notiz: {before.note || "–"} → {proposal.note || "–"}
                          </span>
                        )}
                        <span>Umfang: {scopeLabel}</span>
                      </small>
                    </>
                  )}
                  {mergePreviewNotice(request)}
                </div>
                {proposal.action === "GROUP_CREATE" ? (
                  <div className="request-actions">
                    <button onClick={() => openGroupReview(request)}>
                      {canDecide ? "Planung prüfen" : "Details ansehen"}
                    </button>
                    {requestSelectionControl(request)}
                    {!canDecide && <span className="tag">Wartet auf {request.affected_user_name}</span>}
                  </div>
                ) : canDecide ? (
                  <div className="request-actions">
                    <button onClick={() => setApprovingRequest(request)}>
                      Bestätigen
                    </button>
                    {proposal.action !== "DELETE" && (
                      <button
                        className="secondary"
                        onClick={() => openCounter(request)}
                      >
                        Gegenvorschlag
                      </button>
                    )}
                    <button
                      className="secondary danger"
                      onClick={() => setRejectingRequest(request)}
                    >
                      Ablehnen
                    </button>
                    {requestSelectionControl(request)}
                  </div>
                ) : (
                  <div className="request-actions">
                    <span className="tag">Wartet auf {request.affected_user_name}</span>
                    {requestSelectionControl(request)}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}
      <button type="button" className="secondary request-history-button" onClick={async () => {
        try { setRequestHistory(await api<ChangeRequest[]>("/change-requests?include_closed=true")); }
        catch (x) { setError((x as Error).message); }
      }}>Anfrageverlauf</button>
      {requestHistory && <div className="modal"><section className="panel">
        <button type="button" className="close" onClick={() => setRequestHistory(null)} aria-label="Schließen">×</button>
        <h2>Anfrageverlauf</h2><p>Die letzten 100 Anfragen einschließlich abgeschlossener Anfragen.</p>
        {requestHistory.length === 0 && <p>Noch keine Anfragen.</p>}
        {requestHistory.map((item) => <article key={item.id}>
          <h3>{item.proposed_data.title || item.child_name || "Betreuungsanfrage"}</h3>
          <p>{item.requested_by_name} → {item.affected_user_name} · {new Date(item.created_at).toLocaleDateString("de-DE")}</p>
          <p>{item.status === "DRAFT" ? "Entwurf" : item.status === "CONFIRMED" ? "Bestätigt" : item.status === "REJECTED" ? "Abgelehnt" : item.status === "CANCELLED" ? "Zurückgezogen" : "Bestätigung ausstehend"}</p>
          <p>{item.proposed_data.action === "DELETE" ? "Löschung" : item.proposed_data.action === "GROUP_CREATE" ? "Gruppenplanung" : item.proposed_data.action === "CREATE" ? "Neue Betreuung" : "Änderung"}
            {(item.proposed_data.starts_at || item.before_data.starts_at) && ` · ${new Date((item.proposed_data.starts_at || item.before_data.starts_at)!).toLocaleString("de-DE")} – ${new Date((item.proposed_data.ends_at || item.before_data.ends_at)!).toLocaleString("de-DE")}`}</p>
          {item.proposed_data.items?.map((entry, index) => <p key={index}>{entry.name} · {new Date(entry.starts_at).toLocaleDateString("de-DE")} – {new Date(entry.ends_at).toLocaleDateString("de-DE")}</p>)}
        </article>)}
      </section></div>}
      <div className="calendar-content">
      {(series.length > 0 || eventSeries.length > 0) && (
        <details className="series-list calendar-collapsible">
          <summary>Periodische Einträge</summary>
          <p>Regelmäßige Betreuungszeiten und Terminserien unabhängig vom angezeigten Monat verwalten.</p>
          {series.map((stay) => (
            <article key={stay.recurrence_rule_id}>
              <div>
                <strong>
                  {stay.title || `${children.find((child) => child.id === stay.child_id)?.display_name || "Kind"} bei ${stay.responsible_display_name || "Person"}`} ·{" "}
                  {
                    children.find((child) => child.id === stay.child_id)
                      ?.display_name
                  }{" "}
                  bei {stay.responsible_display_name}
                </strong>
                <small>
                  {stay.recurrence_frequency === "MONTHLY"
                    ? stay.recurrence_interval_weeks === 1
                      ? "Jeden Monat"
                      : `Alle ${stay.recurrence_interval_weeks} Monate`
                    : stay.recurrence_interval_weeks === 1
                      ? "Jede Woche"
                      : `Alle ${stay.recurrence_interval_weeks} Wochen`}{" "}
                  · bis{" "}
                  {stay.recurrence_until
                    ? new Date(stay.recurrence_until).toLocaleDateString(
                        "de-DE",
                      )
                    : "ohne Enddatum"}{" "}
                  · Beginn: {new Date(stay.starts_at).toLocaleString("de-DE")}
                </small>
              </div>
              {canWriteCalendar && <button onClick={() => openSeries(stay)}>Betreuungsserie bearbeiten</button>}
            </article>
          ))}
          {eventSeries.map((event) => (
            <article key={`event-series-${event.recurrence_group}`}>
              <div>
                <strong>
                  {event.title} {event.attachment_count > 0 && <Paperclip className="inline-attachment-icon" size={14}/>}
                </strong>
                <small>
                  {event.recurrence_frequency === "MONTHLY"
                    ? event.recurrence_interval === 1
                      ? "Jeden Monat"
                      : `Alle ${event.recurrence_interval} Monate`
                    : event.recurrence_interval === 1
                      ? "Jede Woche"
                      : `Alle ${event.recurrence_interval} Wochen`} · bis{" "}
                  {event.recurrence_until
                    ? new Date(event.recurrence_until).toLocaleDateString("de-DE")
                    : "ohne Enddatum"} · Beginn:{" "}
                  {new Date(event.starts_at).toLocaleString("de-DE")}
                </small>
              </div>
              {canWriteCalendar && (event.created_by_id === getSessionUser()?.id || (event.event_type !== "PRIVATE" && getSessionUser()?.role === "ADMIN")) && <button onClick={() => openCalendarEvent(event, "series")}>
                Terminserie bearbeiten
              </button>}
            </article>
          ))}
        </details>
      )}
      <details className="calendar-type-filters calendar-collapsible" aria-label="Angezeigte Terminarten">
        <summary>Terminarten ein- und ausblenden</summary>
        <div className="calendar-filter-options">
        {availableEventTypes.map((type) => (
          <label key={type} className={`event-type-chip${hiddenEventTypes.includes(type)?" muted-chip":""}`} style={{"--chip-color":eventTypeDisplayColor(type)} as React.CSSProperties}>
            <input type="checkbox" checked={!hiddenEventTypes.includes(type)} onChange={() => setHiddenEventTypes((current) => {
              const changed = current.includes(type) ? current.filter((item) => item !== type) : [...current, type];
              localStorage.setItem("familienplan-calendar-hidden-types", JSON.stringify(changed));
              return changed;
            })}/>
            <span>{eventTypeLabels[type]}</span>
          </label>
        ))}
        {availableEventTypes.includes("STAY") && <label className={`event-type-chip${showDefaultCare ? "" : " muted-chip"}`} style={{"--chip-color":"var(--green)"} as React.CSSProperties}>
          <input type="checkbox" checked={showDefaultCare} onChange={async (event) => {
            const changed = event.target.checked;
            setShowDefaultCare(changed);
            try {
              await api<CalendarDisplayPreferences>("/settings/calendar-display", {method:"PUT", body:JSON.stringify({show_default_care:changed})});
            } catch (x) {
              setShowDefaultCare(!changed);
              setError((x as Error).message);
            }
          }}/>
          <span>Standardbetreuung aus „Wohnt bei“</span>
        </label>}
        </div>
      </details>
      {mobileDayAgenda("top")}
      <section className={`monthcalendar${canWriteCalendar ? "" : " calendar-readonly"}`}>
        <header className="calendar-navigation">
          <button
            onClick={() =>
              setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
            }
            aria-label="Vorheriger Monat"
          >
            <ChevronLeft />
          </button>
          <h2>
            {month.toLocaleDateString("de-DE", {
              month: "long",
              year: "numeric",
            })}
          </h2>
          <button
            onClick={() =>
              setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
            }
            aria-label="Nächster Monat"
          >
            <ChevronRight />
          </button>
          {canWriteCalendar && <button className="calendar-create" onClick={() => { setEditingEvent(null); setStayToConvert(null); setEventType("GENERAL"); setEventRepeatKind("once"); setEventNotifyParticipants(false); setEventAllDay(true); setSelectedDay(null); setOpen("event"); }}><Plus size={18}/> Termin anlegen</button>}
        </header>
        <div className="weekdays">
          {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="monthgrid">
          {days.map((day) => {
            const dayEnd = new Date(
              day.getFullYear(),
              day.getMonth(),
              day.getDate() + 1,
            );
            const dayStays = stays.filter(
              (stay) =>
                new Date(stay.starts_at) < dayEnd &&
                new Date(stay.ends_at) > day,
            );
            const dayEvents = events.filter(
              (event) =>
                !hiddenEventTypes.includes(event.event_type) &&
                !schoolEventDuplicatesHoliday(event, holidays) &&
                calendarEventOccursOnDay(event, day, dayEnd),
            );
            const duplicateEventIds = new Set(
              dayEvents
                .filter((event) => dayEvents.some((other) =>
                  other.id !== event.id &&
                  Boolean(other.source_id) !== Boolean(event.source_id) &&
                  other.event_type === event.event_type &&
                  other.title.trim().toLocaleLowerCase("de-DE") === event.title.trim().toLocaleLowerCase("de-DE"),
                ))
                .map((event) => event.id),
            );
            const dayHolidays = holidays.filter(
              (holiday) =>
                new Date(`${holiday.starts_on}T00:00:00`) < dayEnd &&
                new Date(`${holiday.ends_on}T23:59:59`) >= day,
            );
            const birthdays = !availableEventTypes.includes("BIRTHDAY") || hiddenEventTypes.includes("BIRTHDAY") ? [] : [
              ...children
                .filter((child) => child.birth_date)
                .map((child) => ({
                  id: `child-${child.id}`,
                  name: child.display_name,
                  birthDate: child.birth_date!,
                  isPrivate: false,
                })),
              ...people
                .filter((person) => person.birth_date)
                .map((person) => ({
                  id: `person-${person.id}`,
                  name: person.display_name,
                  birthDate: person.birth_date!,
                  isPrivate: false,
                })),
              ...customBirthdays.map((birthday) => ({
                id: `birthday-${birthday.id}`,
                name: birthday.display_name,
                birthDate: birthday.birth_date,
                isPrivate: birthday.is_private,
                eventType: birthday.event_type,
              })),
            ]
              .filter((birthday) => {
                return birthdayOccursOnDay(birthday.birthDate, day);
              })
              .map((birthday) => ({
                ...birthday,
                age:
                  day.getFullYear() -
                  new Date(`${birthday.birthDate}T00:00:00`).getFullYear(),
              }));
            const isToday = day.toDateString() === now.toDateString();
            return (
              <article
                className={`${day.getMonth() !== month.getMonth() ? "outside " : ""}${isToday ? "todaycell " : ""}${day.toDateString() === mobileSelectedDay.toDateString() ? "mobile-selected " : ""}${dayHolidays.length ? "holidaycell" : ""}${target?.id === -1 && localDateKey(day) === localDateKey(new Date(target.startsAt)) ? " calendar-highlight" : ""}`}
                data-calendar-date={localDateKey(day)}
                key={day.toISOString()}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest(".dayevent")) return;
                  if (window.matchMedia("(max-width: 900px)").matches) {
                    setMobileSelectedDay(day);
                    return;
                  }
                  if (!canWriteCalendar) return;
                  setSelectedDay(day);
                  setEditingEvent(null);
                  setEventType("GENERAL");
                  setEventRepeatKind("once");
                  setEventNotifyParticipants(false);
                  setEventAllDay(true);
                  setError("");
                  setOpen("event");
                }}
                title={canWriteCalendar ? "Termin an diesem Tag anlegen" : undefined}
                style={dayEvents.some((event) => event.event_type === "WASTE") ? {
                  backgroundColor: "color-mix(in srgb, var(--waste) 9%, white)",
                } : undefined}
              >
                <time dateTime={localDateTime(day).slice(0, 10)}>{day.getDate()}</time>
                <div className="dayentries">
                  {pendingOnDay(day, dayEnd).map((preview) => <button type="button" className={`daypending${preview.request.status === "DRAFT" ? " draft" : ""}`} key={preview.entry.id}
                    title={pendingTitle(preview)}
                    onClick={(event) => { event.stopPropagation(); setError(""); setPendingPreview(preview); }}>
                    <Clock size={14}/><span>{preview.entry.title}</span><small>{pendingStatusLabel(preview)}</small>
                  </button>)}
                  {availableEventTypes.includes("STAY") && !hiddenEventTypes.includes("STAY") && children.map((child) => {
                    const childStays = dayStays
                      .filter((item) => item.child_id === child.id)
                      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
                    if (childStays.length) {
                      return childStays.map((stay) => {
                        const responsible = people.find(
                          (person) => person.id === stay.responsible_user_id,
                        );
                        if (!responsible) return null;
                        const conflictingStay = childStays.find(
                          (other) =>
                            other.id !== stay.id &&
                            other.responsible_user_id !==
                              stay.responsible_user_id &&
                            !stay.parallel &&
                            !other.parallel &&
                            new Date(other.starts_at) <
                              new Date(stay.ends_at) &&
                            new Date(other.ends_at) >
                              new Date(stay.starts_at),
                        );
                        const visibleStart = new Date(
                          Math.max(
                            new Date(stay.starts_at).getTime(),
                            day.getTime(),
                          ),
                        );
                        const visibleEnd = new Date(
                          Math.min(
                            new Date(stay.ends_at).getTime(),
                            dayEnd.getTime(),
                          ),
                        );
                        const showTime =
                          childStays.length > 1 ||
                          visibleStart.getTime() > day.getTime() ||
                          visibleEnd.getTime() < dayEnd.getTime();
                        const timeLabel = showTime
                          ? `${visibleStart.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}–${visibleEnd.getTime() === dayEnd.getTime() ? "24:00" : visibleEnd.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`
                          : "";
                        return (
                          <span
                            className={`daystay exception${conflictingStay ? " stay-conflict" : ""}${target?.kind === "stay" && [target.id, ...(target.relatedIds || [])].includes(stay.id) ? " calendar-highlight" : ""}`}
                            key={`child-${child.id}-stay-${stay.id}`}
                            data-calendar-target={`stay-${stay.id}`}
                            title={
                              conflictingStay
                                ? `Konflikt: gleichzeitig bei ${conflictingStay.responsible_display_name || "einer anderen Person"}`
                                : stay.note || undefined
                            }
                            style={{
                              backgroundColor: `color-mix(in srgb, ${responsible.color} 30%, white)`,
                              color: `color-mix(in srgb, ${responsible.color} 65%, #172d27)`,
                              borderLeftColor: responsible.color,
                            }}
                            onClick={(event) => {
                              event.stopPropagation();
                              openDay(day, dayStays, stay);
                            }}
                          >
                            <CareMarkers child={child} responsible={responsible} />
                            <b>{stay.title || `${child.display_name} bei ${responsible.display_name}`}</b>
                            {stay.note ? ` · ${stay.note}` : ""}
                            {conflictingStay && (
                              <em className="conflict-badge">Konflikt</em>
                            )}
                            {timeLabel && <small>{timeLabel}</small>}
                          </span>
                        );
                      });
                    }
                    if (!showDefaultCare) return null;
                    const responsible = people.find(
                      (person) =>
                        person.id === child.default_responsible_user_id,
                    );
                    return responsible ? (
                      <span
                        className="daystay"
                        key={`child-${child.id}-default`}
                        style={{
                          backgroundColor: `color-mix(in srgb, ${responsible.color} 16%, white)`,
                          color: `color-mix(in srgb, ${responsible.color} 65%, #172d27)`,
                          borderLeftColor: responsible.color,
                        }}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (!canWriteCalendar) {
                            setReadOnlyInfo({ title:`Betreuung: ${child.display_name}`, message:`Standardmäßig bei ${responsible.display_name}.\n\nDies ist die hinterlegte Standardbetreuung und kein einzeln gespeicherter Termin.` });
                            return;
                          }
                          const startsAt = new Date(day);
                          const endsAt = new Date(dayEnd);
                          setCreateDraft({
                            child_id: child.id,
                            responsible_user_id: responsible.id,
                            starts_at: startsAt.toISOString(),
                            ends_at: endsAt.toISOString(),
                            note: null,
                          });
                          setSelectedDay(day);
                          setEditingStay(null);
                          setEditingDraftRequest(null);
                          setRepeatKind("once");
                          setOpen("stay");
                        }}
                      >
                        <CareMarkers child={child} responsible={responsible} />
                        <b>{child.display_name}</b> bei{" "}
                        {responsible.display_name}
                      </span>
                    ) : null;
                  })}
                  {dayEvents.map((event) => (
                    <span
                      className={`dayevent${event.event_type === "WASTE" ? " waste-marker" : ""}${event.child_id ? " has-child-marker" : ""}${target?.kind === "event" && target.id === event.id ? " calendar-highlight" : ""}`}
                      key={`event-${event.id}`}
                      data-calendar-target={`event-${event.id}`}
                      style={{
                        "--event-color": eventDisplayColor(event),
                        "--event-background": eventColorGradient(event, people, true),
                        "--event-dot-background": eventColorGradient(event, people),
                        background: eventColorGradient(event, people, true),
                        color: `color-mix(in srgb, ${eventDisplayColor(event)} 70%, #172d27)`,
                        borderLeft: `3px solid ${eventDisplayColor(event)}`,
                      } as React.CSSProperties}
                      title={event.event_type === "PRIVATE" ? ((event.visible_to_user_ids?.length || 0) > 1 ? "Privater Termin · für ausgewählte Personen sichtbar" : "Privater Termin · nur für mich sichtbar") : undefined}
                      onClick={(clickEvent) => {
                        clickEvent.stopPropagation();
                        showCalendarEvent(event);
                      }}
                      onPointerDown={(pointerEvent) =>
                        pointerEvent.stopPropagation()
                      }
                    >
                      <EventSymbol eventType={event.event_type} title={event.title} className="calendar-event-icon" />
                      {event.child_id && children.find((child) => child.id === event.child_id) && <ChildStar child={children.find((child) => child.id === event.child_id)!} />}
                      {event.title}
                      {event.attachment_count > 0 && (
                        <Paperclip className="inline-attachment-icon" size={14} aria-label={`${event.attachment_count} Dokumente`}/>
                      )}
                      {duplicateEventIds.has(event.id) ? " · Mögliche Dublette" : ""}
                      {!event.source_id && event.description?.trim() && <small className="event-note">{event.description.trim()}</small>}
                      {calendarEventTimeOnDay(event, day, dayEnd) && <small>{calendarEventTimeOnDay(event, day, dayEnd)}</small>}
                    </span>
                  ))}
                  {birthdays.map((birthday) => (
                    <span
                      className={`daybirthday${target?.kind === "birthday" && birthday.id === `birthday-${target.id}` ? " calendar-highlight" : ""}`}
                      key={birthday.id}
                      data-calendar-target={birthday.id.startsWith("birthday-") ? birthday.id : undefined}
                      style={{
                        backgroundColor: "color-mix(in srgb, var(--birthday) 24%, white)",
                        borderLeftColor: "var(--birthday)",
                        color: "color-mix(in srgb, var(--birthday) 70%, #332b18)",
                      }}
                      title="Automatisch erzeugter Termin · Geburtstag"
                      onClick={(event) => {
                        event.stopPropagation();
                        showBirthday(customBirthdays.find((item) => `birthday-${item.id}` === birthday.id));
                      }}
                    >
                      <Cake className="calendar-birthday-icon" aria-hidden="true" /> {birthday.name} wird {birthday.age}
                    </span>
                  ))}
                  {dayHolidays.map((holiday) => (
                    <span
                      className="dayholiday"
                      key={`${holiday.state}-${holiday.name}`}
                      title={holiday.name}
                      onClick={(event) => {
                        event.stopPropagation();
                        setReadOnlyInfo({ title: holiday.name, message: holidayDetails(holiday) });
                      }}
                    >
                      {holiday.name} ·{" "}
                      {holidayAudience(holiday)}
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
        <div className="weekdays weekdays-bottom" aria-label="Wochentage">
          {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day) => (
            <span key={`bottom-${day}`}>{day}</span>
          ))}
        </div>
        <footer className="calendar-navigation calendar-footer-nav">
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Vorheriger Monat"><ChevronLeft /></button>
          <h2>{month.toLocaleDateString("de-DE", { month: "long", year: "numeric" })}</h2>
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Nächster Monat"><ChevronRight /></button>
          {canWriteCalendar && <button className="calendar-create" onClick={() => { setEditingEvent(null); setStayToConvert(null); setEventType("GENERAL"); setEventRepeatKind("once"); setEventNotifyParticipants(false); setEventAllDay(true); setSelectedDay(null); setOpen("event"); }}><Plus size={18}/> Termin anlegen</button>}
        </footer>
      </section>
      {mobileDayAgenda("bottom")}
      </div>
      {readOnlyInfo && <div className="modal confirmmodal" role="dialog" aria-modal="true"><section className="panel"><button type="button" className="close" onClick={() => { setReadOnlyInfo(null); onTargetViewClose?.(); }} aria-label="Schließen">×</button><h2>{readOnlyInfo.title}</h2><p className="readonly-details">{readOnlyInfo.message}</p>{readOnlyInfo.event && <EventAttachments event={readOnlyInfo.event} editable={getSessionUser()?.role !== "VIEWER"} onCountChange={(count) => setEvents((current) => current.map((item) => item.id === readOnlyInfo.event?.id ? {...item, attachment_count:count} : item))}/>}<div className="modalactions"><button type="button" onClick={() => { setReadOnlyInfo(null); onTargetViewClose?.(); }}>Verstanden</button></div></section></div>}
      {open && (
        <div className="modal">
          <form
            className="panel"
            onSubmit={open === "event" ? eventSubmit : staySubmit}
          >
            <button
              type="button"
              className="close"
              onClick={() => {
                setOpen(null);
                setEditingEvent(null);
                setStayToConvert(null);
                setEditingStaySource(null);
                setSelectedDay(null);
                setCounterRequest(null);
                setEditingDraftRequest(null);
                onTargetViewClose?.();
              }}
            >
              ×
            </button>
            <h2>{open === "stay" ? (editingDraftRequest ? "Entwurf bearbeiten" : editingStay ? "Betreuungszeit bearbeiten" : "Betreuungszeit eintragen") : (editingEvent || stayToConvert ? "Termin bearbeiten" : "Termin eintragen")}</h2>
            {error && <p className="error">{error}</p>}
            {open === "event" ? (
              <>
                <Field
                  label="Titel"
                  name="title"
                  defaultValue={editingEvent?.title || stayToConvert?.title || (stayToConvert ? `${children.find((child) => child.id === stayToConvert.child_id)?.display_name || "Kind"} bei ${stayToConvert.responsible_display_name || "Person"}` : "")}
                />
                <label>
                  Terminart
                  <select
                    name="event_type"
                    value={selectedCustomTypeId ? `CUSTOM:${selectedCustomTypeId}` : eventType}
                    onChange={(e) => {
                      if (e.target.value.startsWith("CUSTOM:")) {
                        setSelectedCustomTypeId(e.target.value.slice(7));
                        setEventType("OTHER");
                        return;
                      }
                      const type = e.target.value as EventType;
                      setSelectedCustomTypeId("");
                      if (type === "BIRTHDAY") {
                        setOpen(null);
                        setBirthdayDialog({birthday:null, legacyEvent:editingEvent || undefined});
                        return;
                      }
                      if (type === "STAY") {
                        setEditingStay(null);
                        setEditingStaySource(null);
                        setEditingDraftRequest(null);
                        setStayRangeMode("full");
                        setCounterRequest(null);
                        setCreateDraft(null);
                        setRepeatKind("once");
                        setOpen("stay");
                      } else {
                        setEventType(type);
                      }
                    }}
                  >
                    {creatableEventTypes.map((type) => (
                      <option key={type} value={type}>{eventTypeLabels[type as EventType]}</option>
                    ))}
                    {customEventTypes.filter((type) => type.can_create).map((type) => <option key={`custom-${type.id}`} value={`CUSTOM:${type.id}`}>{type.name}</option>)}
                  </select>
                </label>
                {eventType === "OTHER" && !selectedCustomTypeId && (
                  <Field
                    label="Bezeichnung für Sonstiges"
                    name="custom_type_label"
                    defaultValue={editingEvent?.custom_type_label || ""}
                  />
                )}
                {eventType === "PRIVATE" && (
                  <AudiencePicker
                    key={`private-event-audience-${editingEvent?.id || "new"}`}
                    people={people}
                    initialValues={editingEvent?.event_type === "PRIVATE" ? editingEvent.visible_to_user_ids : []}
                    privateDefault
                  />
                )}
                {!childlessEventTypes.has(eventType) && <label>
                    Kind (optional)
                    <select
                      name="child_id"
                      defaultValue={editingEvent?.child_id || stayToConvert?.child_id || ""}
                    >
                      <option value="">Kein Kind</option>
                      {children.map((c) => (
                        <option value={c.id}>{c.display_name}</option>
                      ))}
                    </select>
                  </label>}
                <MultiSelectPicker
                  title="Weitere teilnehmende Personen"
                  name="participant_user_ids"
                  items={people.filter((person) => person.id !== (editingEvent?.created_by_id || getSessionUser()?.id) && (getSessionUser()?.role === "ADMIN" || getSessionUser()?.allowed_person_color_ids?.includes(person.id))).map((person) => ({id:person.id,label:person.display_name,color:person.color}))}
                  values={editingEvent?.participant_user_ids || []}
                  hint="Die ausgewählten Personen werden am Termin hinterlegt."
                />
                <fieldset className="notification-choice">
                  <legend>Information an teilnehmende Personen</legend>
                  <label className="check">
                    <input type="radio" name="participant_notification" checked={!eventNotifyParticipants} onChange={() => setEventNotifyParticipants(false)} />
                    <span>Nur speichern</span>
                  </label>
                  <label className="check">
                    <input type="radio" name="participant_notification" checked={eventNotifyParticipants} onChange={() => setEventNotifyParticipants(true)} />
                    <span>Information zum Versenden vormerken</span>
                  </label>
                  <p className="hint">Der Termin wird sofort gespeichert. Die Information wird erst in der Planung versendet.</p>
                </fieldset>
                <EventDateFields
                  key={`event-dates-${editingEvent?.id || stayToConvert?.id || "new"}`}
                  allDay={eventAllDay}
                  onAllDayChange={setEventAllDay}
                  initialStart={localDateTime(editingEvent
                    ? new Date(editingEvent.starts_at)
                    : stayToConvert ? new Date(stayToConvert.starts_at)
                    : localDayStart(selectedDay || now))}
                  initialEnd={localDateTime(editingEvent
                    ? new Date(editingEvent.ends_at)
                    : stayToConvert ? new Date(stayToConvert.ends_at)
                    : new Date((selectedDay || now).getFullYear(), (selectedDay || now).getMonth(), (selectedDay || now).getDate(), 1))}
                />
                <Field
                  label="Notizen"
                  name="description"
                  required={false}
                  defaultValue={editingEvent?.description || stayToConvert?.note || ""}
                />
                {editingEvent && (
                  <EventAttachments event={editingEvent} editable onCountChange={(count) => setEvents((current) => current.map((item) => item.id === editingEvent.id ? {...item, attachment_count:count} : item))}/>
                )}
                <EventColorPicker
                  key={`event-color-${editingEvent?.id || stayToConvert?.id || "new"}`}
                  initialColor={editingEvent?.color || people.find((person) => person.id === stayToConvert?.responsible_user_id)?.color || getSessionUser()?.color || "#8B6CC1"}
                  people={people}
                  children={children}
                  allowedEventTypes={availableEventTypes}
                />
                {(!editingEvent || editingEvent.recurrence_group) && <label>
                  Wiederholung
                  <select
                    value={eventRepeatKind}
                    onChange={(event) => setEventRepeatKind(event.target.value)}
                  >
                    <option value="once">Einmalig</option>
                    <option value="weekly1">Jede Woche</option>
                    <option value="weekly2">Alle zwei Wochen</option>
                    <option value="weeklyCustom">Alle X Wochen</option>
                    <option value="monthlySame">Jeden Monat am gleichen Tag</option>
                    <option value="monthlyDay">Jeden Monat am X. Tag</option>
                    <option value="monthlyCustom">Alle X Monate</option>
                  </select>
                </label>}
                {(!editingEvent || editingEvent.recurrence_group) && (eventRepeatKind === "weeklyCustom" ||
                  eventRepeatKind === "monthlyCustom") && (
                  <Field
                    label={
                      eventRepeatKind === "monthlyCustom"
                        ? "Abstand in Monaten"
                        : "Abstand in Wochen"
                    }
                    name="event_repeat_custom"
                    type="number"
                    defaultValue={editingEvent?.recurrence_interval?.toString() || stayToConvert?.recurrence_interval_weeks?.toString() || ""}
                  />
                )}
                {(!editingEvent || editingEvent.recurrence_group) && eventRepeatKind === "monthlyDay" && (
                  <Field
                    label="Tag im Monat (1–31)"
                    name="event_recurrence_day"
                    type="number"
                  />
                )}
                {(!editingEvent || editingEvent.recurrence_group) && eventRepeatKind !== "once" && (
                  <Field
                    label="Wiederholen bis (leer = ohne Ende)"
                    name="event_until"
                    type="date"
                    required={false}
                    defaultValue={
                      editingEvent?.recurrence_until
                        ? editingEvent.recurrence_until.slice(0, 10)
                        : stayToConvert?.recurrence_until
                          ? stayToConvert.recurrence_until.slice(0, 10)
                        : ""
                    }
                  />
                )}
                {editingEvent?.recurrence_group && (
                  <label>
                    Änderung anwenden auf
                    <select
                      value={eventEditScope}
                      onChange={(event) =>
                        setEventEditScope(
                          event.target.value as typeof eventEditScope,
                        )
                      }
                    >
                      <option value="occurrence">Nur diesen Termin</option>
                      <option value="future">
                        Diesen und alle zukünftigen Termine
                      </option>
                      <option value="series">Gesamte Serie</option>
                    </select>
                  </label>
                )}
              </>
            ) : (
              <>
                <Field
                  label="Titel"
                  name="title"
                  required={false}
                  defaultValue={editingStay?.title || String(createDraft?.title || "")}
                />
                <label>
                  Terminart
                  <select
                    value="STAY"
                    disabled={!!editingStay && getSessionUser()?.role !== "ADMIN"}
                    onChange={(event) => {
                      const type = event.target.value as EventType;
                      if (type !== "STAY") {
                        setStayToConvert(editingStay);
                        setEventType(type);
                        setEventAllDay(false);
                        if (editingStay?.recurrence_rule_id) {
                          setEventRepeatKind(
                            editingStay.recurrence_frequency === "MONTHLY"
                              ? editingStay.recurrence_interval_weeks === 1 ? "monthlySame" : "monthlyCustom"
                              : editingStay.recurrence_interval_weeks === 1 ? "weekly1" : editingStay.recurrence_interval_weeks === 2 ? "weekly2" : "weeklyCustom",
                          );
                        }
                        setEditingStay(null);
                        setEditingStaySource(null);
                        setOpen("event");
                      }
                    }}
                  >
                    {creatableEventTypes.map((type) => (
                      <option key={type} value={type}>{eventTypeLabels[type as EventType]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Kind
                  <select
                    name="child_id"
                    required
                    defaultValue={
                      editingStay?.child_id ||
                      Number(createDraft?.child_id) ||
                      undefined
                    }
                  >
                    {children.map((c) => (
                      <option value={c.id}>{c.display_name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Das Kind ist bei
                  <select
                    name="responsible_user_id"
                    required
                    defaultValue={
                      editingStay?.responsible_user_id ||
                      Number(createDraft?.responsible_user_id) ||
                      undefined
                    }
                  >
                    <option value="">Person auswählen</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>{p.display_name}</option>
                    ))}
                  </select>
                </label>
                {editingStaySource && selectedDay &&
                  new Date(editingStaySource.starts_at).toDateString() !==
                    new Date(
                      new Date(editingStaySource.ends_at).getTime() - 1,
                    ).toDateString() && (
                    <label>
                      Zeitraum bearbeiten
                      <select
                        value={stayRangeMode}
                        onChange={(event) =>
                          changeStayRange(
                            event.target.value as "full" | "day",
                          )
                        }
                      >
                        <option value="full">
                          Gesamter Zeitraum (
                          {new Date(
                            editingStaySource.starts_at,
                          ).toLocaleString("de-DE")} – {" "}
                          {new Date(
                            editingStaySource.ends_at,
                          ).toLocaleString("de-DE")})
                        </option>
                        <option value="day">
                          Nur {selectedDay.toLocaleDateString("de-DE")} (Rest des Zeitraums erhalten)
                        </option>
                      </select>
                    </label>
                  )}
                <div className="grid2">
                  <Field
                    key={`stay-start-${editingStay?.starts_at || "new"}`}
                    label="Von"
                    name="starts_at"
                    type="datetime-local"
                    defaultValue={localDateTime(
                      editingStay
                        ? new Date(editingStay.starts_at)
                        : createDraft?.starts_at
                          ? new Date(String(createDraft.starts_at))
                          : selectedDay || now,
                    )}
                  />
                  <Field
                    key={`stay-end-${editingStay?.ends_at || "new"}`}
                    label="Bis"
                    name="ends_at"
                    type="datetime-local"
                    defaultValue={localDateTime(
                      editingStay
                        ? new Date(editingStay.ends_at)
                        : createDraft?.ends_at
                          ? new Date(String(createDraft.ends_at))
                          : new Date((selectedDay || now).getTime() + 86400000),
                    )}
                  />
                </div>
                {(!editingStay ||
                  (editingStay.recurrence_rule_id &&
                    editScope === "series")) && (
                  <label>
                    Wiederholung
                    <select
                      value={repeatKind}
                      onChange={(event) => setRepeatKind(event.target.value)}
                    >
                      {!editingStay && <option value="once">Einmalig</option>}
                      <option value="weekly1">Jede Woche</option>
                      <option value="weekly2">Alle zwei Wochen</option>
                      <option value="weekly3">Alle drei Wochen</option>
                      <option value="weekly4">Alle vier Wochen</option>
                      <option value="weeklyCustom">Alle X Wochen</option>
                      <option value="monthlySame">
                        Jeden Monat am gleichen Tag
                      </option>
                      <option value="monthlyDay">Jeden Monat am X. Tag</option>
                      <option value="monthlyCustom">Alle X Monate</option>
                    </select>
                  </label>
                )}
                {(!editingStay || editScope === "series") &&
                  repeatKind === "monthlyDay" && (
                  <Field
                    label="Tag im Monat (1–31)"
                    name="recurrence_day_of_month"
                    type="number"
                    required={false}
                    defaultValue={
                      editingStay?.recurrence_day_of_month?.toString() || ""
                    }
                  />
                )}
                {(!editingStay || editScope === "series") &&
                  (repeatKind === "weeklyCustom" ||
                    repeatKind === "monthlyCustom") && (
                    <Field
                      label={
                        repeatKind === "monthlyCustom"
                          ? "Abstand in Monaten"
                          : "Abstand in Wochen"
                      }
                      name="repeat_custom"
                      type="number"
                      required={false}
                      defaultValue={
                        editingStay?.recurrence_interval_weeks?.toString() ||
                        ""
                      }
                    />
                  )}
                {(!editingStay || editScope === "series") &&
                  repeatKind !== "once" && (
                  <Field
                    label="Wiederholen bis (leer = ohne Ende)"
                    name="until"
                    type="date"
                    required={false}
                    defaultValue={
                      editingStay?.recurrence_until
                        ? String(editingStay.recurrence_until).slice(0, 10)
                        : createDraft?.recurrence_until
                        ? String(createDraft.recurrence_until).slice(0, 10)
                        : ""
                    }
                  />
                )}
                {!editingStay && !editingDraftRequest && (
                  <>
                    <label className="check">
                      <input
                        type="checkbox"
                        name="parallel"
                        defaultChecked={createDraft?.parallel === true}
                      />
                      <span>Zusätzliche Betreuung parallel eintragen</span>
                    </label>
                    <p className="hint">Die bestehende Betreuung bleibt erhalten. Der neue Zeitraum wird zusätzlich der ausgewählten Person zugeordnet.</p>
                  </>
                )}
                {editingStay?.recurrence_rule_id && (
                  <label>
                    Änderung anwenden auf
                    <select
                      name="scope"
                      value={editScope}
                      onChange={(event) =>
                        setEditScope(event.target.value as typeof editScope)
                      }
                    >
                      <option value="occurrence">Nur diesen Termin</option>
                      <option value="future">
                        Diesen und alle zukünftigen
                      </option>
                      <option value="series">Gesamte Serie</option>
                    </select>
                  </label>
                )}
                <Field
                  label="Notizen"
                  name="note"
                  required={false}
                  defaultValue={
                    editingStay?.note || String(createDraft?.note || "")
                  }
                />
              </>
            )}
            <div className="form-actions">
              <button>
                {editingDraftRequest
                  ? "Entwurf speichern"
                  : counterRequest
                  ? "Gegenvorschlag senden"
                  : editingStay && getSessionUser()?.role !== "ADMIN"
                    ? "Änderung vorschlagen"
                    : !editingStay &&
                        open === "stay" &&
                        getSessionUser()?.role !== "ADMIN"
                      ? "Vorschlag senden"
                      : "Speichern"}
              </button>
              {open === "stay" && editingStay && !counterRequest && !editingDraftRequest && (
                <button
                  type="button"
                  className="delete-button"
                  onClick={removeStay}
                >
                  {getSessionUser()?.role === "ADMIN"
                    ? "Löschen"
                    : "Löschung vorschlagen"}
                </button>
              )}
              {open === "event" &&
                editingEvent &&
                (getSessionUser()?.role === "ADMIN" ||
                  editingEvent.created_by_id === getSessionUser()?.id) && (
                  <button
                    type="button"
                    className="delete-button"
                    onClick={() => setEventDeleteChoice(editingEvent)}
                  >
                    {editingEvent.recurrence_group
                      ? eventEditScope === "series"
                        ? "Serie löschen"
                        : eventEditScope === "future"
                          ? "Diesen und zukünftige löschen"
                          : "Diesen Termin löschen"
                      : "Termin löschen"}
                  </button>
                )}
              <button type="button" className="secondary" onClick={() => { setOpen(null); setEditingEvent(null); setEditingStay(null); setStayToConvert(null); setEditingStaySource(null); setSelectedDay(null); setCounterRequest(null); setError(""); }}>Abbrechen</button>
            </div>
          </form>
        </div>
      )}
      {birthdayDialog && <BirthdayEditor editing={birthdayDialog.birthday} legacyEvent={birthdayDialog.legacyEvent} people={people}
        onClose={() => { setBirthdayDialog(null); onTargetViewClose?.(); }}
        onSaved={() => { setBirthdayDialog(null); setEditingEvent(null); setOpen(null); load(); }} />}
      {pendingPreview && <div className="modal"><section className="panel">
        <button type="button" className="close" onClick={() => setPendingPreview(null)} aria-label="Schließen">×</button>
        <h2><Clock size={24}/> {pendingPreview.request.status === "DRAFT" ? "Entwurf" : "Bestätigung ausstehend"}</h2>
        <h3>{pendingPreview.entry.title}</h3>
        <p>{pendingPreview.request.status === "DRAFT" ? "Noch nicht versendet" : pendingPreview.entry.action === "DELETE" ? "Löschung angefragt" : pendingPreview.entry.action === "UPDATE" ? "Änderung angefragt" : "Neue Betreuung angefragt"}</p>
        <p>{new Date(pendingPreview.entry.starts_at).toLocaleString("de-DE")} – {new Date(pendingPreview.entry.ends_at).toLocaleString("de-DE")}</p>
        <p>{pendingPreview.request.status === "DRAFT" ? `Für ${pendingPreview.request.affected_user_name} vorgesehen` : `Von ${pendingPreview.request.requested_by_name} · Wartet auf ${pendingPreview.request.affected_user_name}`}</p>
        {pendingPreview.entry.note && <p>{pendingPreview.entry.note}</p>}
        {mergePreviewNotice(pendingPreview.request)}
        <div className="modalactions">
          <button onClick={() => { const id = pendingPreview.request.id; setPendingPreview(null); document.getElementById(`planning-request-${id}`)?.scrollIntoView({behavior:"smooth", block:"center"}); }}>Anfrage ansehen</button>
          {pendingPreview.request.requested_by_id === getSessionUser()?.id && <button className="secondary" onClick={async () => {
            try { await api(`/change-requests/${pendingPreview.request.id}/withdraw`, {method:"POST"}); setPendingPreview(null); load(); }
            catch (x) { setError((x as Error).message); }
          }}>Anfrage zurückziehen</button>}
        </div>
        {error && <p className="error">{error}</p>}
      </section></div>}
      {dayCreateChoice && (
        <div className="modal decision-modal">
          <div className="panel">
            <button
              type="button"
              className="close"
              onClick={() => setDayCreateChoice(null)}
            >
              ×
            </button>
            <h2>Termin hinzufügen</h2>
            <p>
              Neuen Termin am{" "}
              <strong>
                {dayCreateChoice.day.toLocaleDateString("de-DE")}
              </strong>{" "}
              eintragen.
            </p>
            <div className="decision-actions create-kind-actions">
              <button
                type="button"
                onClick={() => {
                  setSelectedDay(dayCreateChoice.day);
                  setDayCreateChoice(null);
                  setEditingEvent(null);
                  setEventType("GENERAL");
                  setEventRepeatKind("once");
                  setEventAllDay(true);
                  setError("");
                  setOpen("event");
                }}
              >
                <CalendarDays size={18} /> Termin anlegen
              </button>
              {dayCreateChoice.holidays.length > 0 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    const holiday = dayCreateChoice.holidays[0];
                    const child = children.find(
                      (item) => item.school_state_code === holiday.state,
                    );
                    const startsAt = new Date(`${holiday.starts_on}T00:00:00`);
                    const endsAt = new Date(`${holiday.ends_on}T00:00:00`);
                    endsAt.setDate(endsAt.getDate() + 1);
                    setCreateDraft({
                      child_id: child?.id,
                      responsible_user_id:
                        child?.default_responsible_user_id ||
                        getSessionUser()?.id,
                      starts_at: startsAt.toISOString(),
                      ends_at: endsAt.toISOString(),
                      title: `Ferien: ${holiday.name}`,
                    });
                    setSelectedDay(startsAt);
                    setDayCreateChoice(null);
                    setEditingStay(null);
                    setEditingDraftRequest(null);
                    setCounterRequest(null);
                    setRepeatKind("once");
                    setError("");
                    setOpen("stay");
                  }}
                >
                  <Palmtree size={18} /> Ferienabschnitt planen
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {eventDeleteChoice && (
        <div className="modal decision-modal">
          <div className="panel">
            <button
              type="button"
              className="close"
              onClick={() => setEventDeleteChoice(null)}
            >
              ×
            </button>
            <h2>
              {eventDeleteChoice.recurrence_group && eventEditScope === "series"
                ? "Terminserie löschen?"
                : eventDeleteChoice.recurrence_group && eventEditScope === "future"
                  ? "Zukünftige Termine löschen?"
                : "Termin löschen?"}
            </h2>
            <p>
              {eventDeleteChoice.recurrence_group && eventEditScope === "series"
                ? `Möchtest du die gesamte Serie „${eventDeleteChoice.title}“ mit allen Terminen wirklich löschen?`
                : eventDeleteChoice.recurrence_group && eventEditScope === "future"
                  ? `Möchtest du diesen und alle zukünftigen Termine von „${eventDeleteChoice.title}“ wirklich löschen?`
                : `Möchtest du den Termin „${eventDeleteChoice.title}“ wirklich löschen?`}
            </p>
            {error && <p className="error">{error}</p>}
            <div className="decision-actions">
              <button type="button" className="danger" onClick={deleteEvent}>
                {eventDeleteChoice.recurrence_group && eventEditScope === "series"
                  ? "Gesamte Serie löschen"
                  : eventDeleteChoice.recurrence_group && eventEditScope === "future"
                    ? "Zukünftige Termine löschen"
                  : "Termin löschen"}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setEventDeleteChoice(null)}
              >
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}
      {adminChoice && (
        <div className="modal decision-modal">
          <div className="panel">
            <button
              type="button"
              className="close"
              onClick={() => setAdminChoice(null)}
            >
              ×
            </button>
            <h2>Änderung übernehmen?</h2>
            <p>
              Du kannst die Änderung als Administrator sofort übernehmen oder
              der ausgewählten Person zur Bestätigung senden.
            </p>
            {error && <p className="error">{error}</p>}
            <div className="decision-actions">
              <button type="button" onClick={() => applyAdminChange(false)}>
                Direkt übernehmen
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => applyAdminChange(true)}
              >
                Änderungsanfrage senden
              </button>
            </div>
          </div>
        </div>
      )}
      {adminCreateChoice && (
        <div className="modal decision-modal">
          <div className="panel">
            <button
              type="button"
              className="close"
              onClick={() => setAdminCreateChoice(null)}
            >
              ×
            </button>
            <h2>Betreuungszeit anlegen?</h2>
            <p>
              Du kannst die Betreuungszeit beziehungsweise die Serie sofort anlegen
              oder der aktuell zuständigen Person zur Bestätigung senden.
            </p>
            {error && <p className="error">{error}</p>}
            {createConflicts.map((stay) => (
              <div className="conflict-row" key={stay.id}>
                <span>
                  <b>{stay.responsible_display_name}</b>
                  <small>
                    {new Date(stay.starts_at).toLocaleString("de-DE")} –{" "}
                    {new Date(stay.ends_at).toLocaleString("de-DE")}
                  </small>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAdminCreateChoice(null);
                    setCreateConflicts([]);
                    setEditingStay(stay);
                    setEditingDraftRequest(null);
                    setSelectedDay(new Date(stay.starts_at));
                    setEditScope("occurrence");
                    setError("");
                    setOpen("stay");
                  }}
                >
                  Konflikt öffnen
                </button>
              </div>
            ))}
            <div className="decision-actions">
              <button type="button" onClick={() => applyAdminCreate(false)}>
                Direkt anlegen
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => applyAdminCreate(true)}
              >
                Zur Bestätigung senden
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setCreateDraft(adminCreateChoice);
                  setAdminCreateChoice(null);
                  setEditingDraftRequest(null);
                  setError("");
                  setOpen("stay");
                }}
              >
                Angaben ändern
              </button>
            </div>
          </div>
        </div>
      )}
      {adminDeleteChoice && (
        <div className="modal decision-modal">
          <div className="panel">
            <button
              type="button"
              className="close"
              onClick={() => setAdminDeleteChoice(null)}
            >
              ×
            </button>
            <h2>Betreuungszeit löschen?</h2>
            <p>
              Du kannst als Administrator sofort löschen oder der aktuell
              zuständigen Person eine Löschanfrage senden.
            </p>
            {error && <p className="error">{error}</p>}
            <div className="decision-actions">
              <button type="button" onClick={() => applyAdminDeletion(false)}>
                Sofort löschen
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => applyAdminDeletion(true)}
              >
                Löschung vorschlagen
              </button>
            </div>
          </div>
        </div>
      )}
      {deleteProposalChoice && (
        <div className="modal decision-modal">
          <div className="panel">
            <button
              type="button"
              className="close"
              onClick={() => setDeleteProposalChoice(null)}
            >
              ×
            </button>
            <h2>Löschung vorschlagen?</h2>
            <p>
              Möchtest du {deleteProposalChoice.label} wirklich zur Löschung
              vorschlagen? Die zuständige andere Person muss anschließend
              zustimmen.
            </p>
            <p className="hint">
              Das Enddatum ist nicht eingeschlossen: „bis 04.10., 00:00“
              betrifft den 04.10. nicht.
            </p>
            {error && <p className="error">{error}</p>}
            <div className="decision-actions">
              <button type="button" onClick={sendDeletionProposal}>
                Löschung vorschlagen
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setDeleteProposalChoice(null)}
              >
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}
      {draftDeleteEditor && (
        <div className="modal decision-modal">
          <form className="panel" onSubmit={async (event) => {
            event.preventDefault();
            const scope = String(new FormData(event.currentTarget).get("scope"));
            try {
              await api(`/change-requests/${draftDeleteEditor.id}/draft`, { method: "PUT", body: JSON.stringify({ proposed_data: { action: "DELETE", scope } }) });
              setDraftDeleteEditor(null);
              load();
            } catch (x) {
              setError((x as Error).message);
            }
          }}>
            <button type="button" className="close" onClick={() => setDraftDeleteEditor(null)}>×</button>
            <h2>Löschentwurf bearbeiten</h2>
            <p>Lege fest, welcher Teil der Betreuungszeit vorgeschlagen werden soll.</p>
            {error && <p className="error">{error}</p>}
            <label>Umfang<select name="scope" defaultValue={draftDeleteEditor.proposed_data.scope || "occurrence"}>
              <option value="occurrence">Nur diese Betreuungszeit</option>
              <option value="future">Diese und alle zukünftigen</option>
              <option value="series">Gesamte Serie</option>
            </select></label>
            <div className="decision-actions"><button>Entwurf speichern</button><button type="button" className="secondary danger" onClick={() => setDraftDeleteChoice(draftDeleteEditor)}>Entwurf löschen</button></div>
          </form>
        </div>
      )}
      {groupReview && (
        <div className="modal group-review-modal">
          <div className="panel">
            <button type="button" className="close" onClick={() => setGroupReview(null)}>×</button>
            <h2>{groupReview.status === "DRAFT" ? "Gruppenplanungsentwurf" : "Gruppenplanung prüfen"}</h2>
            <p>{groupReview.status === "DRAFT" ? <label>Titel<input value={groupReview.proposed_data.title || ""} onChange={(event) => setGroupReview((current) => current ? {...current, proposed_data: {...current.proposed_data, title: event.target.value}} : current)} /></label> : <b>{groupReview.proposed_data.title || "Gemeinsame Planung"}</b>} von {groupReview.requested_by_name}</p>
            {error && <p className="error">{error}</p>}
            {(() => {
              const isDraft = groupReview.status === "DRAFT";
              const canEdit = isDraft
                ? getSessionUser()?.id === groupReview.requested_by_id
                : getSessionUser()?.id === groupReview.affected_user_id;
              return <>
            <div className="groupreviewlist">
              {groupReviewItems.map((item, index) => {
                const startDate = new Date(item.starts_at);
                const rawEndDate = new Date(item.ends_at);
                const endAtDayBoundary = rawEndDate.getHours() === 0 && rawEndDate.getMinutes() === 0;
                const endDate = endAtDayBoundary ? new Date(rawEndDate.getTime() - 1) : rawEndDate;
                const dateValue = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
                const timeValue = (date: Date) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
                const startTime = startDate.getHours() === 0 && startDate.getMinutes() === 0 ? "" : timeValue(startDate);
                const endTime = endAtDayBoundary ? "" : timeValue(rawEndDate);
                const toIso = (value: string, time: string, followingDay = false) => {
                  const date = new Date(localInputToIso(`${value}T${time || "00:00"}`));
                  if (followingDay && !time) date.setDate(date.getDate() + 1);
                  return date.toISOString();
                };
                return (
                  <article key={item.stay_id || index}>
                    <header><span className="tag">Abschnitt {index + 1}</span>{isDraft && canEdit ? <input value={item.name} onChange={(event) => updateGroupReview(index, { name: event.target.value })} /> : <strong>{item.name}</strong>}</header>
                    <div className="groupreviewfields">
                      <label>Kind<select disabled={!canEdit} value={item.child_id} onChange={(e) => updateGroupReview(index, { child_id: Number(e.target.value) })}>{children.map((child) => <option key={child.id} value={child.id}>{child.display_name}</option>)}</select></label>
                      <label>Bei Person<select disabled={!canEdit} value={item.responsible_user_id} onChange={(e) => updateGroupReview(index, { responsible_user_id: Number(e.target.value) })}>{people.map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label>
                      <label>Von<input disabled={!canEdit} type="date" value={dateValue(startDate)} onChange={(e) => updateGroupReview(index, { starts_at: toIso(e.target.value, startTime) })} /></label>
                      <label>Von Uhr<input disabled={!canEdit} type="time" value={startTime} onChange={(e) => updateGroupReview(index, { starts_at: toIso(dateValue(startDate), e.target.value) })} placeholder="ganztägig" /></label>
                      <label>Bis<input disabled={!canEdit} type="date" value={dateValue(endDate)} onChange={(e) => updateGroupReview(index, { ends_at: toIso(e.target.value, endTime, true) })} /></label>
                      <label>Bis Uhr<input disabled={!canEdit} type="time" value={endTime} onChange={(e) => updateGroupReview(index, { ends_at: toIso(dateValue(endDate), e.target.value, true) })} placeholder="ganztägig" /></label>
                    </div>
                    <label>Informationen / Notizen (optional)<textarea disabled={!canEdit} value={item.note || ""} onChange={(e) => updateGroupReview(index, { note: e.target.value })} rows={2} /></label>
                    {!isDraft && <label>Kommentar zu diesem Abschnitt<textarea disabled={!canEdit} value={item.comment || ""} onChange={(e) => updateGroupReview(index, { comment: e.target.value })} placeholder="Optional bei Bestätigung oder Gegenvorschlag; bei Ablehnung ist eine Begründung erforderlich." maxLength={1000} /></label>}
                    {isDraft && canEdit && <button type="button" className="secondary danger" onClick={() => setGroupReviewItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Eintrag aus dem Entwurf entfernen</button>}
                  </article>
                );
              })}
            </div>
            {isDraft && canEdit ? (
              <div className="decision-actions groupreviewactions">
                <button type="button" disabled={groupReviewBusy} onClick={() => saveGroupDraft()}>{groupReviewBusy ? "Wird gespeichert …" : "Entwurf speichern"}</button>
                <button type="button" disabled={groupReviewBusy} className="secondary" onClick={() => saveGroupDraft(true)}>Anfrage versenden</button>
                <button type="button" disabled={groupReviewBusy} className="secondary danger" onClick={() => setDraftDeleteChoice(groupReview)}>Entwurf löschen</button>
              </div>
            ) : getSessionUser()?.id === groupReview.affected_user_id ? (
              <div className="decision-actions groupreviewactions">
                <button disabled={groupReviewBusy} onClick={() => decideGroup("APPROVE")}>{groupReviewBusy ? "Wird verarbeitet …" : "Gesamte Planung bestätigen"}</button>
                <button disabled={groupReviewBusy} className="secondary" onClick={() => decideGroup("COUNTER")}>Geänderten Vorschlag senden</button>
                <button disabled={groupReviewBusy} className="secondary danger" onClick={() => decideGroup("REJECT")}>Planung ablehnen</button>
              </div>
            ) : <p className="hint">Diese Fassung wartet auf die Entscheidung von {groupReview.affected_user_name}.</p>}
              </>;
            })()}
          </div>
        </div>
      )}
      {draftDeleteChoice && <ConfirmDialog
        title="Entwurf löschen?"
        message="Der gesamte Entwurf mit allen enthaltenen Einträgen wird dauerhaft gelöscht. Die andere Person erhält keine Benachrichtigung."
        confirmLabel="Entwurf löschen"
        danger
        onCancel={() => setDraftDeleteChoice(null)}
        onConfirm={() => deleteDraft(draftDeleteChoice)}
      />}
      {approvingRequest && (
        <div className="modal decision-modal">
          <form
            className="panel"
            onSubmit={(event) => {
              event.preventDefault();
              const comment = String(new FormData(event.currentTarget).get("comment") || "").trim();
              decide(approvingRequest, "APPROVE", comment || undefined);
            }}
          >
            <button type="button" className="close" onClick={() => setApprovingRequest(null)} aria-label="Schließen">×</button>
            <h2>Vorschlag bestätigen?</h2>
            <p>Der Kommentar wird gespeichert und als „Bestätigungskommentar“ an die Betreuungsnotiz angehängt.</p>
            {error && <p className="error">{error}</p>}
            <label>
              Kommentar (optional)
              <textarea name="comment" maxLength={1000} rows={4} autoFocus />
            </label>
            <div className="decision-actions">
              <button type="submit">Bestätigung senden</button>
              <button type="button" className="secondary" onClick={() => setApprovingRequest(null)}>Abbrechen</button>
            </div>
          </form>
        </div>
      )}
      {rejectingRequest && (
        <div className="modal decision-modal">
          <form
            className="panel"
            onSubmit={(event) => {
              event.preventDefault();
              const comment = String(
                new FormData(event.currentTarget).get("comment") || "",
              ).trim();
              if (comment) decide(rejectingRequest, "REJECT", comment);
            }}
          >
            <button
              type="button"
              className="close"
              onClick={() => setRejectingRequest(null)}
            >
              ×
            </button>
            <h2>Vorschlag ablehnen?</h2>
            <p>
              Die Begründung wird {rejectingRequest.requested_by_name} als
              Benachrichtigung übermittelt.
            </p>
            {error && <p className="error">{error}</p>}
            <label>
              Begründung
              <textarea name="comment" required maxLength={1000} autoFocus />
            </label>
            <div className="decision-actions">
              <button type="submit" className="danger">
                Ablehnung senden
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setRejectingRequest(null)}
              >
                Abbrechen
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

function PeopleScreen({
  people,
  reload,
}: {
  people: User[];
  reload: () => void;
}) {
  const isAdmin = getSessionUser()?.role === "ADMIN";
  const [open, setOpen] = useState<"invite" | "edit" | null>(null),
    [selected, setSelected] = useState<PersonAccess | null>(null),
    [invite, setInvite] = useState(""),
    [inviteEmail, setInviteEmail] = useState<string | null>(null),
    [copied, setCopied] = useState(false),
    [notice, setNotice] = useState<{ title: string; message: string } | null>(null),
    [impersonateChoice, setImpersonateChoice] = useState<User | null>(null),
    [deleteChoice, setDeleteChoice] = useState<User | null>(null),
    [deletingPerson, setDeletingPerson] = useState(false),
    [sendingCalendarLinks, setSendingCalendarLinks] = useState(false),
    [draftRole, setDraftRole] = useState<User["role"]>("EDITOR"),
    [personApiKeys, setPersonApiKeys] = useState<Array<{id:number;name:string;last_used_at:string|null}>>([]),
    [personApiName, setPersonApiName] = useState("ioBroker"),
    [newPersonApiToken, setNewPersonApiToken] = useState<{name:string;token:string}|null>(null),
    [error, setError] = useState(""),
    [children, setChildren] = useState<Child[]>([]),
    [customTypes, setCustomTypes] = useState<CustomCalendarType[]>([]),
    [access, setAccess] = useState<PersonAccess[]>([]);
  function load() {
    api<Child[]>("/children").then(setChildren);
    if (isAdmin) {
      api<CustomCalendarType[]>("/calendar-event-types", {cache:"no-store"}).then(setCustomTypes).catch(() => {});
      api<PersonAccess[]>("/people/access")
        .then(setAccess)
        .catch(() => {});
    }
  }
  useEffect(load, [people.length]);
  function permissions(f: FormData, role: string) {
    return Object.fromEntries(
      f
        .getAll("children")
        .map((id) => [String(id), role === "EDITOR" ? "EDIT" : "VIEW"]),
    );
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      role = String(f.get("role"));
    try {
      if (open === "edit" && selected) {
        await api(`/people/${selected.user.id}/access`, {
          method: "PUT",
          body: JSON.stringify({
            username: String(f.get("username")),
            display_name: String(f.get("display_name")),
            first_name: f.get("first_name") || null,
            last_name: f.get("last_name") || null,
            email: f.get("email") || null,
            role,
            color: String(f.get("color")),
            birth_date: f.get("birth_date") || null,
            allowed_event_types: f.getAll("allowed_event_types"),
            allowed_person_color_ids: f.getAll("allowed_person_color_ids").map(Number),
            visible_custom_event_type_ids: f.getAll("visible_custom_event_type_ids"),
            editable_custom_event_type_ids: f.getAll("editable_custom_event_type_ids"),
            child_permissions: permissions(f, role),
          }),
        });
        setOpen(null);
        load();
        reload();
      } else {
        const r = await api<{ invite_url: string; email: string | null }>("/invitations", {
          method: "POST",
          body: JSON.stringify({
            display_name: f.get("display_name"),
            email: f.get("email") || null,
            send_email: f.get("send_email") === "on",
            role,
            child_permissions: permissions(f, role),
          }),
        });
        setInvite(r.invite_url);
        setInviteEmail(r.email);
        load();
        reload();
      }
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function copy() {
    await navigator.clipboard.writeText(invite);
    setCopied(true);
  }
  async function sendCalendarLinks() {
    if (!selected || sendingCalendarLinks) return;
    setSendingCalendarLinks(true);
    setError("");
    try {
      const result = await api<{ recipient: string }>(`/people/${selected.user.id}/calendar-links/send`, { method: "POST" });
      setNotice({ title: "Kalenderlinks werden versendet", message: `Die Kalenderlinks an ${result.recipient} wurden in die Versandwarteschlange gelegt.` });
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setSendingCalendarLinks(false);
    }
  }
  function edit(p: User) {
    setDraftRole(p.role);
    setSelected(
      access.find((a) => a.user.id === p.id) || {
        user: p,
        child_permissions: {},
      },
    );
    setError("");
    setInvite("");
    setInviteEmail(null);
    setCopied(false);
    setPersonApiKeys([]);
    setPersonApiName("ioBroker");
    setNewPersonApiToken(null);
    api<Array<{id:number;name:string;last_used_at:string|null}>>(`/people/${p.id}/api-tokens`, {cache:"no-store"}).then(setPersonApiKeys).catch(() => {});
    if (p.is_pending) {
      api<{ invite_url: string; email: string | null }>(`/people/${p.id}/invitation`).then((result) => { setInvite(result.invite_url); setInviteEmail(result.email); }).catch(() => {});
    }
    setOpen("edit");
  }
  return (
    <>
      <header className="pagehead">
        <div>
          <span className="eyebrow">Familie</span>
          <h1>Personen</h1>
          <p>
            {isAdmin
              ? "Zugriff und freigegebene Kinder verwalten."
              : "Personen in deiner Familienplanung."}
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={() => {
              setInvite("");
              setInviteEmail(null);
              setSelected(null);
              setCopied(false);
              setError("");
              setDraftRole("EDITOR");
              setOpen("invite");
            }}
          >
            <UserPlus size={18} /> Person einladen
          </button>
        )}
      </header>
      <div className="cards">
        {people.map((p) => (
          <button
            className="childcard"
            key={p.id}
            onClick={() => isAdmin && edit(p)}
            disabled={!isAdmin}
          >
            <div
              className="avatar"
              style={{
                backgroundColor: `color-mix(in srgb, ${p.color} 18%, white)`,
                color: p.color,
              }}
            >
              {p.display_name[0]}
            </div>
            <h2>{p.display_name}</h2>
            <p>{p.is_pending ? "Noch nicht registriert" : p.email}</p>
            <span className="tag">
              {p.is_pending
                ? "Einladung ausstehend"
                : p.role === "ADMIN"
                ? "Administrator"
                : p.role === "EDITOR"
                  ? "Darf planen"
                  : "Nur lesen"}
            </span>
            <p>
              {p.role === "ADMIN"
                ? "Alle Kinder"
                : `${Object.keys(access.find((a) => a.user.id === p.id)?.child_permissions || {}).length} Kinder freigegeben`}
            </p>
          </button>
        ))}
      </div>
      {isAdmin && open && (
        <div className="modal">
          <form className="panel personform" onSubmit={submit}>
            <button
              type="button"
              className="close"
              onClick={() => setOpen(null)}
            >
              ×
            </button>
            <h2>{open === "edit" ? "Person bearbeiten" : "Person einladen"}</h2>
            {error && <p className="error">{error}</p>}
            {invite && open === "invite" ? (
              <>
                <p>Einladungslink – bitte sicher an die Person senden:</p>
                <div className="copyrow">
                  <input
                    readOnly
                    value={invite}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <button
                    type="button"
                    onClick={copy}
                    title="In die Zwischenablage kopieren"
                  >
                    <Copy />
                    {copied ? "Kopiert" : "Kopieren"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <>
                  {open === "invite" && (
                    <>
                      <Field label="Anzeigename" name="display_name" />
                      <Field label="E-Mail-Adresse (optional)" name="email" type="email" required={false} />
                      <label className="check"><input type="checkbox" name="send_email" /><span>Einladungslink sofort per E-Mail senden</span></label>
                    </>
                  )}
                </>
                <label>
                  Zugriff
                  <select
                    name="role"
                    value={draftRole}
                    onChange={(event) => setDraftRole(event.target.value as User["role"])}
                  >
                    <option value="EDITOR">
                      Darf planen und Vorschläge machen
                    </option>
                    <option value="VIEWER">Darf nur lesen</option>
                    <option value="ADMIN">
                      Administrator – Zugriff auf alles
                    </option>
                  </select>
                </label>
                {open === "edit" && (
                  <>
                    {selected?.user.is_pending && invite && (
                      <div className="pending-invitation">
                        <strong>Einladung noch nicht angenommen</strong>
                        <div className="copyrow"><input readOnly value={invite} onFocus={(e) => e.currentTarget.select()} /><button type="button" onClick={copy}><Copy />{copied ? "Kopiert" : "Link kopieren"}</button></div>
                        <button type="button" className="secondary" onClick={async () => {
                          const renewed = await api<{ invite_url: string; email: string | null }>(`/people/${selected.user.id}/invitation/renew`, { method: "POST" });
                          setInvite(renewed.invite_url); setInviteEmail(renewed.email); setCopied(false);
                        }}>Neuen Einladungslink erzeugen</button>
                        {inviteEmail && <button type="button" onClick={async () => {
                          await api(`/people/${selected.user.id}/invitation/send`, { method: "POST" });
                          setNotice({ title: "Einladung wird versendet", message: `Die Einladung an ${inviteEmail} wurde in die Versandwarteschlange gelegt.` });
                        }}>Einladung jetzt per E-Mail senden</button>}
                      </div>
                    )}
                    <Field
                      label="Anzeigename"
                      name="display_name"
                      defaultValue={selected?.user.display_name || ""}
                    />
                    <div className="grid2">
                      <Field
                        label="Vorname"
                        name="first_name"
                        required={false}
                        defaultValue={selected?.user.first_name || ""}
                      />
                      <Field
                        label="Nachname"
                        name="last_name"
                        required={false}
                        defaultValue={selected?.user.last_name || ""}
                      />
                    </div>
                    {selected?.user.is_pending ? (
                      <>
                        <input type="hidden" name="username" value={selected.user.username} />
                        <Field key={`pending-email-${inviteEmail || "empty"}`} label="E-Mail-Adresse (optional)" name="email" type="email" required={false} defaultValue={inviteEmail || ""} />
                        <p className="hint">Den Benutzernamen und das Passwort legt die Person beim Annehmen der Einladung fest. Die E-Mail-Adresse kann vorher geändert oder ergänzt werden.</p>
                      </>
                    ) : (
                      <>
                        <Field label="Benutzername" name="username" defaultValue={selected?.user.username || ""} />
                        <Field label="E-Mail-Adresse" name="email" type="email" defaultValue={selected?.user.email || ""} />
                      </>
                    )}
                    <Field
                      label="Geburtsdatum (optional)"
                      name="birth_date"
                      type="date"
                      required={false}
                      defaultValue={selected?.user.birth_date || ""}
                    />
                    <label>
                      Kalenderfarbe
                      <div className="personcolor">
                        <input
                          type="color"
                          name="color"
                          defaultValue={selected?.user.color || "#3BA4E5"}
                        />
                        <span>Farbe für Betreuungszeiten dieser Person</span>
                      </div>
                    </label>
                  </>
                )}
                <MultiSelectPicker key={`children-${selected?.user.id || "invite"}-${draftRole}`} title="Freigegebene Kinder" name="children" items={children.map((child) => ({id:child.id,label:child.display_name,color:child.color}))} values={children.filter((child) => selected?.user.role === "ADMIN" || !!selected?.child_permissions[String(child.id)]).map((child) => child.id)} hint={children.length ? "Die Berechtigungsstufe ergibt sich aus der gewählten Rolle." : "Noch keine Kinder vorhanden."}/>
                {open === "edit" && (
                  <MultiSelectPicker key={`types-${selected?.user.id}-${draftRole}`} title="Freigeschaltete Terminarten" name="allowed_event_types" items={sortedEventTypes((Object.keys(eventTypeLabels) as EventType[]).filter((type) => type !== "PRIVATE")).map((type) => ({id:type,label:eventTypeLabels[type]}))} values={selected?.user.role === "ADMIN" ? sortedEventTypes((Object.keys(eventTypeLabels) as EventType[]).filter((type) => type !== "PRIVATE")) : selected?.user.allowed_event_types || ["STAY", "BIRTHDAY", "GENERAL", "SCHOOL"]}/>
                )}
                {open === "edit" && (
                  <MultiSelectPicker key={`person-colors-${selected?.user.id}-${draftRole}`} title="Sichtbare Personen" name="allowed_person_color_ids" items={people.filter((person) => person.id !== selected?.user.id).map((person) => ({id:person.id,label:person.display_name,color:person.color}))} values={people.filter((person) => person.id !== selected?.user.id && (draftRole === "ADMIN" || selected?.user.allowed_person_color_ids?.includes(person.id))).map((person) => person.id)} hint={draftRole === "ADMIN" ? "Administratoren sehen automatisch alle Personen – auch später hinzugefügte." : undefined}/>
                )}
                {open === "edit" && customTypes.length > 0 && <>
                  <MultiSelectPicker key={`custom-visible-${selected?.user.id}-${draftRole}`} title="Eigene Terminarten sichtbar" name="visible_custom_event_type_ids" items={customTypes.map((type)=>({id:type.id,label:type.name,color:type.color}))} values={customTypes.filter((type)=>draftRole === "ADMIN" || type.visible_to_user_ids.includes(selected!.user.id) || type.editable_by_user_ids.includes(selected!.user.id)).map((type)=>type.id)} hint="Bearbeitbare Terminarten sind automatisch ebenfalls sichtbar."/>
                  <MultiSelectPicker key={`custom-editable-${selected?.user.id}-${draftRole}`} title="Eigene Terminarten anlegen und bearbeiten" name="editable_custom_event_type_ids" items={customTypes.map((type)=>({id:type.id,label:type.name,color:type.color}))} values={customTypes.filter((type)=>draftRole === "ADMIN" || type.editable_by_user_ids.includes(selected!.user.id)).map((type)=>type.id)} hint="Löschen dürfen weiterhin nur Ersteller und Administratoren."/>
                </>}
                {open === "edit" && selected && !selected.user.is_pending && <fieldset className="person-api-access">
                  <legend>API-Zugriff</legend>
                  <p className="hint">Jeder Schlüssel übernimmt immer die aktuellen Rechte dieser Person. Der geheime Wert wird nur direkt nach dem Erzeugen angezeigt.</p>
                  {newPersonApiToken && <div className="secret-once"><span><strong>{newPersonApiToken.name}</strong> – jetzt sicher speichern:</span><code>{newPersonApiToken.token}</code><button type="button" onClick={() => navigator.clipboard.writeText(newPersonApiToken.token)}>Kopieren</button></div>}
                  <div className="buttonrow"><input value={personApiName} onChange={(event)=>setPersonApiName(event.target.value)} placeholder="z. B. ioBroker" aria-label="Name des API-Schlüssels"/><button type="button" disabled={!personApiName.trim()} onClick={async () => {
                    const result = await api<{id:number;name:string;token:string;last_used_at:null}>(`/people/${selected.user.id}/api-tokens`, {method:"POST",body:JSON.stringify({name:personApiName})});
                    setNewPersonApiToken({name:result.name,token:result.token});
                    setPersonApiKeys((current)=>[...current,{id:result.id,name:result.name,last_used_at:null}]);
                    setPersonApiName("");
                  }}>API-Schlüssel erzeugen</button></div>
                  {personApiKeys.length === 0 ? <p className="hint">Keine aktiven API-Schlüssel</p> : personApiKeys.map((key)=><div className="integration-row" key={key.id}><span><strong>{key.name}</strong><small>{key.last_used_at ? `Zuletzt verwendet: ${new Date(key.last_used_at).toLocaleString("de-DE")}` : "Noch nicht verwendet"}</small></span><button type="button" className="danger" onClick={async()=>{await api(`/people/${selected.user.id}/api-tokens/${key.id}`,{method:"DELETE"});setPersonApiKeys((current)=>current.filter((item)=>item.id!==key.id));if(newPersonApiToken?.name===key.name)setNewPersonApiToken(null)}}>Widerrufen</button></div>)}
                </fieldset>}
                <div className="personform-actions">
                  <button>
                    {open === "edit"
                      ? "Änderungen speichern"
                      : "Einladung erstellen"}
                  </button>
                  {open === "edit" && selected && !selected.user.is_pending && selected.user.email && (
                    <button type="button" className="secondary" onClick={sendCalendarLinks} disabled={sendingCalendarLinks}>
                      {sendingCalendarLinks ? "Wird versendet …" : "Kalenderlinks per E-Mail senden"}
                    </button>
                  )}
                  {open === "edit" && selected && !selected.user.is_pending && selected.user.role !== "ADMIN" && (
                    <button type="button" className="secondary" onClick={() => setImpersonateChoice(selected.user)}>Als diese Person anmelden</button>
                  )}
                  {open === "edit" && selected && selected.user.id !== getSessionUser()?.id && (
                    <button type="button" className="danger" onClick={() => { setDeleteChoice(selected.user); setOpen(null); setError(""); }}>Person löschen</button>
                  )}
                  <button type="button" className="secondary" onClick={() => setOpen(null)}>Abbrechen</button>
                </div>
              </>
            )}
          </form>
        </div>
      )}
      {notice && <div className="modal confirmmodal" role="dialog" aria-modal="true"><section className="panel"><button type="button" className="close" onClick={() => setNotice(null)} aria-label="Schließen">×</button><h2>{notice.title}</h2><p>{notice.message}</p><div className="modalactions"><button type="button" onClick={() => setNotice(null)}>Verstanden</button></div></section></div>}
      {impersonateChoice && <div className="modal confirmmodal" role="dialog" aria-modal="true"><section className="panel"><button type="button" className="close" onClick={() => setImpersonateChoice(null)} aria-label="Schließen">×</button><h2>Ansicht übernehmen?</h2><p>FamilienPlan wird als {impersonateChoice.display_name} geöffnet. Du kannst anschließend wieder zu deinem Administratorkonto zurückkehren.</p><div className="modalactions"><button type="button" onClick={async () => { await api(`/people/${impersonateChoice.id}/impersonate`, { method: "POST" }); location.reload(); }}>Als {impersonateChoice.display_name} öffnen</button><button type="button" className="secondary" onClick={() => setImpersonateChoice(null)}>Abbrechen</button></div></section></div>}
      {deleteChoice && <div className="modal confirmmodal" role="dialog" aria-modal="true"><section className="panel"><button type="button" className="close" onClick={() => { setDeleteChoice(null); setError(""); }} aria-label="Schließen">×</button><h2>Person löschen?</h2><p><strong>{deleteChoice.display_name}</strong> wird dauerhaft aus FamilienPlan entfernt. Bestehen bereits Planungs- oder Kalenderdaten dieser Person, verhindert FamilienPlan das Löschen.</p>{error && <p className="error">{error}</p>}<div className="modalactions"><button type="button" className="danger" disabled={deletingPerson} onClick={async () => { setDeletingPerson(true); setError(""); try { await api(`/people/${deleteChoice.id}`, { method: "DELETE" }); setDeleteChoice(null); reload(); } catch (x) { setError((x as Error).message); } finally { setDeletingPerson(false); } }}>{deletingPerson ? "Wird gelöscht …" : "Person endgültig löschen"}</button><button type="button" className="secondary" disabled={deletingPerson} onClick={() => { setDeleteChoice(null); setError(""); }}>Abbrechen</button></div></section></div>}
    </>
  );
}

function BirthdayEditor({ editing, legacyEvent, people, onClose, onSaved }: {
  editing: Birthday | null; legacyEvent?: CalendarEvent; people: User[]; onClose: () => void; onSaved: () => void;
}) {
  const [deleting, setDeleting] = useState<Birthday | null>(null),
    [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget),
      payload = {
        first_name: String(form.get("first_name")),
        last_name: String(form.get("last_name")),
        display_name: String(form.get("display_name")),
        birth_date: String(form.get("birth_date")),
        is_private: false,
        visible_to_user_ids: form.getAll("visible_to_user_ids").map(Number),
      };
    setError("");
    try {
      await api(legacyEvent ? `/calendar/${legacyEvent.id}/birthday` : editing ? `/birthdays/${editing.id}` : "/birthdays", {
        method: editing && !legacyEvent ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      onSaved();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function remove() {
    if (!deleting) return;
    try {
      await api(`/birthdays/${deleting.id}`, { method: "DELETE" });
      setDeleting(null);
      onSaved();
    } catch (x) {
      setError((x as Error).message);
    }
  }
  return <>
        <div className="modal">
          <form className="panel birthdayform" onSubmit={submit}>
            <button type="button" className="close" onClick={() => onClose()}>×</button>
            <h2>{legacyEvent ? "In Geburtstag umwandeln" : editing ? "Geburtstag bearbeiten" : "Geburtstag anlegen"}</h2>
            {error && <p className="error">{error}</p>}
            <p className="hint">Wird jedes Jahr ganztägig mit dem jeweiligen Alter im Kalender angezeigt.</p>
            {legacyEvent && <p className="hint">Bitte das tatsächliche Geburtsdatum einschließlich Geburtsjahr ergänzen. Der bisherige Termin{legacyEvent.recurrence_group ? " einschließlich seiner Serie" : ""} wird ersetzt. Bisherige Notizen bleiben im Änderungsverlauf erhalten.</p>}
            {legacyEvent?.description && <p>Bisherige Notizen: {legacyEvent.description}</p>}
            {legacyEvent && legacyEvent.attachment_count > 0 && <EventAttachments event={legacyEvent} editable/>}
            <div className="grid2">
              <Field label="Vorname" name="first_name" defaultValue={editing?.first_name || ""} />
              <Field label="Nachname" name="last_name" defaultValue={editing?.last_name || ""} />
            </div>
            <Field label="Anzeigename" name="display_name" defaultValue={editing?.display_name || legacyEvent?.title || ""} />
            <Field label="Geburtsdatum" name="birth_date" type="date" defaultValue={editing?.birth_date || ""} />
            <AudiencePicker
              key={`birthday-audience-${editing?.id || "new"}`}
              people={people}
              initialValues={editing ? editing.visible_to_user_ids : legacyEvent?.visible_to_user_ids}
            />
            <div className="modalactions">
              <button>{legacyEvent ? "In jährlichen Geburtstag umwandeln" : editing ? "Speichern" : "Anlegen"}</button>
              {editing && <button type="button" className="danger secondary" onClick={() => setDeleting(editing)}>Löschen</button>}
            </div>
          </form>
        </div>
      {deleting && (
        <div className="modal confirmmodal">
          <section className="panel">
            <button type="button" className="close" onClick={() => setDeleting(null)} aria-label="Schließen">×</button>
            <h2>Geburtstag löschen?</h2>
            <p>„{deleting.display_name}“ wird dauerhaft aus dem Kalender entfernt.</p>
            <div className="modalactions">
              <button className="danger" onClick={remove}>Löschen</button>
              <button className="secondary" onClick={() => setDeleting(null)}>Abbrechen</button>
            </div>
          </section>
        </div>
      )}
  </>;
}

function BirthdaysScreen() {
  const [items, setItems] = useState<Birthday[]>([]),
    [people, setPeople] = useState<User[]>([]),
    [editing, setEditing] = useState<Birthday | null | undefined>(undefined),
    [error, setError] = useState("");
  const user = getSessionUser();
  function load() {
    api<Birthday[]>("/birthdays").then(setItems).catch((x) => setError((x as Error).message));
    api<User[]>("/people").then(setPeople).catch(() => {});
  }
  useEffect(() => { void load(); }, []);
  return (
    <>
      <header className="pagehead">
        <div>
          <span className="eyebrow">Kalender</span>
          <h1>Geburtstage</h1>
          <p>Geburtstage von Familie, Freunden und weiteren Personen verwalten.</p>
        </div>
        <button onClick={() => { setError(""); setEditing(null); }}>
          <Plus size={18} /> Geburtstag anlegen
        </button>
      </header>
      {error && <p className="error">{error}</p>}
      <div className="cards birthdaycards">
        {items.map((birthday) => {
          const canEdit = user?.role === "ADMIN" || birthday.created_by_id === user?.id;
          return (
            <button
              className="childcard"
              key={birthday.id}
              disabled={!canEdit}
              onClick={() => canEdit && setEditing(birthday)}
            >
              <div className="avatar"><Cake size={18} /></div>
              <h2>{birthday.display_name}</h2>
              <p>{birthday.first_name} {birthday.last_name}</p>
              <p>{new Date(`${birthday.birth_date}T12:00:00`).toLocaleDateString("de-DE")}</p>
              <span className="tag">Termin · Geburtstag</span>
              <span className="tag">{birthday.visible_to_user_ids ? `Für ${birthday.visible_to_user_ids.length} Person(en)` : "Für alle sichtbar"}</span>
            </button>
          );
        })}
      </div>
      {editing !== undefined && <BirthdayEditor editing={editing} people={people}
        onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); load(); }} />}
    </>
  );
}

function WasteCollectionScreen({ people, children, user }: { people: User[]; children: Child[]; user: User }) {
  const [items, setItems] = useState<CalendarEvent[]>([]),
    [editing, setEditing] = useState<CalendarEvent | null | undefined>(undefined),
    [deleting, setDeleting] = useState<CalendarEvent | null>(null),
    [repeat, setRepeat] = useState<"once" | "weekly1" | "weekly2" | "weeklyCustom" | "monthlySame" | "monthlyDay" | "monthlyCustom">("once"),
    [error, setError] = useState(""),
    [calendars, setCalendars] = useState<WasteCalendarSetting[]>([]),
    [calendarSettings, setCalendarSettings] = useState<WasteCalendarSetting | null>(null),
    [calendarDeleteChoice, setCalendarDeleteChoice] = useState<WasteCalendarSetting | null>(null),
    [calendarOpen, setCalendarOpen] = useState(false),
    [syncing, setSyncing] = useState(false),
    [syncMessage, setSyncMessage] = useState("");
  const canEdit = true;
  const loadCalendars = () => api<WasteCalendarSetting[]>("/waste-calendars").then(setCalendars).catch((x) => setError((x as Error).message));
  const load = () => api<CalendarEvent[]>("/waste-appointments").then(setItems).catch((x) => setError((x as Error).message));
  useEffect(() => {
    void load();
    void loadCalendars();
  }, []);
  async function saveCalendar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!calendarSettings) return;
    const form = new FormData(event.currentTarget);
    try {
      const saved = await api<WasteCalendarSetting>(calendarSettings.id ? `/waste-calendars/${calendarSettings.id}` : "/waste-calendars", { method: calendarSettings.id ? "PUT" : "POST", body: JSON.stringify({
        ...calendarSettings, name: String(form.get("name") || "Abfallkalender"),
        enabled: form.get("enabled") === "on",
        provider: String(form.get("provider")) as "AWIDO" | "ICAL",
        customer: String(form.get("customer") || "awld"), city: String(form.get("city") || ""),
        street: String(form.get("street") || ""), calendar_url: String(form.get("calendar_url") || ""),
        color: String(form.get("color") || "#5C8B58"),
        type_colors: Object.fromEntries(Object.keys(wasteTypeLabels).map((type) => [type, String(form.get(`type_color_${type}`) || calendarSettings.type_colors[type])])),
        waste_types: calendarSettings.waste_types,
        visible_to_user_ids: form.getAll("visible_to_user_ids").map(Number),
      }) });
      setCalendarSettings(saved); setCalendarOpen(false); await loadCalendars();
      if (saved.enabled) {
        setSyncing(true);
        const result = await api<{ imported: number; message: string }>(`/waste-calendars/${saved.id}/sync`, { method: "POST" });
        setSyncMessage(`Einstellungen gespeichert. ${result.message}`);
        await loadCalendars();
        load();
        setSyncing(false);
      } else {
        setSyncMessage("Einstellungen gespeichert.");
      }
    } catch (x) { setError((x as Error).message); setSyncing(false); }
  }
  async function syncCalendar(calendar: WasteCalendarSetting) {
    setSyncing(true); setError(""); setSyncMessage("");
    try {
      const result = await api<{ imported: number; message: string }>(`/waste-calendars/${calendar.id}/sync`, { method: "POST" });
      setSyncMessage(result.message); load();
      await loadCalendars();
    } catch (x) { setError((x as Error).message); }
    finally { setSyncing(false); }
  }
  async function toggleCalendarVisibility(calendar: WasteCalendarSetting) {
    try {
      await api(`/waste-calendars/${calendar.id}/personal-visibility?hidden=${!calendar.hidden_for_me}`, {method:"PUT"});
      await loadCalendars();
      window.dispatchEvent(new Event("familienplan:data-changed"));
      setSyncMessage(calendar.hidden_for_me ? `„${calendar.name}“ wird wieder im Kalender angezeigt.` : `„${calendar.name}“ ist für dich ausgeblendet.`);
    } catch (x) { setError((x as Error).message); }
  }
  async function deleteCalendar(calendar: WasteCalendarSetting) {
    try {
      await api(`/waste-calendars/${calendar.id}`, {method:"DELETE"});
      setCalendarDeleteChoice(null);
      setCalendarOpen(false);
      setCalendarSettings(null);
      await loadCalendars();
    } catch (x) { setError((x as Error).message); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const monthly = repeat.startsWith("monthly"),
        frequency = repeat === "once" ? null : monthly ? "MONTHLY" : "WEEKLY",
        interval = repeat === "once" ? null : repeat === "weekly2" ? 2 : ["weeklyCustom", "monthlyCustom"].includes(repeat) ? Number(form.get("repeat_custom")) || null : 1;
      await api(editing ? `/calendar/${editing.id}?scope=${editing.recurrence_group ? "series" : "occurrence"}` : "/calendar", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({
          title: String(form.get("title")), description: form.get("description") || null,
          starts_at: localInputToIso(String(form.get("starts_at"))), ends_at: localInputToIso(String(form.get("ends_at"))),
          all_day: false, category: "FAMILY", event_type: "WASTE", custom_type_label: null,
          child_id: Number(form.get("child_id")) || null, color: String(form.get("color")), is_private: false,
          visible_to_user_ids: form.getAll("visible_to_user_ids").map(Number), recurrence_frequency: frequency,
          recurrence_interval: interval,
          recurrence_day_of_month: repeat === "monthlyDay" ? Number(form.get("recurrence_day")) || null : null,
          recurrence_until: frequency && form.get("recurrence_until") ? localInputToIso(String(form.get("recurrence_until")) + "T23:59") : null,
        }),
      });
      setEditing(undefined); load();
    } catch (x) { setError((x as Error).message); }
  }
  async function remove(item: CalendarEvent) {
    try { await api(`/calendar/${item.id}?scope=${item.recurrence_group ? "series" : "occurrence"}`, { method: "DELETE" }); setEditing(undefined); load(); }
    catch (x) { setError((x as Error).message); }
  }
  const start = editing ? new Date(editing.starts_at) : new Date(), end = editing ? new Date(editing.ends_at) : new Date(start.getTime() + 3600000);
  return <>
    <header className="pagehead"><div><span className="eyebrow">Kalender</span><h1>Abfallkalender</h1><p>Automatische Abfuhrpläne gezielt freigeben und eigene Abholtermine verwalten.</p></div><div className="waste-import-actions">{user.role === "ADMIN" && <button className="secondary" onClick={() => { setCalendarSettings({id:null, name:"Neuer Abfallkalender", owner_user_id:user.id, can_manage:true, can_delete:true, hidden_for_me:false, enabled:false, provider:"AWIDO", customer:"awld", city:"", street:"", calendar_url:"", color:"#5C8B58", type_colors:{bio:"#795548",yellow:"#E4B820",residual:"#4F5963",paper:"#3979B8",hazardous:"#B33A3A",other:"#5C8B58"},waste_types:[],visible_to_user_ids:[],last_sync_at:null,last_result:null,last_error:null}); setCalendarOpen(true); }}><Plus size={18}/> Kalender</button>}{canEdit && <button onClick={() => { setError(""); setRepeat("once"); setEditing(null); }}><Plus size={18}/> Abholtermin</button>}</div></header>
    {error && <p className="error">{error}</p>}
    {syncMessage && <p className="success">{syncMessage}</p>}
    {calendars.sort((a, b) => Number(a.hidden_for_me) - Number(b.hidden_for_me)).map((calendar) => <section className={`themebox waste-import-card${calendar.hidden_for_me ? " is-muted" : ""}`} key={calendar.id}>
      <div><h2>{calendar.name}</h2><p className="muted">{calendar.hidden_for_me ? "Für dich ausgeblendet · " : ""}{calendar.enabled ? `${calendar.provider === "AWIDO" ? `${calendar.city} · ${calendar.street}` : "iCal/WebCal"} · tägliche Synchronisierung` : "Noch nicht aktiviert"}</p>
      {calendar.last_sync_at && <small>Zuletzt synchronisiert: {new Date(calendar.last_sync_at).toLocaleString("de-DE")}{calendar.last_result?.events !== undefined ? ` · ${calendar.last_result.events} Termine` : ""}</small>}
      {calendar.last_error && <p className="error">{calendar.last_error}</p>}</div>
      <div className="waste-import-actions"><button type="button" className="secondary" onClick={() => toggleCalendarVisibility(calendar)}>{calendar.hidden_for_me ? "Für mich einblenden" : "Für mich ausblenden"}</button>{calendar.can_manage && <><button type="button" className="secondary" onClick={() => { setCalendarSettings(calendar); setCalendarOpen(true); }}>Einrichten</button>{calendar.enabled && <button type="button" onClick={() => syncCalendar(calendar)} disabled={syncing}>{syncing ? "Synchronisiere …" : "Jetzt synchronisieren"}</button>}</>}</div>
    </section>)}
    <h2 className="sectiontitle">Manuell angelegte Abholtermine</h2>
    {!items.length && <p className="hint">Keine manuellen Abholtermine vorhanden. Automatisch importierte Termine findest du im normalen Kalender.</p>}
    <div className="cards">{items.map((item) => <button className="childcard" key={item.id} onClick={() => { if (!canEdit) return; setRepeat(item.recurrence_frequency === "MONTHLY" ? item.recurrence_interval === 1 ? "monthlySame" : "monthlyCustom" : item.recurrence_frequency === "WEEKLY" ? item.recurrence_interval === 2 ? "weekly2" : item.recurrence_interval === 1 ? "weekly1" : "weeklyCustom" : "once"); setEditing(item); }} disabled={!canEdit}><div className="avatar"><Trash2 size={18}/></div><h2>{item.title}</h2><p>{new Date(item.starts_at).toLocaleString("de-DE")}</p><span className="tag">Termin · Abfallkalender{item.recurrence_group ? " · Serie" : ""}</span></button>)}</div>
    {editing !== undefined && <div className="modal"><form className="panel" onSubmit={submit}><button type="button" className="close" onClick={() => setEditing(undefined)}>×</button><h2>{editing ? "Abholtermin bearbeiten" : "Abholtermin anlegen"}</h2>
      <Field label="Abfallart / Titel" name="title" defaultValue={editing?.title || ""}/>
      <label>Kind (optional)<select name="child_id" defaultValue={editing?.child_id || (children.length === 1 ? children[0].id : "")}><option value="">Ganze Familie</option>{children.map((child) => <option key={child.id} value={child.id}>{child.display_name}</option>)}</select></label>
      <div className="grid2"><Field label="Abholung" name="starts_at" type="datetime-local" defaultValue={localDateTime(start)}/><Field label="Ende" name="ends_at" type="datetime-local" defaultValue={localDateTime(end)}/></div>
      <label>Wiederholung<select value={repeat} onChange={(event) => setRepeat(event.target.value as typeof repeat)}><option value="once">Einmalig</option><option value="weekly1">Jede Woche</option><option value="weekly2">Alle zwei Wochen</option><option value="weeklyCustom">Alle X Wochen</option><option value="monthlySame">Jeden Monat am gleichen Tag</option><option value="monthlyDay">Jeden Monat am X. Tag</option><option value="monthlyCustom">Alle X Monate</option></select></label>
      {(repeat === "weeklyCustom" || repeat === "monthlyCustom") && <Field label={repeat === "monthlyCustom" ? "Abstand in Monaten" : "Abstand in Wochen"} name="repeat_custom" type="number" defaultValue={editing?.recurrence_interval?.toString() || ""}/>}
      {repeat === "monthlyDay" && <Field label="Tag im Monat (1–31)" name="recurrence_day" type="number" defaultValue={new Date(editing?.starts_at || Date.now()).getDate().toString()}/>}
      {repeat !== "once" && <Field label="Wiederholen bis (leer = ohne Ende)" name="recurrence_until" type="date" required={false} defaultValue={editing?.recurrence_until?.slice(0, 10) || ""}/>}
      <Field label="Notiz" name="description" required={false} defaultValue={editing?.description || ""}/><label>Farbe<input name="color" type="color" defaultValue={editing?.color || "#5C8B58"}/></label>
      <AudiencePicker key={`waste-audience-${editing?.id || "new"}`} people={people} initialValues={editing?.visible_to_user_ids}/>
      <div className="modalactions"><button>{editing ? "Speichern" : "Anlegen"}</button>{editing && <button type="button" className="danger secondary" onClick={() => setDeleting(editing)}>Löschen</button>}</div>
    </form></div>}
    {deleting && <div className="modal confirmmodal"><section className="panel"><button type="button" className="close" onClick={() => setDeleting(null)}>×</button><h2>{deleting.recurrence_group ? "Abholserie löschen?" : "Abholtermin löschen?"}</h2><p>{deleting.recurrence_group ? `Die gesamte Serie „${deleting.title}“ mit allen Abholterminen wird dauerhaft gelöscht.` : `Der Abholtermin „${deleting.title}“ wird dauerhaft gelöscht.`}</p><div className="modalactions"><button type="button" className="danger" onClick={async () => { await remove(deleting); setDeleting(null); }}>{deleting.recurrence_group ? "Gesamte Serie löschen" : "Termin löschen"}</button><button type="button" className="secondary" onClick={() => setDeleting(null)}>Abbrechen</button></div></section></div>}
    {calendarOpen && calendarSettings && <div className="modal"><form className="panel" onSubmit={saveCalendar}><button type="button" className="close" onClick={() => setCalendarOpen(false)}>×</button><h2>Abfallkalender einrichten</h2>
      <Field label="Name" name="name" defaultValue={calendarSettings.name}/>
      <label className="check"><input type="checkbox" name="enabled" defaultChecked={calendarSettings.enabled}/><span>Automatische tägliche Synchronisierung aktivieren</span></label>
      <label>Anbieter<select name="provider" value={calendarSettings.provider} onChange={(e) => setCalendarSettings({...calendarSettings, provider: e.target.value as "AWIDO" | "ICAL"})}><option value="AWIDO">AWIDO</option><option value="ICAL">iCal-/WebCal-Adresse</option></select></label>
      {calendarSettings.provider === "AWIDO" ? <><Field label="AWIDO-Kennung" name="customer" defaultValue={calendarSettings.customer || "awld"}/><div className="grid2"><Field label="Gemeinde / Stadt" name="city" defaultValue={calendarSettings.city}/><Field label="Ortsteil / Straße" name="street" defaultValue={calendarSettings.street}/></div><p className="hint">Für Hohenahr-Ahrdt: Kennung <code>awld</code>, Gemeinde <code>Hohenahr</code>, Ortsteil <code>Ahrdt</code>.</p></> : <Field label="iCal-/WebCal-Adresse" name="calendar_url" type="url" defaultValue={calendarSettings.calendar_url}/>}
      <label>Grundfarbe des Abfallkalenders<div className="themepicker"><input type="color" name="color" value={calendarSettings.color || "#5C8B58"} onChange={(event) => setCalendarSettings({...calendarSettings, color: event.target.value})}/><code>{(calendarSettings.color || "#5C8B58").toUpperCase()}</code></div></label>
      <fieldset className="waste-type-colors"><legend>Farben der Abfallarten</legend>{Object.entries(wasteTypeLabels).map(([type, label]) => <label key={type}><span>{label}</span><div className="themepicker"><input type="color" name={`type_color_${type}`} value={calendarSettings.type_colors[type]} onChange={(event) => setCalendarSettings({...calendarSettings, type_colors: {...calendarSettings.type_colors, [type]: event.target.value}})}/><code>{calendarSettings.type_colors[type].toUpperCase()}</code></div></label>)}</fieldset>
      <fieldset className="waste-type-colors"><legend>Importierte Abfallarten</legend>{calendarSettings.waste_types.length ? calendarSettings.waste_types.map((type) => <label className="check" key={type.id}><input type="checkbox" checked={type.enabled} onChange={(event) => setCalendarSettings({...calendarSettings, waste_types:calendarSettings.waste_types.map((item) => item.id === type.id ? {...item,enabled:event.target.checked} : item)})}/><span>{type.label}</span></label>) : <p className="hint">Die verfügbaren Abfallarten werden bei der ersten Synchronisierung erkannt. Danach kannst du sie hier einzeln ein- oder ausschalten.</p>}</fieldset>
      <MultiSelectPicker key={`waste-visible-${calendarSettings.id || "new"}`} title="Sichtbar für" name="visible_to_user_ids" items={people.filter((person) => person.role !== "ADMIN").map((person) => ({id:person.id,label:person.display_name,color:person.color}))} values={calendarSettings.visible_to_user_ids} hint="Administratoren sehen die Termine immer."/>
      <div className="modalactions"><button>Einstellungen speichern</button>{calendarSettings.id && calendarSettings.can_delete && <button type="button" className="danger secondary" onClick={() => setCalendarDeleteChoice(calendarSettings)}>Kalender löschen</button>}</div>
    </form></div>}
    {calendarDeleteChoice && <ConfirmDialog
      title="Abfallkalender löschen?"
      message={`Abfallkalender „${calendarDeleteChoice.name}“ und alle importierten Termine dieses Kalenders werden dauerhaft gelöscht.`}
      confirmLabel="Kalender löschen"
      danger
      onCancel={() => setCalendarDeleteChoice(null)}
      onConfirm={() => deleteCalendar(calendarDeleteChoice)}
    />}
  </>;
}

function HolidaysScreen({
  children,
  onPlan,
  planningItems,
}: {
  children: Child[];
  onPlan: (holiday: HolidayPlanningDraft & { kind: PlanningItem["kind"] }) => void;
  planningItems: PlanningItem[];
}) {
  const year = new Date().getFullYear(),
    [state, setState] = useState("HE"),
    [childId, setChildId] = useState(""),
    [items, setItems] = useState<Array<Holiday & { year: number }>>([]),
    [publicItems, setPublicItems] = useState<Array<Holiday & { year: number }>>([]),
    [schoolItems, setSchoolItems] = useState<CalendarEvent[]>([]),
    [plannedStays, setPlannedStays] = useState<Stay[]>([]),
    [pendingPlanning, setPendingPlanning] = useState<ChangeRequest[]>([]),
    [error, setError] = useState("");
  function load() {
    setError("");
    const years = Array.from({ length: 5 }, (_, index) => year + index);
    Promise.all(
      years.map((itemYear) =>
        api<Holiday[]>(`/holidays?year=${itemYear}&state=${state}`).then(
          (holidays) =>
            holidays.map((holiday) => ({ ...holiday, year: itemYear })),
        ),
      ),
    )
      .then((values) => setItems(values.flat()))
      .catch((x) => setError((x as Error).message));
    Promise.all(
      years.map((itemYear) =>
        api<Holiday[]>(`/public-holidays?year=${itemYear}&state=${state}`).then(
          (holidays) =>
            holidays.map((holiday) => ({ ...holiday, year: itemYear })),
        ),
      ),
    )
      .then((values) => setPublicItems(values.flat()))
      .catch((x) => setError((x as Error).message));
    if (childId) {
      const from = new Date(year, 0, 1),
        to = new Date(year + 5, 0, 1);
      api<CalendarEvent[]>(
        `/calendar?from_at=${from.toISOString()}&to_at=${to.toISOString()}`,
      )
        .then((events) =>
          setSchoolItems(
            events.filter(
              (event) =>
                event.child_id === Number(childId) &&
                event.category === "SCHOOL" &&
                /brück|beweglich|unterrichtsfrei|schulfrei|ferien|feiertag/i.test(
                  `${event.title} ${event.description || ""}`,
                ),
            ),
          ),
        )
        .catch((x) => setError((x as Error).message));
      api<Stay[]>(
        `/children/${childId}/stays?from_at=${from.toISOString()}&to_at=${to.toISOString()}`,
      )
        .then(setPlannedStays)
        .catch((x) => setError((x as Error).message));
      api<ChangeRequest[]>("/change-requests")
        .then(setPendingPlanning)
        .catch((x) => setError((x as Error).message));
    } else {
      setSchoolItems([]);
      setPlannedStays([]);
      setPendingPlanning([]);
    }
  }
  useEffect(load, [state, childId]);
  function selectChild(value: string) {
    setChildId(value);
    const child = children.find((item) => item.id === Number(value));
    if (child?.school_state_code) setState(child.school_state_code);
  }
  useEffect(() => {
    if (children.length === 1 && !childId) {
      selectChild(String(children[0].id));
    }
  }, [children.length, childId]);
  type OverviewEntry = {
    key: string;
    year: number;
    name: string;
    startsOn: string;
    endsOn: string;
    kind: "FERIEN" | "FEIERTAG" | "SCHULE";
  };
  const holidayEntries = new Map<string, OverviewEntry>();
  items.forEach((item) => {
    const key = `ferien-${item.name}-${item.starts_on}-${item.ends_on}`;
    if (!holidayEntries.has(key))
      holidayEntries.set(key, {
        key,
        year: item.year,
        name: item.name,
        startsOn: item.starts_on,
        endsOn: item.ends_on,
        kind: "FERIEN",
      });
  });
  publicItems.forEach((item) => {
    const key = `feiertag-${item.name}-${item.starts_on}-${item.ends_on}`;
    if (!holidayEntries.has(key))
      holidayEntries.set(key, {
        key,
        year: item.year,
        name: item.name,
        startsOn: item.starts_on,
        endsOn: item.ends_on,
        kind: "FEIERTAG",
      });
  });
  schoolItems.filter((item) => !schoolEventDuplicatesHoliday(item, [...items, ...publicItems])).forEach((item) => {
    const start = new Date(item.starts_at),
      end = new Date(item.ends_at),
      inclusiveEnd = item.all_day
        ? new Date(end.getTime() - 1)
        : end,
      startsOn = localDateTime(start).slice(0, 10),
      endsOn = localDateTime(inclusiveEnd).slice(0, 10),
      key = `schule-${item.id}`;
    holidayEntries.set(key, {
      key,
      year: start.getFullYear(),
      name: item.title,
      startsOn,
      endsOn,
      kind: "SCHULE",
    });
  });
  const entriesByYear = Array.from(holidayEntries.values())
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.name.localeCompare(b.name))
    .reduce<Record<number, OverviewEntry[]>>((groups, entry) => {
      (groups[entry.year] ||= []).push(entry);
      return groups;
    }, {});
  function isAlreadyPlanned(entry: OverviewEntry) {
    const selectedChild = Number(childId);
    if (!selectedChild) return false;
    const inDraft = planningItems.some(
      (item) =>
        item.child_id === selectedChild &&
        item.name === entry.name &&
        item.starts_on === entry.startsOn &&
        item.ends_on === entry.endsOn,
    );
    if (inDraft) return true;
    const inPendingRequest = pendingPlanning.some((request) =>
      (request.proposed_data.items || []).some((item) => {
        const startsOn = localDateTime(new Date(item.starts_at)).slice(0, 10),
          endsOn = localDateTime(new Date(new Date(item.ends_at).getTime() - 1)).slice(0, 10);
        return item.child_id === selectedChild && item.name === entry.name && startsOn === entry.startsOn && endsOn === entry.endsOn;
      }),
    );
    if (inPendingRequest) return true;
    return plannedStays.some((stay) => {
      const startsOn = localDateTime(new Date(stay.starts_at)).slice(0, 10),
        inclusiveEnd = new Date(new Date(stay.ends_at).getTime() - 1),
        endsOn = localDateTime(inclusiveEnd).slice(0, 10);
      return (
        (stay.title || stay.note) === entry.name &&
        startsOn === entry.startsOn &&
        endsOn === entry.endsOn
      );
    });
  }
  function addEntry(entry: OverviewEntry) {
    const planKind: PlanningItem["kind"] = entry.kind === "FEIERTAG"
      ? "FEIERTAG"
      : entry.kind === "SCHULE"
        ? /brück/i.test(entry.name) ? "BRUECKENTAG" : "FREI"
        : "FERIEN";
    onPlan({
      name: entry.name,
      starts_on: entry.startsOn,
      ends_on: entry.endsOn,
      child_id: Number(childId) || null,
      kind: planKind,
    });
  }
  return (
    <>
      <header className="pagehead">
        <div>
          <span className="eyebrow">
            Freie Tage {year}–{year + 4}
          </span>
          <h1>Ferien & Feiertage</h1>
          <p>Ferien, gesetzliche Feiertage und schulindividuelle freie Tage chronologisch nach Jahr.</p>
        </div>
        <div className="holidayfilters">
          <label className="statepick">
            Kind
            <select
              value={childId}
              onChange={(e) => selectChild(e.target.value)}
            >
              <option value="">Alle / ohne Kind</option>
              {children.map((child) => (
                <option value={child.id} key={child.id}>
                  {child.display_name}
                </option>
              ))}
            </select>
          </label>
          <label className="statepick">
            Bundesland
            <select value={state} onChange={(e) => setState(e.target.value)}>
              {[
                ["BW", "Baden-Württemberg"],
                ["BY", "Bayern"],
                ["BE", "Berlin"],
                ["BB", "Brandenburg"],
                ["HB", "Bremen"],
                ["HH", "Hamburg"],
                ["HE", "Hessen"],
                ["MV", "Mecklenburg-Vorpommern"],
                ["NI", "Niedersachsen"],
                ["NW", "Nordrhein-Westfalen"],
                ["RP", "Rheinland-Pfalz"],
                ["SL", "Saarland"],
                ["SN", "Sachsen"],
                ["ST", "Sachsen-Anhalt"],
                ["SH", "Schleswig-Holstein"],
                ["TH", "Thüringen"],
              ].map(([v, n]) => (
                <option value={v} key={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      {!childId && (
        <p className="holidayhint">Wähle ein Kind aus, um auch schulindividuelle Brücken- und freie Tage anzuzeigen.</p>
      )}
      {Object.entries(entriesByYear).map(([entryYear, entries]) => (
        <section className="holidayyear" key={entryYear}>
          <header>
            <h2>{entryYear}</h2>
          </header>
          <div className="holidaylist">
            {entries.map((entry) => {
              const date = new Date(`${entry.startsOn}T12:00:00`),
                bridgeDate = entry.kind === "FEIERTAG"
                  ? date.getDay() === 4
                    ? new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
                    : date.getDay() === 2
                      ? new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1)
                      : null
                  : null,
                alreadyPlanned = isAlreadyPlanned(entry);
              return (
                <article key={entry.key}>
                  {entry.kind === "FERIEN" ? <Palmtree /> : <CalendarDays />}
                  <div>
                    <h3>{entry.name} <span className="tag">{entry.kind === "FERIEN" ? "Ferien" : entry.kind === "FEIERTAG" ? "Feiertag" : "Schulkalender"}</span></h3>
                    <p>{date.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })}{entry.endsOn !== entry.startsOn ? ` – ${new Date(`${entry.endsOn}T12:00:00`).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })}` : ""}</p>
                    {bridgeDate && <small>Möglicher Brückentag: {bridgeDate.toLocaleDateString("de-DE")}</small>}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}

function PlanningScreen({
  items,
  children,
  people,
  onChange,
}: {
  items: PlanningItem[];
  children: Child[];
  people: User[];
  onChange: (items: PlanningItem[]) => void;
}) {
  const [error, setError] = useState(""),
    [sourceChildId, setSourceChildId] = useState(""),
    [sourceYear, setSourceYear] = useState(new Date().getFullYear()),
    [sourceHolidays, setSourceHolidays] = useState<Holiday[]>([]),
    [sourcePublic, setSourcePublic] = useState<Holiday[]>([]),
    [sourceBusy, setSourceBusy] = useState(false),
    [dragActive, setDragActive] = useState(false),
    [splitId, setSplitId] = useState<string | null>(null),
    [splitStart, setSplitStart] = useState(""),
    [splitTime, setSplitTime] = useState("10:00"),
    [splitPersonId, setSplitPersonId] = useState(""),
    [planTitle, setPlanTitle] = useState("Ferien- und Jahresplanung"),
    [recipientId, setRecipientId] = useState(""),
    [submitting, setSubmitting] = useState(false),
    [success, setSuccess] = useState("");
  useEffect(() => {
    if (!sourceChildId && children.length === 1)
      setSourceChildId(String(children[0].id));
  }, [children.length, sourceChildId]);
  useEffect(() => {
    const child = children.find((entry) => entry.id === Number(sourceChildId));
    if (!child) return;
    const state = child.school_state_code || "HE";
    setSourceBusy(true);
    Promise.all([
      api<Holiday[]>(`/holidays?year=${sourceYear}&state=${state}`),
      api<Holiday[]>(`/public-holidays?year=${sourceYear}&state=${state}`),
    ])
      .then(([holidays, publicHolidays]) => {
        setSourceHolidays(holidays);
        setSourcePublic(publicHolidays);
      })
      .catch((x) => setError((x as Error).message))
      .finally(() => setSourceBusy(false));
  }, [sourceChildId, sourceYear, children.length]);
  function addSource(item: Holiday, kind: PlanningItem["kind"]) {
    setError("");
    if (sourceInDraft(item)) {
      setError("Dieser Zeitraum ist bereits im aktuellen Planungsentwurf enthalten.");
      return;
    }
    onChange([
      ...items,
      {
        ...item,
        id: clientId(),
        kind,
        child_id: Number(sourceChildId) || null,
        responsible_user_id: null,
        starts_time: "",
        ends_time: "",
      },
    ]);
  }
  function sourceInDraft(item: Holiday) {
    const selectedChild = Number(sourceChildId) || null;
    return items.some((entry) =>
      entry.child_id === selectedChild && entry.name === item.name &&
      entry.starts_on === item.starts_on && entry.ends_on === item.ends_on
    );
  }
  function dragSource(event: React.DragEvent, item: Holiday, kind: PlanningItem["kind"]) {
    event.dataTransfer.effectAllowed = "copy";
    const value = JSON.stringify({ item, kind });
    event.dataTransfer.setData("application/x-familienplan", value);
    event.dataTransfer.setData("text/plain", value);
  }
  function dropSource(event: React.DragEvent) {
    event.preventDefault();
    setDragActive(false);
    try {
      const transferred =
        event.dataTransfer.getData("application/x-familienplan") ||
        event.dataTransfer.getData("text/plain");
      const value = JSON.parse(transferred);
      if (value?.item && value?.kind) addSource(value.item, value.kind);
    } catch {
      setError("Der Zeitraum konnte nicht übernommen werden.");
    }
  }
  function addCustom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const starts_on = String(form.get("starts_on"));
    const ends_on = String(form.get("ends_on"));
    const starts_time = String(form.get("starts_time") || "");
    const ends_time = String(form.get("ends_time") || "");
    if (ends_on < starts_on) {
      setError("Das Ende muss am oder nach dem Beginn liegen.");
      return;
    }
    setError("");
    onChange([
      ...items,
      {
        id: clientId(),
        name: String(form.get("name")) || "Freier Planungszeitraum",
        note: String(form.get("note") || "").trim() || null,
        starts_on,
        ends_on,
        child_id: Number(form.get("child_id")) || null,
        responsible_user_id: Number(form.get("responsible_user_id")) || null,
        starts_time,
        ends_time,
        kind: "FREI",
      },
    ]);
    e.currentTarget.reset();
  }
  function update(id: string, change: Partial<PlanningItem>) {
    onChange(items.map((item) => item.id === id ? { ...item, ...change } : item));
  }
  function beginSplit(item: PlanningItem) {
    setSplitId(item.id);
    const starts = new Date(`${item.starts_on}T12:00:00`);
    const ends = new Date(`${item.ends_on}T12:00:00`);
    const middle = new Date(starts.getTime() + (ends.getTime() - starts.getTime()) / 2);
    setSplitStart(`${middle.getFullYear()}-${String(middle.getMonth() + 1).padStart(2, "0")}-${String(middle.getDate()).padStart(2, "0")}`);
    setSplitTime("10:00");
    setSplitPersonId(item.responsible_user_id ? String(item.responsible_user_id) : "");
    setError("");
  }
  function applySplit(item: PlanningItem) {
    const originalStart = new Date(`${item.starts_on}T${item.starts_time || "00:00"}:00`);
    const originalEnd = new Date(`${item.ends_on}T${item.ends_time || "00:00"}:00`);
    if (!item.ends_time) originalEnd.setDate(originalEnd.getDate() + 1);
    const boundary = new Date(`${splitStart}T${splitTime || "00:00"}:00`);
    if (boundary <= originalStart || boundary >= originalEnd) {
      setError("Die Übergabe muss nach dem Beginn und vor dem Ende des Zeitraums liegen.");
      return;
    }
    const parts: PlanningItem[] = [
      {
        ...item,
        id: clientId(),
        ends_on: splitStart,
        ends_time: splitTime,
      },
      {
      ...item,
      id: clientId(),
      starts_on: splitStart,
      starts_time: splitTime,
      responsible_user_id: Number(splitPersonId) || null,
      },
    ];
    onChange(items.flatMap((entry) => entry.id === item.id ? parts : [entry]));
    setSplitId(null);
    setError("");
  }
  async function submitPlanning(mode: "direct" | "proposal") {
    if (items.some((item) => !item.child_id || !item.responsible_user_id)) {
      setError("Bitte ordne jedem Zeitraum ein Kind und eine Person zu.");
      return;
    }
    if (items.some((item) => item.ends_on < item.starts_on)) {
      setError("Bei mindestens einem Abschnitt liegt das Ende vor dem Beginn.");
      return;
    }
    if (mode === "proposal" && !recipientId) {
      setError("Bitte wähle aus, wer die Gruppenplanung bestätigen soll.");
      return;
    }
    const dateTime = (value: string, time: string, followingDay = false) => {
      const date = new Date(localInputToIso(`${value}T${time || "00:00"}`));
      if (followingDay) date.setDate(date.getDate() + 1);
      return date.toISOString();
    };
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      await api(`/planning-groups?mode=${mode}`, {
        method: "POST",
        body: JSON.stringify({
          title: planTitle,
          affected_user_id: mode === "proposal" ? Number(recipientId) : null,
          items: items.map((item) => ({
            child_id: item.child_id,
            responsible_user_id: item.responsible_user_id,
            starts_at: dateTime(item.starts_on, item.starts_time || ""),
            ends_at: dateTime(item.ends_on, item.ends_time || "", !item.ends_time),
            name: item.name,
            note: item.note?.trim() || null,
            kind: item.kind,
          })),
        }),
      });
      setSuccess(mode === "direct" ? "Die Planung wurde direkt in den Kalender übernommen." : "Die Gruppenanfrage wurde gesendet.");
      onChange([]);
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <>
      <header className="pagehead">
        <div>
          <span className="eyebrow">Gemeinsamer Entwurf</span>
          <h1>Planung zusammenstellen</h1>
          <p>Mehrere Ferien, Feiertage und freie Zeiträume in einer Planung sammeln.</p>
        </div>
      </header>
      <section className="planningsources">
        <div className="planningsourcehead">
          <div><h2>Ferien und Feiertage</h2><p>In den Entwurf ziehen oder mit „Hinzufügen“ übernehmen.</p></div>
          <div className="sourcefilters">
            <label>Kind<select value={sourceChildId} onChange={(e) => setSourceChildId(e.target.value)}>{children.map((child) => <option key={child.id} value={child.id}>{child.display_name}</option>)}</select></label>
            <label>Jahr<select value={sourceYear} onChange={(e) => setSourceYear(Number(e.target.value))}>{Array.from({ length: 5 }, (_, index) => new Date().getFullYear() + index).map((year) => <option key={year}>{year}</option>)}</select></label>
          </div>
        </div>
        {sourceBusy ? <p className="muted">Ferien und Feiertage werden geladen …</p> : (
          <div className="sourcecolumns">
            <details open>
              <summary>Schulferien <span>{sourceHolidays.length}</span></summary>
              <div className="sourcecards">{sourceHolidays.map((item) => { const used=sourceInDraft(item); return <article className={used?"in-draft":""} key={`${item.name}-${item.starts_on}`} draggable={!used} onDragStart={(e) => !used && dragSource(e, item, "FERIEN")}><div><strong>{item.name}</strong><small>{new Date(`${item.starts_on}T12:00`).toLocaleDateString("de-DE")} – {new Date(`${item.ends_on}T12:00`).toLocaleDateString("de-DE")}</small></div><button disabled={used} onClick={() => addSource(item, "FERIEN")}>{used?"Im Entwurf":"Hinzufügen"}</button></article>})}</div>
            </details>
            <details open>
              <summary>Feiertage <span>{sourcePublic.length}</span></summary>
              <div className="sourcecards">{sourcePublic.map((item) => { const used=sourceInDraft(item); return <article className={used?"in-draft":""} key={`${item.name}-${item.starts_on}`} draggable={!used} onDragStart={(e) => !used && dragSource(e, item, "FEIERTAG")}><div><strong>{item.name}</strong><small>{new Date(`${item.starts_on}T12:00`).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" })}</small></div><button disabled={used} onClick={() => addSource(item, "FEIERTAG")}>{used?"Im Entwurf":"Hinzufügen"}</button></article>})}</div>
            </details>
          </div>
        )}
      </section>
      <section className="planningcomposer">
        <h2>Freien Zeitraum hinzufügen</h2>
        {error && <p className="error">{error}</p>}
        <form onSubmit={addCustom} className="planningform">
          <Field label="Bezeichnung" name="name" required={false} />
          <label>Kind<select name="child_id" required defaultValue={children.length === 1 ? children[0].id : ""}><option value="" disabled>Bitte auswählen</option>{children.map((child) => <option key={child.id} value={child.id}>{child.display_name}</option>)}</select></label>
          <label>Vorgesehen bei<select name="responsible_user_id" defaultValue=""><option value="">Noch offen</option>{people.map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label>
          <Field label="Von" name="starts_on" type="date" />
          <Field label="Uhrzeit von (optional)" name="starts_time" type="time" required={false} />
          <Field label="Bis" name="ends_on" type="date" />
          <Field label="Uhrzeit bis (optional)" name="ends_time" type="time" required={false} />
          <label className="planningnotes">Informationen / Notizen (optional)<textarea name="note" rows={2} placeholder="Zum Beispiel Treffpunkt oder mitzubringende Sachen" /></label>
          <button><Plus size={18} /> Zum Entwurf</button>
        </form>
      </section>
      <section
        className={`planningdraft ${dragActive ? "dragactive" : ""}`}
        onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }}
        onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragActive(false); }}
        onDrop={dropSource}
      >
        <div className="planningdrafthead">
          <div><h2>Planungsentwurf</h2><p>{items.length} {items.length === 1 ? "Zeitraum" : "Zeiträume"} gesammelt</p></div>
          {items.length > 0 && <button className="secondary" onClick={() => onChange([])}>Entwurf leeren</button>}
        </div>
        {!items.length && <p className="emptyplanning">Ferien oder Feiertage hierher ziehen – oder einen freien Zeitraum eintragen.</p>}
        {items.map((item) => (
          <article className="planningitem" key={item.id}>
            <div className="planningitemtitle"><span className="tag">{item.kind === "BRUECKENTAG" ? "Brückentag" : item.kind.charAt(0) + item.kind.slice(1).toLowerCase()}</span><strong>{item.name}</strong><small>{new Date(`${item.starts_on}T12:00:00`).toLocaleDateString("de-DE")} – {new Date(`${item.ends_on}T12:00:00`).toLocaleDateString("de-DE")}</small></div>
            <label>Kind<select value={item.child_id || ""} onChange={(e) => update(item.id, { child_id: Number(e.target.value) || null })}><option value="">Bitte auswählen</option>{children.map((child) => <option key={child.id} value={child.id}>{child.display_name}</option>)}</select></label>
            <label>Vorgesehen bei<select value={item.responsible_user_id || ""} onChange={(e) => update(item.id, { responsible_user_id: Number(e.target.value) || null })}><option value="">Noch offen</option>{people.map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label>
            <div className="planningdates">
              <label>Von<input type="date" value={item.starts_on} max={item.ends_on} onChange={(e) => update(item.id, { starts_on: e.target.value })} /></label>
              <label>Bis<input type="date" value={item.ends_on} min={item.starts_on} onChange={(e) => update(item.id, { ends_on: e.target.value })} /></label>
            </div>
            <div className="planningtimes">
              <label>Von Uhr<input type="time" value={item.starts_time || ""} onChange={(e) => update(item.id, { starts_time: e.target.value })} /></label>
              <label>Bis Uhr<input type="time" value={item.ends_time || ""} onChange={(e) => update(item.id, { ends_time: e.target.value })} /></label>
              <small>Leer = jeweilige Tagesgrenze</small>
            </div>
            <div className="planningitemactions">
              {item.starts_on !== item.ends_on && <button className="secondary" onClick={() => beginSplit(item)}>Aufteilen</button>}
              <button className="danger secondary" onClick={() => onChange(items.filter((entry) => entry.id !== item.id))}>Entfernen</button>
            </div>
            <label className="planningnotes">Informationen / Notizen (optional)<textarea rows={2} value={item.note || ""} onChange={(e) => update(item.id, { note: e.target.value })} /></label>
            {splitId === item.id && (
              <div className="spliteditor">
                <div><strong>Exakte Übergabe festlegen</strong><small>Der erste Teil endet und der zweite beginnt zum selben Zeitpunkt.</small></div>
                <label>Übergabe am<input type="date" value={splitStart} min={item.starts_on} max={item.ends_on} onChange={(e) => setSplitStart(e.target.value)} /></label>
                <label>Uhrzeit<input type="time" value={splitTime} onChange={(e) => setSplitTime(e.target.value)} required /></label>
                <label>Zweiter Teil bei<select value={splitPersonId} onChange={(e) => setSplitPersonId(e.target.value)}><option value="">Noch offen</option>{people.map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label>
                <div className="splitactions"><button onClick={() => applySplit(item)}>Aufteilung übernehmen</button><button className="secondary" onClick={() => setSplitId(null)}>Abbrechen</button></div>
              </div>
            )}
          </article>
        ))}
        {items.length > 0 && (
          <div className="planningfooter">
            <div className="plansubmitfields">
              <label>Titel<input value={planTitle} onChange={(e) => setPlanTitle(e.target.value)} /></label>
              <label>Bestätigung durch<select value={recipientId} onChange={(e) => setRecipientId(e.target.value)}><option value="">Bitte auswählen</option>{people.filter((person) => person.id !== getSessionUser()?.id).map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label>
            </div>
            <div className="plansubmitactions">
              {getSessionUser()?.role === "ADMIN" && <button disabled={submitting} onClick={() => submitPlanning("direct")}>{submitting ? "Wird übernommen …" : "Direkt übernehmen"}</button>}
              <button className={getSessionUser()?.role === "ADMIN" ? "secondary" : ""} disabled={submitting} onClick={() => submitPlanning("proposal")}>{submitting ? "Wird gesendet …" : "Als Gruppenanfrage senden"}</button>
            </div>
          </div>
        )}
        {success && <p className="success">{success}</p>}
      </section>
    </>
  );
}

function GlobalSearch({
  onSelect,
}: {
  onSelect: (result: SearchResult) => void;
}) {
  const [query, setQuery] = useState(""),
    [results, setResults] = useState<SearchResult[]>([]),
    [busy, setBusy] = useState(false),
    [focused, setFocused] = useState(false),
    [dataRevision, setDataRevision] = useState(0);
  useEffect(() => {
    const refresh = () => {
      setResults([]);
      setDataRevision((value) => value + 1);
    };
    window.addEventListener("familienplan:data-changed", refresh);
    return () => window.removeEventListener("familienplan:data-changed", refresh);
  }, []);
  useEffect(() => {
    const value = query.trim();
    if (value.length < 2) {
      setResults([]);
      setBusy(false);
      return;
    }
    let active = true;
    setBusy(true);
    const timer = window.setTimeout(() => {
      api<SearchResult[]>(`/search?q=${encodeURIComponent(value)}`, {
        background: true,
        cache: "no-store",
      })
        .then((items) => active && setResults(items))
        .catch(() => active && setResults([]))
        .finally(() => active && setBusy(false));
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, dataRevision]);
  const showResults = focused && query.trim().length >= 2;
  return (
    <div className="globalsearch">
      <Search aria-hidden="true" />
      <input
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setFocused(true);
        }}
        onFocus={() => setFocused(true)}
        onClick={() => setFocused(true)}
        onBlur={() => window.setTimeout(() => setFocused(false), 160)}
        placeholder="Kinder, Personen, Termine und Betreuung suchen …"
        aria-label="FamilienPlan durchsuchen"
      />
      {query && (
        <button
          aria-label="Suche leeren"
          onClick={() => {
            setQuery("");
            setResults([]);
          }}
        >
          ×
        </button>
      )}
      {showResults && (
        <section className="searchresults">
          {busy ? (
            <p>Suche läuft …</p>
          ) : results.length ? (
            results.map((result) => (
              <button
                key={`${result.kind}-${result.id}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onSelect(result);
                  setFocused(false);
                }}
              >
                <span className={`searchkind ${result.kind}`}>
                  {result.kind === "event"
                    ? "Termin"
                    : result.kind === "stay"
                      ? "Betreuung"
                      : result.kind === "child"
                        ? "Kind"
                        : result.kind === "birthday"
                          ? "Geburtstag"
                          : "Person"}
                </span>
                <span>
                  <strong>{result.title}</strong>
                  <small>
                    {result.starts_at
                      ? `${new Date(result.starts_at).toLocaleString("de-DE")} · `
                      : ""}
                    {result.subtitle}
                  </small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))
          ) : (
            <p>Keine Treffer gefunden.</p>
          )}
        </section>
      )}
    </div>
  );
}

function App() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/service-worker.js").catch(() => {});
  }, []);
  useEffect(() => {
    const observed = new Map<Element, ResizeObserver>();
    const positionButtons = () => {
      document.querySelectorAll<HTMLElement>(".modal .panel > .close").forEach((button) => {
        const panel = button.parentElement;
        if (!panel) return;
        const rect = panel.getBoundingClientRect();
        button.style.setProperty("--modal-close-top", `${Math.max(8, rect.top - 18)}px`);
        button.style.setProperty("--modal-close-left", `${Math.min(window.innerWidth - 52, rect.right - 22)}px`);
        if (!observed.has(panel)) {
          const resizeObserver = new ResizeObserver(positionButtons);
          resizeObserver.observe(panel);
          observed.set(panel, resizeObserver);
        }
      });
    };
    const mutationObserver = new MutationObserver(positionButtons);
    mutationObserver.observe(document.body, { childList:true, subtree:true });
    window.addEventListener("resize", positionButtons);
    positionButtons();
    return () => {
      mutationObserver.disconnect();
      observed.forEach((observer) => observer.disconnect());
      window.removeEventListener("resize", positionButtons);
    };
  }, []);
  const [loading, setLoading] = useState(true),
    [setup, setSetup] = useState(false),
    [user, setUser] = useState<User | null>(null),
    [impersonating, setImpersonating] = useState(false),
    [screen, setScreen] = useState<Screen>(() => {
      const params = new URLSearchParams(location.search);
      if (params.has("request") || params.has("focus_date")) return "calendar";
      const stored = localStorage.getItem("familienplan.lastScreen");
      return stored && stored in labels ? (stored as Screen) : "home";
    }),
    [children, setChildren] = useState<Child[]>([]),
    [people, setPeople] = useState<User[]>([]),
    [sectionAccess, setSectionAccess] = useState<SectionAccess>({ birthdays: [], waste_collection: [] }),
    [notifications, setNotifications] = useState<AppNotification[]>([]),
    [notificationsOpen, setNotificationsOpen] = useState(false),
    [mobileMenuOpen, setMobileMenuOpen] = useState(false),
    [meta, setMeta] = useState<ApplicationMeta | null>(null),
    [updateStarting, setUpdateStarting] = useState(false),
    [updateDialog, setUpdateDialog] = useState<"confirm" | "progress" | "timeout" | "error" | null>(null),
    [updateError, setUpdateError] = useState(""),
    [updateElapsedSeconds, setUpdateElapsedSeconds] = useState(0),
    [showChangelog, setShowChangelog] = useState(false),
    [markingNotificationsRead, setMarkingNotificationsRead] = useState(false),
    [calendarTarget, setCalendarTarget] = useState<CalendarTarget | null>(() => calendarTargetFromLocation()),
    [dashboardCalendarView, setDashboardCalendarView] = useState<{ target: CalendarTarget; key: number } | null>(null),
    [holidayDraft, setHolidayDraft] =
      useState<HolidayPlanningDraft | null>(null),
    [planningItems, setPlanningItems] = useState<PlanningItem[]>(() => {
      try {
        return JSON.parse(localStorage.getItem("familienplan.planningDraft") || "[]");
      } catch {
        return [];
      }
    });
  useEffect(() => {
    const closeTopModal = () => {
      const popovers = Array.from(document.querySelectorAll<HTMLElement>(".audience-popover"));
      const popoverClose = popovers.at(-1)?.querySelector<HTMLButtonElement>("header button");
      if (popoverClose) {
        popoverClose.click();
        return;
      }
      const modals = Array.from(document.querySelectorAll<HTMLElement>(".modal"))
        .map((modal, order) => ({ modal, order, layer: Number.parseInt(getComputedStyle(modal).zIndex, 10) || 0 }))
        .sort((left, right) => left.layer - right.layer || left.order - right.order);
      modals.at(-1)?.modal.querySelector<HTMLButtonElement>(".panel > .close")?.click();
    };
    let pressedBackdrop: HTMLElement | null = null;
    const pointerDown = (event: PointerEvent) => {
      const target = event.target;
      pressedBackdrop = target instanceof HTMLElement && target.classList.contains("modal") ? target : null;
    };
    const pointerUp = (event: PointerEvent) => {
      const target = event.target;
      if (pressedBackdrop && target === pressedBackdrop) closeTopModal();
      pressedBackdrop = null;
    };
    const pointerCancel = () => { pressedBackdrop = null; };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") closeTopModal(); };
    document.addEventListener("pointerdown", pointerDown);
    document.addEventListener("pointerup", pointerUp);
    document.addEventListener("pointercancel", pointerCancel);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", pointerDown);
      document.removeEventListener("pointerup", pointerUp);
      document.removeEventListener("pointercancel", pointerCancel);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const loadChildren = () =>
      api<Child[]>("/children")
        .then(setChildren)
        .catch(() => {}),
    loadPeople = () =>
      api<User[]>("/people")
        .then(setPeople)
        .catch(() => {}),
    loadNotifications = () =>
      api<AppNotification[]>("/notifications", { background: true })
        .then((items) =>
          setNotifications((current) =>
            JSON.stringify(current) === JSON.stringify(items)
              ? current
              : items,
          ),
        )
        .catch(() => {});
  useEffect(() => {
    Promise.all([
      api<{ setup_required: boolean }>("/setup/status"),
      api<{ user: User; csrf_token: string; impersonating?: boolean }>("/auth/me", { headers:{ "X-App-Open":"1" } }).catch(() => null),
    ])
      .then(([s, m]) => {
        setSetup(s.setup_required);
        if (m) {
          setUser(m.user);
          setCsrf(m.csrf_token);
          setImpersonating(Boolean(m.impersonating));
        }
      })
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    let wasHidden = document.visibilityState === "hidden";
    const recordResume = () => {
      if (document.visibilityState === "hidden") { wasHidden = true; return; }
      if (!wasHidden) return;
      wasHidden = false;
      api<{ user: User; csrf_token: string; impersonating?: boolean }>("/auth/me", { background:true, headers:{ "X-App-Open":"1" } })
        .then((session) => { setUser(session.user); setCsrf(session.csrf_token); setImpersonating(Boolean(session.impersonating)); })
        .catch(() => null);
    };
    document.addEventListener("visibilitychange", recordResume);
    return () => document.removeEventListener("visibilitychange", recordResume);
  }, []);
  useEffect(() => {
    if (user) {
      loadChildren();
      loadPeople();
      loadNotifications();
      api<ApplicationMeta>("/meta").then(setMeta).catch(() => null);
      api<SectionAccess>("/settings/sections").then(setSectionAccess).catch(() => {});
      api<{ primary_color: string; holiday_color: string; birthday_color: string; school_color: string }>("/settings/theme")
        .then((t) => {
          document.documentElement.style.setProperty(
            "--green",
            t.primary_color,
          );
        })
        .catch(() => {});
      api<CalendarColorPreferences>("/settings/calendar-colors")
        .then((colors) => {
          document.documentElement.style.setProperty("--holiday", colors.holiday_color);
          document.documentElement.style.setProperty("--birthday", colors.birthday_color);
          document.documentElement.style.setProperty("--school", colors.school_color);
          document.documentElement.style.setProperty("--waste", colors.waste_color);
        })
        .catch(() => {});
    }
  }, [user]);
  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(loadNotifications, 15000);
    return () => window.clearInterval(timer);
  }, [user]);
  useEffect(() => {
    if (!user) return;
    const refresh = () => {
      loadChildren(); loadPeople(); loadNotifications();
      api<SectionAccess>("/settings/sections", { background: true }).then(setSectionAccess).catch(() => {});
    };
    window.addEventListener("familienplan:data-changed", refresh);
    return () => window.removeEventListener("familienplan:data-changed", refresh);
  }, [user?.id]);
  useEffect(() => {
    localStorage.setItem("familienplan.lastScreen", screen);
  }, [screen]);
  useEffect(() => {
    localStorage.setItem("familienplan.planningDraft", JSON.stringify(planningItems));
  }, [planningItems]);
  async function installUpdate() {
    if (!meta?.update_available || updateStarting) return;
    setUpdateDialog("progress");
    setUpdateElapsedSeconds(0);
    setUpdateStarting(true);
    try {
      await api("/system/update", { method: "POST" });
      const elapsedTimer = window.setInterval(() => setUpdateElapsedSeconds((current) => current + 1), 1000);
      const previousVersion = meta.version;
      const deadline = Date.now() + 15 * 60_000;
      const poll = window.setInterval(async () => {
        if (Date.now() > deadline) {
          window.clearInterval(poll);
          window.clearInterval(elapsedTimer);
          setUpdateStarting(false);
          setUpdateDialog("timeout");
          return;
        }
        try {
          const current = await api<ApplicationMeta>("/meta", { background: true });
          if (current.version !== previousVersion) {
            window.clearInterval(poll);
            window.clearInterval(elapsedTimer);
            location.reload();
          }
        } catch {
          // Während des Dienstneustarts ist die Anwendung kurz nicht erreichbar.
        }
      }, 4000);
    } catch (error) {
      setUpdateStarting(false);
      setUpdateError((error as Error).message);
      setUpdateDialog("error");
    }
  }
  useEffect(() => {
    if (!user || user.role === "ADMIN") return;
    if (screen === "people" || screen === "children" || screen === "calendarTypes" || (screen === "birthdays" && !sectionAccess.birthdays.includes(user.id)) || (screen === "waste" && !sectionAccess.waste_collection.includes(user.id))) setScreen("home");
  }, [user, screen, sectionAccess]);
  if (loading) return <div className="splash">FamilienPlan</div>;
  if (setup && !user)
    return (
      <Setup
        done={(u) => {
          setUser(u);
          setSetup(false);
        }}
      />
    );
  if (!user) return <Login done={setUser} />;
  async function logout() {
    if ("serviceWorker" in navigator) {
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await api(`/push/subscriptions?endpoint=${encodeURIComponent(subscription.endpoint)}`, { method:"DELETE" });
          await subscription.unsubscribe();
        }
      } catch {
        // Die Abmeldung darf nicht an einer bereits ungültigen Push-Registrierung scheitern.
      }
    }
    await api("/auth/logout", { method: "POST" });
    setUser(null);
  }
  async function openNotifications() {
    await loadNotifications();
    setNotificationsOpen((value) => !value);
  }
  async function markAllNotificationsRead() {
    setMarkingNotificationsRead(true);
    try {
      await api("/notifications/read-all", { method: "POST" });
      await loadNotifications();
    } finally {
      setMarkingNotificationsRead(false);
    }
  }
  function openCalendar(target?: CalendarTarget) {
    setCalendarTarget(target || null);
    setScreen("calendar");
  }
  function openSearchResult(result: SearchResult) {
    if ((result.kind === "event" || result.kind === "stay") && result.starts_at) {
      openCalendar({
        kind: result.kind,
        id: result.id,
        startsAt: result.starts_at,
      });
      return;
    }
    if (result.kind === "birthday" && result.starts_at) {
      openCalendar({ kind: "birthday", id: result.id, startsAt: result.starts_at });
      return;
    }
    setScreen(result.kind === "person" ? "people" : "children");
  }
  const nav = ([
    ["home", Home],
    ["calendar", CalendarDays],
    ["children", Users],
    ["people", UserPlus],
    ["birthdays", Cake],
    ["waste", Trash2],
    ["calendarTypes", Tags],
    ["holidays", Palmtree],
    ["planning", ClipboardList],
    ["settings", Palette],
  ] as const).filter(([id]) => {
    if (id === "people" || id === "children") return user.role === "ADMIN";
    if (id === "calendarTypes") return user.role === "ADMIN";
    if (id === "birthdays") return user.role === "ADMIN" || sectionAccess.birthdays.includes(user.id);
    if (id === "waste") return user.role === "ADMIN" || sectionAccess.waste_collection.includes(user.id);
    return true;
  });
  let content: React.ReactNode = (
    <Dashboard
      children={children}
      people={people}
      openCalendar={openCalendar}
      openCalendarItem={(target) => setDashboardCalendarView({ target, key: Date.now() })}
    />
  );
  if (screen === "calendar")
    content = (
      <CalendarScreen
        children={children}
        people={people}
        holidayDraft={holidayDraft}
        holidayDraftConsumed={() => setHolidayDraft(null)}
        target={calendarTarget}
      />
    );
  else if (screen === "children")
    content = (
      <Children items={children} reload={loadChildren} people={people} />
    );
  else if (screen === "people" && user.role === "ADMIN")
    content = <PeopleScreen people={people} reload={loadPeople} />;
  else if (screen === "birthdays") content = <BirthdaysScreen />;
  else if (screen === "waste") content = <WasteCollectionScreen people={people} children={children} user={user} />;
  else if (screen === "calendarTypes" && user.role === "ADMIN") content = <><header className="pagehead"><div><span className="eyebrow">Administration</span><h1>Terminarten</h1><p>Standardtypen freigeben und eigene Kalendereintragstypen verwalten.</p></div></header><CalendarEventTypeSettings people={people}/></>;
  else if (screen === "holidays")
    content = (
      <HolidaysScreen
        children={children}
        planningItems={planningItems}
        onPlan={(draft) => {
          setPlanningItems((current) => [
            ...current,
            {
              ...draft,
              id: clientId(),
              responsible_user_id: null,
            },
          ]);
        }}
      />
    );
  else if (screen === "planning")
    content = (
      <PlanningScreen
        items={planningItems}
        children={children}
        people={people}
        onChange={setPlanningItems}
      />
    );
  else if (screen === "settings")
    content = <SettingsScreen user={user} people={people} onUserChange={setUser} sectionAccess={sectionAccess} onSectionAccessChange={setSectionAccess} updateMeta={meta} onCheckForUpdates={async () => { const current = await api<ApplicationMeta>("/meta?refresh=true"); setMeta(current); return current; }} />;
  const unreadDecisions = notifications.filter(
    (item) =>
      !item.read_at &&
      ["STAY_APPROVED", "STAY_REJECTED", "STAY_COUNTER"].includes(item.kind),
  );
  return (
    <div className="shell">
      {impersonating && (
        <div className="impersonation-banner">
          <span>Ansicht als <strong>{user.display_name}</strong></span>
          <button onClick={async () => {
            const original = await api<{ user: User; csrf_token: string }>("/auth/impersonation/stop", { method: "POST" });
            setUser(original.user);
            setCsrf(original.csrf_token);
            setImpersonating(false);
            location.reload();
          }}>Zurück zum Admin</button>
        </div>
      )}
      <aside className="sidebar">
        <div className="brand">
          <div className="mark">FP</div>
          <div className="brand-copy">
            <b>FamilienPlan</b>
            <button type="button" className="brand-version" onClick={() => setShowChangelog(true)} disabled={!meta} title={meta?.update_check_error || "Änderungsprotokoll anzeigen"}>
              Version {meta?.version || "…"}
            </button>
            {meta?.update_available && user.role === "ADMIN" && !impersonating && (
              <button className="brand-update" type="button" onClick={() => setUpdateDialog("confirm")} disabled={updateStarting}>
                {updateStarting ? "Update wird installiert …" : `Update ${meta.latest_version} installieren`}
              </button>
            )}
          </div>
        </div>
        <nav>
          {nav.map(([id, Icon]) => (
            <button
              className={screen === id ? "active" : ""}
              onClick={() => {
                setCalendarTarget(null);
                setScreen(id);
              }}
              key={id}
            >
              <Icon />
              {labels[id]}
            </button>
          ))}
        </nav>
        <div className="profile">
          <div className="avatar">{user.display_name[0]}</div>
          <div>
            <b>{user.display_name}</b>
            <small>
              {user.role === "ADMIN" ? "Administrator" : "Mitglied"}
            </small>
          </div>
          <button onClick={logout} title="Abmelden">
            <LogOut />
          </button>
        </div>
      </aside>
      {updateDialog && (
        <div className="modal update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-dialog-title">
          <section className="panel">
            <button type="button" className="close" onClick={() => setUpdateDialog(null)} aria-label="Schließen">×</button>
            <h2 id="update-dialog-title">
              {updateDialog === "confirm" ? "Update installieren" : updateDialog === "progress" ? "Update wird installiert" : "Update nicht abgeschlossen"}
            </h2>
            {updateDialog === "confirm" ? (
              <p>FamilienPlan {meta?.latest_version} jetzt installieren? Vorher wird automatisch ein Backup erstellt.</p>
            ) : updateDialog === "progress" ? (
              <><p>Backup, Aktualisierung und Neustart laufen. Das kann bei langsamen Paketservern mehrere Minuten dauern. Diese Seite lädt anschließend automatisch neu.</p><div className="update-countdown"><strong>{Math.floor(updateElapsedSeconds / 60)}:{String(updateElapsedSeconds % 60).padStart(2, "0")}</strong><span>Update läuft</span></div></>
            ) : updateDialog === "timeout" ? (
              <p>Das Update dauert länger als erwartet. Prüfe auf dem Server den Status mit <code>systemctl status familienplan-update.service</code>.</p>
            ) : (
              <p className="error">{updateError || "Das Update konnte nicht gestartet werden."}</p>
            )}
            <div className="dialog-actions">
              {updateDialog === "confirm" ? (
                <>
                  <button type="button" className="secondary" onClick={() => setUpdateDialog(null)}>Abbrechen</button>
                  <button type="button" onClick={installUpdate}>Update installieren</button>
                </>
              ) : updateDialog !== "progress" ? (
                <button type="button" onClick={() => setUpdateDialog(null)}>Schließen</button>
              ) : null}
            </div>
          </section>
        </div>
      )}
      {showChangelog && meta && <ChangelogModal meta={meta} onClose={() => setShowChangelog(false)} />}
      <button
        className="notification-toggle"
        onClick={openNotifications}
        aria-label="Benachrichtigungen"
      >
        <Bell />
        {notifications.some((item) => !item.read_at) && <i />}
      </button>
      {notificationsOpen && (
        <section className="notification-panel">
          <header>
            <h2>Benachrichtigungen</h2>
            <div>
              {notifications.some((item) => !item.read_at) && (
                <button
                  className="readall"
                  disabled={markingNotificationsRead}
                  onClick={markAllNotificationsRead}
                >
                  {markingNotificationsRead
                    ? "Wird markiert …"
                    : "Alle als gelesen"}
                </button>
              )}
              <button
                className="notification-close"
                onClick={() => setNotificationsOpen(false)}
                aria-label="Benachrichtigungen schließen"
              >
                ×
              </button>
            </div>
          </header>
          {notifications.length ? (
            notifications.map((item) => (
              <article className={item.read_at ? "" : "unread"} key={item.id}>
                <strong>{item.title}</strong>
                <p>{item.body}</p>
                <small>
                  {new Date(item.created_at).toLocaleString("de-DE")}
                </small>
                {item.action_url && (
                  <button
                    onClick={async () => {
                      if (!item.read_at) await api(`/notifications/${item.id}/read`, { method: "POST" });
                      location.href = item.action_url!;
                    }}
                  >
                    Ansehen
                  </button>
                )}
                {!item.read_at && (
                  <button
                    onClick={async () => {
                      await api(`/notifications/${item.id}/read`, {
                        method: "POST",
                      });
                      loadNotifications();
                    }}
                  >
                    Als gelesen markieren
                  </button>
                )}
              </article>
            ))
          ) : (
            <p>Keine Benachrichtigungen vorhanden.</p>
          )}
        </section>
      )}
      <header className="mobiletop">
        <div className="mark">FP</div>
        <b>FamilienPlan</b>
        <button onClick={openNotifications} aria-label="Benachrichtigungen">
          <Bell />
        </button>
        <button className="mobile-logout" onClick={logout} aria-label="Abmelden" title="Abmelden">
          <LogOut /><span>Abmelden</span>
        </button>
      </header>
      <main className="content">
        <header className="globalheader">
          <GlobalSearch onSelect={openSearchResult} />
        </header>
        {unreadDecisions.length > 0 && (
          <section className="decision-notifications">
            <h2>Neue Rückmeldungen</h2>
            {unreadDecisions.map((item) => (
              <article key={item.id}>
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.body}</p>
                </div>
                <button
                  onClick={async () => {
                    await api(`/notifications/${item.id}/read`, {
                      method: "POST",
                    });
                    loadNotifications();
                  }}
                >
                  Gelesen
                </button>
              </article>
            ))}
          </section>
        )}
        {content}
      </main>
      {dashboardCalendarView && (
        <div className="dashboard-calendar-dialog-host">
          <CalendarScreen
            key={dashboardCalendarView.key}
            children={children}
            people={people}
            target={dashboardCalendarView.target}
            targetMode="dialog"
            onTargetViewClose={() => setDashboardCalendarView(null)}
          />
        </div>
      )}
      <nav className="bottom">
        {nav.filter(([id]) => id === "home" || id === "calendar").map(([id, Icon]) => (
          <button
            className={screen === id ? "active" : ""}
            onClick={() => {
              setCalendarTarget(null);
              setScreen(id);
            }}
            key={id}
          >
            <Icon />
            <small>{labels[id]}</small>
          </button>
        ))}
        <button className={!['home', 'calendar'].includes(screen) ? "active" : ""} onClick={() => setMobileMenuOpen(true)}><Menu /><small>Menü</small></button>
      </nav>
      {mobileMenuOpen && <div className="mobile-menu" role="dialog" aria-modal="true" aria-label="Navigation"><button className="mobile-menu-backdrop" onClick={() => setMobileMenuOpen(false)} aria-label="Menü schließen"/><section><header><div><strong>Menü</strong><small>Bereich auswählen</small></div><button onClick={() => setMobileMenuOpen(false)} aria-label="Menü schließen">×</button></header><nav>{nav.map(([id, Icon]) => <button className={screen === id ? "active" : ""} key={id} onClick={() => { setCalendarTarget(null); setScreen(id); setMobileMenuOpen(false); }}><Icon/><span>{labels[id]}</span></button>)}</nav></section></div>}
    </div>
  );
}
function InviteAccept() {
  const token = location.pathname.split("/invite/")[1] || "",
    [done, setDone] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    try {
      await api("/invitations/accept", {
        method: "POST",
        body: JSON.stringify({ ...d, token }),
      });
      setDone(true);
      history.replaceState({}, "", "/");
    } catch (x) {
      setError((x as Error).message);
    }
  }
  if (done)
    return (
      <main className="auth">
        <section className="panel">
          <h2>Einladung angenommen</h2>
          <p>Du kannst FamilienPlan jetzt verwenden.</p>
          <button onClick={() => location.reload()}>Weiter</button>
        </section>
      </main>
    );
  return (
    <main className="auth">
      <section className="auth-copy">
        <span className="eyebrow">FamilienPlan</span>
        <h1>
          Willkommen
          <br />
          in der Familie.
        </h1>
      </section>
      <form className="panel" onSubmit={submit}>
        <h2>Einladung annehmen</h2>
        {error && <p className="error">{error}</p>}
        <Field label="E-Mail-Adresse" name="email" type="email" />
        <Field label="Benutzername" name="username" />
        <Field label="Anzeigename" name="display_name" />
        <div className="grid2">
          <Field label="Vorname" name="first_name" required={false} />
          <Field label="Nachname" name="last_name" required={false} />
        </div>
        <PasswordFields />
        <button>Einladung annehmen</button>
      </form>
    </main>
  );
}

function SectionAccessSettings({ people, value, onChange }: { people: User[]; value: SectionAccess; onChange: (value: SectionAccess) => void }) {
  const [draft, setDraft] = useState<SectionAccess>(value), [open, setOpen] = useState<keyof SectionAccess | null>(null), [message, setMessage] = useState(""), [error, setError] = useState("");
  useEffect(() => setDraft(value), [value.birthdays.join(","), value.waste_collection.join(",")]);
  const sectionLabels: Record<keyof SectionAccess, string> = { birthdays: "Geburtstage", waste_collection: "Abfallkalender" };
  async function save() {
    try { const saved = await api<SectionAccess>("/settings/sections", { method: "PUT", body: JSON.stringify(draft) }); onChange(saved); setMessage("Rubrikenfreigaben gespeichert."); setError(""); }
    catch (x) { setError((x as Error).message); }
  }
  return <section id="settings-access" className="themebox section-access-settings settings-card"><h2>Rubriken freigeben</h2><p className="muted">Administratoren sehen alle Rubriken. Hier wählst du weitere Personen aus.</p>{error && <p className="error">{error}</p>}{message && <p className="success">{message}</p>}
    {(Object.keys(sectionLabels) as Array<keyof SectionAccess>).map((section) => <div className="integration-row" key={section}><span><strong>{sectionLabels[section]}</strong><small>{draft[section].length ? `${draft[section].length} Person(en) freigegeben` : "Nur Administratoren"}</small></span><button type="button" className="secondary" onClick={() => setOpen(section)}>Personen auswählen</button></div>)}
    <button onClick={save}>Freigaben speichern</button>
    {open && <div className="modal"><section className="panel"><button type="button" className="close" onClick={() => setOpen(null)}>×</button><h2>{sectionLabels[open]} freigeben</h2><div className="audience-list">{people.filter((person) => person.role !== "ADMIN").map((person) => <label key={person.id} className="audience-person-tag" style={{"--person-color":person.color} as React.CSSProperties}><input type="checkbox" checked={draft[open].includes(person.id)} onChange={(event) => setDraft((current) => ({ ...current, [open]: event.target.checked ? [...current[open], person.id] : current[open].filter((id) => id !== person.id) }))}/><span><i>{person.display_name.slice(0,1).toUpperCase()}</i>{person.display_name}</span></label>)}</div><div className="modalactions"><button type="button" className="audience-done" onClick={() => setOpen(null)}>Fertig</button><button type="button" className="secondary" onClick={() => setOpen(null)}>Abbrechen</button></div></section></div>}
  </section>;
}

function CalendarEventTypeSettings({ people }: { people: User[] }) {
  const [settings, setSettings] = useState<CalendarTypeSettings | null>(null), [error, setError] = useState(""), [message, setMessage] = useState("");
  useEffect(() => { api<CalendarTypeSettings>("/settings/calendar-event-types").then(setSettings).catch((x) => setError((x as Error).message)); }, []);
  if (!settings) return <section className="themebox settings-card"><h2>Terminarten</h2><p>{error || "Terminarten werden geladen …"}</p></section>;
  const selectablePeople = people.filter((person) => person.role !== "ADMIN");
  const changeCustom = (id: string, change: Partial<CustomCalendarType>) => setSettings((current) => current && ({...current, custom_types:current.custom_types.map((type) => type.id === id ? {...type, ...change} : type)}));
  async function save() {
    setError(""); setMessage("");
    try {
      await api<CalendarTypeSettings>("/settings/calendar-event-types", {method:"PUT", body:JSON.stringify(settings)});
      const persisted = await api<CalendarTypeSettings>("/settings/calendar-event-types", {cache:"no-store"});
      const available = await api<CustomCalendarType[]>("/calendar-event-types", {cache:"no-store"});
      const missing = persisted.custom_types.filter((type) => !available.some((entry) => entry.id === type.id));
      if (missing.length) throw new Error(`Die Terminart „${missing[0].name}“ wurde gespeichert, ist aber im Kalender noch nicht verfügbar.`);
      setSettings(persisted);
      setMessage(persisted.custom_types.length ? `Terminarten gespeichert. ${persisted.custom_types.map((type) => `„${type.name}“`).join(", ")} können im Kalender im Feld „Terminart“ ausgewählt werden.` : "Terminarten und Freigaben gespeichert.");
      window.dispatchEvent(new Event("familienplan:data-changed"));
    }
    catch (x) { setError((x as Error).message); }
  }
  return <section className="themebox settings-card settings-wide"><h2>Terminarten</h2><p className="muted">Nur Administratoren verwalten diese Rubrik. Sichtbarkeit, Bearbeitung und Löschen bleiben getrennte Rechte; Administratoren behalten immer Zugriff.</p>{error && <p className="error">{error}</p>}{message && <p className="success">{message}</p>}
    <h3>Standard-Terminarten</h3><div className="grid2">{Object.keys(settings.standard_type_user_ids).sort((a,b)=>(eventTypeLabels[a as EventType] || a).localeCompare(eventTypeLabels[b as EventType] || b,"de")).map((type) => <MultiSelectPicker key={type} title={eventTypeLabels[type as EventType] || type} items={selectablePeople.map((person)=>({id:person.id,label:person.display_name,color:person.color}))} values={settings.standard_type_user_ids[type] || []} onChange={(values)=>setSettings({...settings,standard_type_user_ids:{...settings.standard_type_user_ids,[type]:values.map(Number)}})} hint="Administratoren haben immer Zugriff."/>)}</div>
    <h3>Eigene Terminarten</h3>{settings.custom_types.map((type) => <article className="themebox" key={type.id}><div className="grid2"><label>Name<input value={type.name} onChange={(event) => changeCustom(type.id,{name:event.target.value})}/></label><label>Farbe<input type="color" value={type.color} onChange={(event) => changeCustom(type.id,{color:event.target.value})}/></label></div><div className="grid2"><MultiSelectPicker title="Sichtbar für" items={selectablePeople.map((person)=>({id:person.id,label:person.display_name,color:person.color}))} values={type.visible_to_user_ids} onChange={(values)=>changeCustom(type.id,{visible_to_user_ids:values.map(Number)})} hint="Administratoren sehen diese Terminart immer."/><MultiSelectPicker title="Anlegen und bearbeiten" items={selectablePeople.map((person)=>({id:person.id,label:person.display_name,color:person.color}))} values={type.editable_by_user_ids} onChange={(values)=>changeCustom(type.id,{editable_by_user_ids:values.map(Number)})} hint="Bearbeitungsrechte schließen die Sichtbarkeit ein."/></div><button type="button" className="danger secondary" onClick={() => setSettings({...settings,custom_types:settings.custom_types.filter((item)=>item.id!==type.id)})}>Terminart entfernen</button></article>)}
    <div className="modalactions"><button type="button" className="secondary" onClick={() => setSettings({...settings,custom_types:[...settings.custom_types,{id:crypto.randomUUID(),name:"Neue Terminart",color:"#8B6CC1",visible_to_user_ids:[],editable_by_user_ids:[]} ]})}><Plus size={18}/> Terminart hinzufügen</button><button type="button" onClick={save}>Terminarten speichern</button></div>
  </section>;
}

function CalendarSourceOverview() {
  const [sources, setSources] = useState<CalendarSourceStatus[]>([]), [error, setError] = useState(""), [message, setMessage] = useState(""), [syncing, setSyncing] = useState<number | null>(null);
  const load = () => api<CalendarSourceStatus[]>("/calendar-sources/status").then(setSources).catch((x) => setError((x as Error).message));
  useEffect(() => { void load(); }, []);
  async function sync(source: CalendarSourceStatus) {
    setSyncing(source.id); setError(""); setMessage("");
    try {
      const result = await api<{ message?: string; imported?: number }>(`/calendar-sources/${source.id}/sync`, { method: "POST" });
      setMessage(result.message || `${source.name} wurde synchronisiert.`);
      await load();
    } catch (x) { setError((x as Error).message); }
    finally { setSyncing(null); }
  }
  return <section id="settings-sources" className="sync-overview settings-card settings-wide"><h2>Externe Kalender</h2><p className="muted">Synchronisationsstatus aller angebundenen Kalenderquellen.</p>{error && <p className="error">{error}</p>}{message && <p className="success">{message}</p>}{!error && !sources.length && <p className="hint">Noch keine externe Kalenderquelle eingerichtet.</p>}{sources.map((source) => <article key={source.id}><div><strong>{source.name}</strong><small>{source.kind === "WASTE" ? "Abfallkalender" : source.kind === "SCHOOL" ? "Schulkalender" : source.kind}</small></div><div className="sync-source-actions"><span>{source.last_sync_at ? `Zuletzt: ${new Date(source.last_sync_at).toLocaleString("de-DE")}` : "Noch nicht synchronisiert"}</span>{source.last_error && <small className="error">{source.last_error}</small>}<button type="button" onClick={() => sync(source)} disabled={syncing !== null}>{syncing === source.id ? "Synchronisiere …" : "Jetzt synchronisieren"}</button></div></article>)}</section>;
}

type AuditEntry = { id:number; user_id:number|null; user_name:string; action:string; target_type:string|null; target_id:string|null; details:Record<string,unknown>; ip_address:string|null; created_at:string };
const auditActionLabels: Record<string,string> = {
  PASSWORD_CHANGED:"hat das eigene Passwort geändert",
  PASSWORD_RESET_REQUESTED:"hat einen Passwort-Reset angefordert",
  PASSWORD_RESET_COMPLETED:"hat das Passwort über einen Reset-Link geändert",
  LOGIN:"hat sich angemeldet", LOGOUT:"hat sich abgemeldet", LOGIN_FAILED:"Anmeldung fehlgeschlagen", APP_OPENED:"hat FamilienPlan geöffnet",
  INITIAL_ADMIN_CREATED:"hat FamilienPlan eingerichtet", PERSON_ACCESS_CHANGED:"hat die Rechte einer Person geändert", PERSON_DELETED:"hat eine Person gelöscht",
  INVITATION_CREATED:"hat eine Einladung erstellt", INVITATION_RENEWED:"hat einen Einladungslink erneuert", INVITATION_SENT:"hat eine Einladung versendet", INVITATION_ACCEPTED:"hat eine Einladung angenommen", CALENDAR_LINKS_SENT:"hat Kalenderlinks versendet",
  CHILD_CREATED:"hat ein Kind angelegt", CHILD_CHANGED:"hat ein Kind geändert", CHILD_PERMISSION_CHANGED:"hat Kinderrechte geändert",
  STAY_CREATED:"hat eine Betreuungszeit angelegt", STAY_CHANGED:"hat eine Betreuungszeit geändert", STAY_DELETED:"hat eine Betreuungszeit gelöscht", STAY_SERIES_CREATED:"hat eine Betreuungsserie angelegt", STAY_SERIES_CHANGED:"hat eine Betreuungsserie geändert",
  STAY_SERIES_EXTENDED:"hat eine Betreuungsserie verlängert", NEW_STAY_PROPOSED:"hat eine neue Betreuungszeit vorgeschlagen", STAY_CHANGE_PROPOSED:"hat eine Betreuungsänderung vorgeschlagen", STAY_DELETE_PROPOSED:"hat das Löschen einer Betreuungszeit vorgeschlagen", GROUP_PLAN_PROPOSED:"hat eine Gruppenplanung vorgeschlagen", GROUP_PLAN_CREATED:"hat eine Gruppenplanung übernommen",
  CALENDAR_EVENT_CREATED:"hat einen Termin angelegt", CALENDAR_EVENT_CHANGED:"hat einen Termin geändert", CALENDAR_EVENT_DELETED:"hat einen Termin gelöscht", CALENDAR_EVENT_SERIES_CREATED:"hat eine Terminserie angelegt", CALENDAR_EVENT_SERIES_CHANGED:"hat eine Terminserie geändert", CALENDAR_EVENT_SERIES_DELETED:"hat eine Terminserie gelöscht",
  CALENDAR_EVENT_ATTACHMENT_ADDED:"hat einem Termin einen Anhang hinzugefügt", CALENDAR_EVENT_ATTACHMENT_DELETED:"hat einen Terminanhang gelöscht",
  BIRTHDAY_CREATED:"hat einen Geburtstag angelegt", BIRTHDAY_CHANGED:"hat einen Geburtstag geändert", BIRTHDAY_DELETED:"hat einen Geburtstag gelöscht",
  SECTION_ACCESS_CHANGED:"hat Rubrikenfreigaben geändert", CALENDAR_EVENT_TYPES_CHANGED:"hat Terminarten und deren Freigaben geändert", THEME_CHANGED:"hat die globale Darstellung geändert", PERSONAL_CALENDAR_COLORS_CHANGED:"hat persönliche Kalenderfarben geändert", PERSONAL_CALENDAR_DISPLAY_CHANGED:"hat die persönliche Kalenderanzeige geändert", OWN_PROFILE_CHANGED:"hat das eigene Profil geändert",
  SCHOOL_CALENDAR_SYNCED:"hat einen Schulkalender synchronisiert", WASTE_CALENDAR_SYNCED:"hat den Abfallkalender synchronisiert", CALENDAR_SOURCE_SYNCED:"hat einen externen Kalender synchronisiert", WASTE_CALENDAR_CREATED:"hat einen Abfallkalender angelegt", WASTE_CALENDAR_SETTINGS_CHANGED:"hat den Abfallkalender geändert", WASTE_CALENDAR_DELETED:"hat einen Abfallkalender gelöscht",
  SYSTEM_UPDATE_REQUESTED:"hat ein Systemupdate gestartet", IMPERSONATION_STARTED:"hat die Ansicht einer Person übernommen", IMPERSONATION_STOPPED:"hat die übernommene Ansicht beendet",
  AUDIT_PUSH_CHANGED:"hat Logbuch-Pushnachrichten eingestellt",
};
const auditTargetLabels:Record<string,string>={user:"Person",child:"Kind",stay:"Betreuungszeit",recurrence_rule:"Betreuungsserie",calendar_event:"Termin",calendar_event_series:"Terminserie",birthday:"Geburtstag",invitation:"Einladung",change_request:"Anfrage",calendar_source:"Kalenderquelle",setting:"Einstellung",system:"System",session:"Sitzung",username:"Benutzername"};
const auditDetailLabels:Record<string,string>={title:"Titel",name:"Name",display_name:"Anzeigename",event_type:"Terminart",starts_at:"Beginn",ends_at:"Ende",birth_date:"Geburtsdatum",description:"Beschreibung",note:"Notiz",scope:"Umfang",affected:"Betroffene Einträge",occurrences:"Einträge",children:"Freigegebene Kinder",role:"Rolle",email:"E-Mail-Adresse",user_id:"Person",responsible_user_id:"Zuständige Person",child_id:"Kind",from_version:"Ausgangsversion",removed:"Entfernt",events:"Termine",visibility:"Sichtbar für",changed_values:"Geänderte Werte"};

function AuditLogSettings({ people }: { people: User[] }) {
  type AuditPushSetting = { enabled:boolean; user_ids:number[]; actions:string[] };
  const [items,setItems] = useState<AuditEntry[]>([]), [userFilter,setUserFilter] = useState(""), [actionFilter,setActionFilter] = useState(""), [offset,setOffset] = useState(0), [hasMore,setHasMore] = useState(false), [busy,setBusy] = useState(false), [pushBusy,setPushBusy] = useState(false), [pushSetting,setPushSetting] = useState<AuditPushSetting>({enabled:false,user_ids:[],actions:[]}), [message,setMessage] = useState(""), [error,setError] = useState("");
  async function load(nextOffset=0, append=false) {
    setBusy(true); setError("");
    const query = new URLSearchParams({ limit:"100", offset:String(nextOffset) });
    if (userFilter) query.set("user_id",userFilter);
    if (actionFilter) query.set("action",actionFilter);
    try { const result = await api<{items:AuditEntry[];has_more:boolean;next_offset:number}>(`/audit-log?${query}`); setItems((current)=>append?[...current,...result.items]:result.items); setOffset(result.next_offset); setHasMore(result.has_more); }
    catch (x) { setError((x as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(()=>{ void load(); },[userFilter,actionFilter]);
  useEffect(()=>{ api<AuditPushSetting>("/settings/audit-push").then(setPushSetting).catch((x)=>setError((x as Error).message)); },[]);
  async function savePush(enabled=pushSetting.enabled) {
    setPushBusy(true); setError(""); setMessage("");
    try { const value=await api<AuditPushSetting>("/settings/audit-push",{method:"PUT",body:JSON.stringify({...pushSetting,enabled})}); setPushSetting(value); setMessage(value.enabled?"Pushregeln für fremde Logbucheinträge sind gespeichert und aktiviert.":"Pushnachrichten für fremde Logbucheinträge sind deaktiviert."); }
    catch(x){ setError((x as Error).message); }
    finally { setPushBusy(false); }
  }
  const actions = [...new Set(items.map((item)=>item.action))].sort();
  const selectablePushActions = Object.keys(auditActionLabels).filter((action)=>!["LOGIN_FAILED","NEW_STAY_PROPOSED","STAY_CHANGE_PROPOSED","STAY_DELETE_PROPOSED","GROUP_PLAN_PROPOSED","AUDIT_PUSH_CHANGED"].includes(action)).sort((a,b)=>auditActionLabels[a].localeCompare(auditActionLabels[b],"de"));
  return <section id="settings-audit" className="themebox settings-card settings-wide audit-log">
    <div className="audit-heading"><div><h2>Logbuch</h2><p className="muted">Sicherheits- und Änderungsverlauf aller Personen. Geheimnisse und Passwörter werden nicht protokolliert.</p></div><button type="button" className="secondary" onClick={()=>load()} disabled={busy}>{busy?"Lädt …":"Neu laden"}</button></div>
    <div className="audit-push-setting"><div><strong>Fremde Logbucheinträge als Pushnachricht</strong><p className="muted">Lege fest, von welchen Personen und für welche Aktivitäten du Pushnachrichten erhältst. Ohne Auswahl gelten weiterhin alle normalen Änderungen; Anmeldungen und App-Öffnungen werden nur bei ausdrücklicher Auswahl gesendet.</p></div><div className="audit-push-actions"><button type="button" onClick={()=>savePush(true)} disabled={pushBusy}>{pushBusy?"Wird gespeichert …":pushSetting.enabled?"Auswahl speichern":"Aktivieren"}</button>{pushSetting.enabled&&<button type="button" className="secondary" onClick={()=>savePush(false)} disabled={pushBusy}>Deaktivieren</button>}</div></div>
    <div className="audit-push-rules"><MultiSelectPicker title="Push für Personen" items={people.map((person)=>({id:person.id,label:person.display_name,color:person.color}))} values={pushSetting.user_ids} onChange={(values)=>setPushSetting({...pushSetting,user_ids:values.map(Number)})} hint="Keine Auswahl bedeutet: alle anderen Personen."/><MultiSelectPicker title="Push für Aktivitäten" items={selectablePushActions.map((action)=>({id:action,label:auditActionLabels[action]}))} values={pushSetting.actions} onChange={(values)=>setPushSetting({...pushSetting,actions:values.map(String)})} hint="Wähle „hat FamilienPlan geöffnet“, um App-Öffnungen zu melden."/></div>
    {message&&<p className="success">{message}</p>}
    <div className="audit-filters"><label>Person<select value={userFilter} onChange={(e)=>setUserFilter(e.target.value)}><option value="">Alle Personen</option>{people.map((person)=><option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label><label>Aktivität<select value={actionFilter} onChange={(e)=>setActionFilter(e.target.value)}><option value="">Alle Aktivitäten</option>{actions.map((action)=><option key={action} value={action}>{auditActionLabels[action]||action}</option>)}</select></label></div>
    {error&&<p className="error">{error}</p>}
    <div className="audit-list">{items.map((item)=><article key={item.id}><div className="audit-time"><strong>{new Date(item.created_at).toLocaleDateString("de-DE")}</strong><span>{new Date(item.created_at).toLocaleTimeString("de-DE")}</span></div><div className="audit-event"><p><strong>{item.user_name}</strong> {auditActionLabels[item.action]||item.action.toLocaleLowerCase("de-DE").replaceAll("_"," ")}.</p><small>{item.target_type ? `${auditTargetLabels[item.target_type]||item.target_type} ${item.target_id||""}` : "System"}{item.ip_address?` · IP ${item.ip_address}`:""}</small>{Object.keys(item.details||{}).length>0&&<details><summary>Details anzeigen</summary><dl>{Object.entries(item.details).map(([key,value])=><div key={key}><dt>{auditDetailLabels[key]||key.replaceAll("_"," ")}</dt><dd>{typeof value==="object"?JSON.stringify(value):String(value)}</dd></div>)}</dl></details>}</div></article>)}</div>
    {!busy&&!items.length&&<p className="hint">Für diese Auswahl sind noch keine Aktivitäten protokolliert.</p>}
    {hasMore&&<button type="button" onClick={()=>load(offset,true)} disabled={busy}>{busy?"Lädt …":"Weitere Aktivitäten laden"}</button>}
  </section>;
}

function base64UrlBytes(value: string) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const binary = atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function PushNotificationSettings() {
  const [state, setState] = useState<"checking" | "unsupported" | "off" | "on">("checking"),
    [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  useEffect(() => {
    if (!supported) { setState("unsupported"); return; }
    navigator.serviceWorker.register("/service-worker.js").then((registration) => registration.pushManager.getSubscription()).then((subscription) => setState(subscription ? "on" : "off")).catch(() => setState("unsupported"));
  }, []);
  async function enable() {
    setBusy(true); setMessage("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Pushnachrichten wurden nicht erlaubt. Du kannst die Berechtigung in den Geräteeinstellungen ändern.");
      const registration = await navigator.serviceWorker.ready;
      const config = await api<{public_key:string}>("/push/config");
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:base64UrlBytes(config.public_key) });
      await api("/push/subscriptions", { method:"POST", body:JSON.stringify(subscription.toJSON()) });
      setState("on"); setMessage("Pushnachrichten sind auf diesem Gerät aktiviert.");
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  async function disable() {
    setBusy(true); setMessage("");
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await api(`/push/subscriptions?endpoint=${encodeURIComponent(subscription.endpoint)}`, { method:"DELETE" });
        await subscription.unsubscribe();
      }
      setState("off"); setMessage("Pushnachrichten sind auf diesem Gerät deaktiviert.");
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="password-settings push-settings">
    <h2>Pushnachrichten</h2>
    <p className="muted">Erhalte Anfragen und Entscheidungen zusätzlich zur E-Mail direkt auf diesem Gerät.</p>
    {!standalone && /iPhone|iPad|iPod/.test(navigator.userAgent) && <p className="hint">Auf iPhone und iPad musst du FamilienPlan zuerst über „Teilen“ → „Zum Home-Bildschirm“ installieren und von dort öffnen.</p>}
    {state === "unsupported" && <p className="hint">Dieser Browser unterstützt Web Push in dieser Ansicht nicht.</p>}
    {message && <p className={state === "on" ? "success" : "hint"}>{message}</p>}
    {state === "on" ? <button type="button" className="secondary" disabled={busy} onClick={disable}>{busy ? "Wird deaktiviert …" : "Auf diesem Gerät deaktivieren"}</button> : state === "off" ? <button type="button" disabled={busy} onClick={enable}>{busy ? "Wird aktiviert …" : "Auf diesem Gerät aktivieren"}</button> : null}
  </section>;
}

type CalendarFeedInfo = {
  id: number;
  name: string;
  event_types: string[];
  stay_visibility: string[];
  url: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};
const calendarFeedEventLabels: Record<string, string> = {
  STAY: "Betreuung",
  GENERAL: "Allgemein",
  SCHOOL: "Schule",
  SCHOOL_HOLIDAY: "Ferien / Feiertage",
  WASTE: "Abfall",
  BIRTHDAY: "Geburtstage",
  CLEANING: "Putzfrau",
  PRIVATE: "Privat",
  OTHER: "Sonstiges",
};
const calendarFeedStayLabels: Record<string, string> = {
  OWN: "Bei mir",
  STANDARD: "Standardbetreuung",
  OTHER: "Bei anderen",
};

function CalendarFeedSettings() {
  const [feeds, setFeeds] = useState<CalendarFeedInfo[]>([]);
  const [availableTypes, setAvailableTypes] = useState<string[]>([]);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [selectedStayVisibility, setSelectedStayVisibility] = useState<string[]>(["OWN"]);
  const [name, setName] = useState("Mein FamilienPlan-Kalender");
  const [editingFeed, setEditingFeed] = useState<CalendarFeedInfo | null>(null);
  const [revoking, setRevoking] = useState<CalendarFeedInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function reload() {
    try {
      const result = await api<{feeds: CalendarFeedInfo[]; available_event_types: string[]}>("/calendar-feeds");
      setFeeds(result.feeds);
      setAvailableTypes(result.available_event_types);
      setSelectedTypes((current) => current.filter((type) => result.available_event_types.includes(type)));
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  useEffect(() => { void reload(); }, []);

  function startEditing(feed: CalendarFeedInfo) {
    setEditingFeed(feed);
    setName(feed.name);
    setSelectedTypes(feed.event_types);
    setSelectedStayVisibility(feed.stay_visibility || ["OWN"]);
    setError("");
    setMessage("");
  }

  function resetFeedForm() {
    setEditingFeed(null);
    setName("Mein FamilienPlan-Kalender");
    setSelectedTypes([]);
    setSelectedStayVisibility(["OWN"]);
  }

  async function saveFeed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      if (!selectedTypes.length) throw new Error("Bitte wähle mindestens eine Kategorie aus.");
      const currentFeed = editingFeed;
      await api<CalendarFeedInfo>(currentFeed ? `/calendar-feeds/${currentFeed.id}` : "/calendar-feeds", {
        method: currentFeed ? "PUT" : "POST",
        body:JSON.stringify({ name, event_types:selectedTypes, stay_visibility:selectedStayVisibility }),
      });
      resetFeedForm();
      setMessage(currentFeed ? "Kalenderadresse aktualisiert. Der bestehende Link bleibt gleich." : "Kalenderadresse erstellt. Sie ist unten dauerhaft sichtbar.");
      await reload();
    } catch (failure) {
      setError((failure as Error).message);
    } finally { setBusy(false); }
  }

  async function copyText(value: string, successMessage: string) {
    try {
      if (!navigator.clipboard) throw new Error("Das Kopieren wird von diesem Browser nicht unterstützt.");
      await navigator.clipboard.writeText(value);
      setError("");
      setMessage(successMessage);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  function copyFeedUrl(feed: CalendarFeedInfo) {
    void copyText(feed.url, `Link für „${feed.name}“ kopiert.`);
  }

  function copyAllFeedUrls() {
    void copyText(activeFeeds.map((feed) => `${feed.name}: ${feed.url}`).join("\n"), "Alle Kalenderlinks kopiert.");
  }

  async function revoke(feed: CalendarFeedInfo) {
    setBusy(true); setError("");
    try {
      await api(`/calendar-feeds/${feed.id}`, { method:"DELETE" });
      setRevoking(null);
      await reload();
    } catch (failure) {
      setError((failure as Error).message);
    } finally { setBusy(false); }
  }

  const activeFeeds = feeds.filter((feed) => !feed.revoked_at);
  return <section className="password-settings calendar-feed-settings">
    <h2>Kalender auf iPhone und Android</h2>
    <p className="muted">Für jede freigegebene Kategorie ist bereits eine eigene schreibgeschützte Kalenderadresse angelegt. Dafür wird kein Google-Konto benötigt.</p>
    <p className="hint">iPhone: Einstellungen → Kalender → Account hinzufügen → Andere → Kalenderabo hinzufügen. Android: in einer Kalender-App mit Abo-Funktion als Kalender-URL hinzufügen. Benutzername und Passwort werden nicht benötigt; falls iPhone die Felder zeigt, lass sie leer.</p>
    {error && <p className="error">{error}</p>}
    {message && <p className="success">{message}</p>}
    {activeFeeds.length > 0 && <div className="calendar-feed-toolbar"><button type="button" className="secondary" onClick={copyAllFeedUrls}>Alle Links kopieren</button></div>}
    {activeFeeds.map((feed) => <div className="calendar-feed-row" key={feed.id}>
      <span><strong>{feed.name}</strong><small>{feed.event_types.map((type) => type === "STAY" ? `${calendarFeedEventLabels[type]} (${(feed.stay_visibility || ["OWN"]).map((visibility) => calendarFeedStayLabels[visibility] || visibility).join(", ")})` : calendarFeedEventLabels[type] || type).join(" · ")} · Erstellt: {new Date(feed.created_at).toLocaleString("de-DE")}{feed.last_used_at ? ` · Zuletzt abgerufen: ${new Date(feed.last_used_at).toLocaleString("de-DE")}` : " · Noch nicht abgerufen"}</small><code className="calendar-feed-url">{feed.url}</code></span>
      <div className="calendar-feed-actions"><button type="button" className="secondary" onClick={() => startEditing(feed)}>Bearbeiten</button><button type="button" className="secondary" onClick={() => copyFeedUrl(feed)}>Link kopieren</button><button type="button" className="danger secondary" disabled={busy} onClick={() => setRevoking(feed)}>Widerrufen</button></div>
    </div>)}
    {!activeFeeds.length && <p className="hint">Noch keine Kalenderadresse eingerichtet.</p>}
    <form className="calendar-feed-form" onSubmit={saveFeed}>
      <h3>{editingFeed ? "Kalenderadresse bearbeiten" : "Neue Kalenderadresse"}</h3>
      <label>Name der Kalenderadresse<input value={name} maxLength={160} onChange={(event) => setName(event.target.value)} /></label>
      <MultiSelectPicker
        title="Einträge in diesem Feed"
        items={availableTypes.map((type) => ({id:type, label:calendarFeedEventLabels[type] || type}))}
        values={selectedTypes}
        onChange={(values) => setSelectedTypes(values.map(String))}
        hint="Wähle die Rubriken aus, die in diesem Kalender erscheinen sollen."
      />
      {selectedTypes.includes("STAY") && <MultiSelectPicker
        title="Betreuung einbeziehen"
        items={Object.entries(calendarFeedStayLabels).map(([id, label]) => ({id, label}))}
        values={selectedStayVisibility}
        onChange={(values) => setSelectedStayVisibility(values.map(String))}
        hint="Standardmäßig wird nur Betreuung bei der Person dieses Feeds aufgenommen."
      />}
      <div className="calendar-feed-form-actions">
        <button type="submit" disabled={busy}>{busy ? (editingFeed ? "Wird gespeichert …" : "Wird erstellt …") : (editingFeed ? "Änderungen speichern" : "Kalenderadresse erstellen")}</button>
        {editingFeed && <button type="button" className="secondary" onClick={resetFeedForm} disabled={busy}>Abbrechen</button>}
      </div>
    </form>
    {revoking && <ConfirmDialog
      title="Kalenderadresse widerrufen?"
      message={`„${revoking.name}“ funktioniert danach auf keinem Gerät mehr. Bereits angezeigte Termine bleiben in der Kalender-App, bis der abonnierte Kalender entfernt oder aktualisiert wird.`}
      confirmLabel="Adresse widerrufen"
      danger
      onCancel={() => setRevoking(null)}
      onConfirm={() => revoke(revoking)}
    />}
  </section>;
}

function SettingsScreen({
  user,
  people,
  onUserChange,
  sectionAccess,
  onSectionAccessChange,
  updateMeta,
  onCheckForUpdates,
}: {
  user: User;
  people: User[];
  onUserChange: (user: User) => void;
  sectionAccess: SectionAccess;
  onSectionAccessChange: (value: SectionAccess) => void;
  updateMeta: ApplicationMeta | null;
  onCheckForUpdates: () => Promise<ApplicationMeta>;
}) {
  const [color, setColor] = useState(
      getComputedStyle(document.documentElement)
        .getPropertyValue("--green")
        .trim() || "#3BA4E5",
    ),
    [holidayColor, setHolidayColor] = useState("#78B98B"),
    [birthdayColor, setBirthdayColor] = useState("#E0A526"),
    [schoolColor, setSchoolColor] = useState("#3979B8"),
    [calendarColors, setCalendarColors] = useState<CalendarColorPreferences>({ holiday_color: "#78B98B", birthday_color: "#E0A526", school_color: "#3979B8", waste_color: "#5C8B58" }),
    [personColor, setPersonColor] = useState(user.color || "#3BA4E5"),
    [birthDate, setBirthDate] = useState(user.birth_date || ""),
    [saved, setSaved] = useState(false),
    [checkingUpdates, setCheckingUpdates] = useState(false),
    [updateCheckMessage, setUpdateCheckMessage] = useState(""),
    [settingsSection, setSettingsSection] = useState<"profile" | "calendar" | "access" | "sources" | "updates" | "integrations" | "audit" | "appearance">("profile"),
    [error, setError] = useState("");
  const [passwordFieldsKey, setPasswordFieldsKey] = useState(0);
  async function changePassword(e:FormEvent<HTMLFormElement>){e.preventDefault();setError("");setSaved(false);const form=e.currentTarget,f=new FormData(form);try{await api("/profile/password",{method:"PUT",body:JSON.stringify({current_password:f.get("current_password"),password:f.get("password"),password_confirm:f.get("password_confirm")})});form.reset();setPasswordFieldsKey((key) => key + 1);setSaved(true)}catch(x){setError((x as Error).message)}}
  useEffect(() => {
    api<{ primary_color: string; holiday_color: string; birthday_color: string; school_color: string }>(
      "/settings/theme",
    ).then((r) => {
      setColor(r.primary_color);
      setHolidayColor(r.holiday_color);
      setBirthdayColor(r.birthday_color);
      setSchoolColor(r.school_color);
      document.documentElement.style.setProperty("--green", r.primary_color);
    });
    api<CalendarColorPreferences>("/settings/calendar-colors").then((colors) => {
      setCalendarColors(colors);
      document.documentElement.style.setProperty("--holiday", colors.holiday_color);
      document.documentElement.style.setProperty("--birthday", colors.birthday_color);
      document.documentElement.style.setProperty("--school", colors.school_color);
      document.documentElement.style.setProperty("--waste", colors.waste_color);
    });
  }, []);
  function preview(value: string) {
    setColor(value);
    setSaved(false);
    document.documentElement.style.setProperty("--green", value);
  }
  async function save() {
    setError("");
    try {
      await api("/settings/theme", {
        method: "PUT",
        body: JSON.stringify({
          primary_color: color,
          holiday_color: holidayColor,
          birthday_color: birthdayColor,
          school_color: schoolColor,
        }),
      });
      setSaved(true);
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function savePersonColor() {
    setError("");
    try {
      const changed = await api<User>("/profile", {
        method: "PUT",
        body: JSON.stringify({
          color: personColor,
          birth_date: birthDate || null,
        }),
      });
      onUserChange(changed);
      setSaved(true);
    } catch (x) {
      setError((x as Error).message);
    }
  }
  async function saveCalendarColors() {
    setError("");
    try {
      const changed = await api<CalendarColorPreferences>("/settings/calendar-colors", { method: "PUT", body: JSON.stringify(calendarColors) });
      setCalendarColors(changed);
      document.documentElement.style.setProperty("--holiday", changed.holiday_color);
      document.documentElement.style.setProperty("--birthday", changed.birthday_color);
      document.documentElement.style.setProperty("--school", changed.school_color);
      document.documentElement.style.setProperty("--waste", changed.waste_color);
      setSaved(true);
    } catch (x) { setError((x as Error).message); }
  }
  async function checkForUpdates() {
    setCheckingUpdates(true); setUpdateCheckMessage("");
    try {
      const current = await onCheckForUpdates();
      setUpdateCheckMessage(current.update_available ? `Update ${current.latest_version} ist verfügbar.` : `FamilienPlan ${current.version} ist aktuell.`);
    } catch (x) { setUpdateCheckMessage((x as Error).message); }
    finally { setCheckingUpdates(false); }
  }
  return (
    <>
      <header className="pagehead">
        <div>
          <span className="eyebrow">Administration</span>
          <h1>Einstellungen</h1>
          <p>Darstellung von FamilienPlan anpassen.</p>
        </div>
      </header>
      <nav className="settings-jumps" aria-label="Einstellungsbereiche">
        <button type="button" className={settingsSection === "profile" ? "active" : ""} onClick={() => setSettingsSection("profile")}>Profil</button>
        <button type="button" className={settingsSection === "calendar" ? "active" : ""} onClick={() => setSettingsSection("calendar")}>Kalender</button>
        {user.role === "ADMIN" && <>
          <button type="button" className={settingsSection === "access" ? "active" : ""} onClick={() => setSettingsSection("access")}>Freigaben</button>
          <button type="button" className={settingsSection === "sources" ? "active" : ""} onClick={() => setSettingsSection("sources")}>Externe Kalender</button>
          <button type="button" className={settingsSection === "updates" ? "active" : ""} onClick={() => setSettingsSection("updates")}>Aktualisierungen</button>
          <button type="button" className={settingsSection === "integrations" ? "active" : ""} onClick={() => setSettingsSection("integrations")}>Integrationen</button>
          <button type="button" className={settingsSection === "audit" ? "active" : ""} onClick={() => setSettingsSection("audit")}>Logbuch</button>
          <button type="button" className={settingsSection === "appearance" ? "active" : ""} onClick={() => setSettingsSection("appearance")}>Darstellung</button>
        </>}
      </nav>
      <div className="settings-layout settings-tab-content">
      {settingsSection === "profile" && <section id="settings-profile" className="themebox settings-card">
        <h2>Meine Kalenderfarbe</h2>
        <p className="muted">
          Diese Farbe kennzeichnet im Kalender die Tage, an denen ein Kind bei
          dir ist.
        </p>
        {error && <p className="error">{error}</p>}
        {saved && <p className="success">Farbe gespeichert.</p>}
        <label>
          Mein Geburtsdatum (optional)
          <input
            type="date"
            value={birthDate}
            onChange={(e) => {
              setBirthDate(e.target.value);
              setSaved(false);
            }}
          />
        </label>
        <div className="themepicker">
          <input
            type="color"
            value={personColor}
            onChange={(e) => {
              setPersonColor(e.target.value);
              setSaved(false);
            }}
            aria-label="Eigene Kalenderfarbe auswählen"
          />
          <code>{personColor.toUpperCase()}</code>
        </div>
        <div
          className="personpreview"
          style={{
            backgroundColor: `color-mix(in srgb, ${personColor} 25%, white)`,
            borderLeftColor: personColor,
            color: personColor,
          }}
        >
          {user.display_name}
        </div>
        <button onClick={savePersonColor}>Profil speichern</button>
        <form className="password-settings" onSubmit={changePassword}>
          <h2>Passwort ändern</h2>
          <p className="muted">Dabei werden alle anderen angemeldeten Geräte abgemeldet.</p>
          <Field label="Aktuelles Passwort" name="current_password" type="password" />
          <PasswordFields key={passwordFieldsKey} passwordLabel="Neues Passwort" confirmationLabel="Neues Passwort bestätigen" />
          <button>Passwort ändern</button>
        </form>
        <PushNotificationSettings />
        <CalendarFeedSettings />
      </section>}
      {settingsSection === "calendar" && <section id="settings-calendar" className="themebox settings-card">
        <h2>Meine Kalenderfarben</h2>
        <p className="muted">Diese Farben gelten nur für deine persönliche Kalenderansicht.</p>
        <h3>Schule</h3><div className="themepicker"><input type="color" value={calendarColors.school_color} onChange={(event) => setCalendarColors({...calendarColors, school_color: event.target.value})}/><code>{calendarColors.school_color.toUpperCase()}</code></div>
        <h3>Ferien</h3><div className="themepicker"><input type="color" value={calendarColors.holiday_color} onChange={(event) => setCalendarColors({...calendarColors, holiday_color: event.target.value})}/><code>{calendarColors.holiday_color.toUpperCase()}</code></div>
        {(user.role === "ADMIN" || sectionAccess.birthdays.includes(user.id)) && <><h3>Geburtstage</h3><div className="themepicker"><input type="color" value={calendarColors.birthday_color} onChange={(event) => setCalendarColors({...calendarColors, birthday_color: event.target.value})}/><code>{calendarColors.birthday_color.toUpperCase()}</code></div></>}
        {(user.role === "ADMIN" || sectionAccess.waste_collection.includes(user.id)) && <><h3>Abfallkalender</h3><div className="themepicker"><input type="color" value={calendarColors.waste_color} onChange={(event) => setCalendarColors({...calendarColors, waste_color: event.target.value})}/><code>{calendarColors.waste_color.toUpperCase()}</code></div></>}
        <button onClick={saveCalendarColors}>Kalenderfarben speichern</button>
      </section>}
      {user.role === "ADMIN" && settingsSection === "access" && (
        <SectionAccessSettings people={people} value={sectionAccess} onChange={onSectionAccessChange} />
      )}
      {user.role === "ADMIN" && settingsSection === "sources" && <CalendarSourceOverview />}
      {user.role === "ADMIN" && settingsSection === "updates" && <section id="settings-updates" className="themebox settings-card"><h2>Aktualisierungen</h2><p className="muted">Installiert: Version {updateMeta?.version || "…"}. Die Prüfung kann unabhängig vom automatischen Prüfintervall neu gestartet werden.</p>{updateCheckMessage && <p className={updateMeta?.update_available ? "success" : "hint"}>{updateCheckMessage}</p>}<button type="button" onClick={checkForUpdates} disabled={checkingUpdates}>{checkingUpdates ? "Suche nach Update …" : "Jetzt nach Update suchen"}</button></section>}
      {user.role === "ADMIN" && settingsSection === "integrations" && (
        <IntegrationSettings />
      )}
      {user.role === "ADMIN" && settingsSection === "audit" && <AuditLogSettings people={people} />}
      {user.role === "ADMIN" && settingsSection === "appearance" && (
        <section id="settings-global-theme" className="themebox globaltheme settings-card">
          <h2>Akzentfarbe</h2>
          <p className="muted">
            Die Farbe wird appweit für Navigation, Schaltflächen und
            Hervorhebungen verwendet.
          </p>
          <div className="themepicker">
            <input
              type="color"
              value={color}
              onChange={(e) => preview(e.target.value)}
              aria-label="Akzentfarbe auswählen"
            />
            <code>{color.toUpperCase()}</code>
          </div>
          <div className="themepreview">Vorschau</div>
          <p className="hint">Farben für Schule, Ferien, Geburtstage und Abfall stellst du ausschließlich im Bereich „Kalender“ ein.</p>
          <button onClick={save}>Akzentfarbe speichern</button>
        </section>
      )}
      </div>
    </>
  );
}

function ChangelogModal({ meta, onClose }: { meta: ApplicationMeta; onClose: () => void }) {
  return (
    <div className="modal changelog-modal" role="dialog" aria-modal="true" aria-labelledby="changelog-title">
      <section className="panel">
        <button type="button" className="close" onClick={onClose} aria-label="Schließen">×</button>
        <h2 id="changelog-title">Änderungsprotokoll</h2>
        <div className="changelog-content">
          {meta.changelog.split("\n").map((line, index) =>
            line.startsWith("## ") ? <h3 key={index}>{line.slice(3)}</h3> :
            line.startsWith("### ") ? <h4 key={index}>{line.slice(4)}</h4> :
            line.startsWith("- ") ? <p className="changelog-item" key={index}>{line.slice(2)}</p> :
            line && !line.startsWith("# ") ? <p key={index}>{line}</p> : null
          )}
        </div>
      </section>
    </div>
  );
}

type IntegrationToken = { id: number; name: string; scopes: string[]; last_used_at: string | null; revoked_at: string | null; user_id:number; user_name:string };
type OutboxEntry = { id:number; channel:"email"|"push"; recipient:string; event_type:string; attempts:number; last_error:string|null; delivered_at:string|null; created_at:string };

function IntegrationSettings() {
  const [mail, setMail] = useState({ enabled: false, host: "", port: 587, username: "", password: "", from_address: "FamilienPlan <familienplan@example.de>", app_url: location.origin, security: "starttls", password_configured: false });
  const [tokens, setTokens] = useState<IntegrationToken[]>([]);
  const [outbox, setOutbox] = useState<OutboxEntry[]>([]), [showOutbox, setShowOutbox] = useState(false);
  const [message, setMessage] = useState(""), [error, setError] = useState("");
  const reload = () => Promise.all([
    api<any>("/settings/mail").then((x) => setMail((old) => ({ ...old, ...x, app_url: !x.app_url || x.app_url.includes("localhost") ? location.origin : x.app_url, password: "" }))),
    api<IntegrationToken[]>("/integration-tokens").then(setTokens),
    api<OutboxEntry[]>("/outbox").then(setOutbox),
  ]).catch((x) => setError((x as Error).message));
  useEffect(() => { void reload(); }, []);
  async function saveMail() {
    setError(""); setMessage("");
    try { await api("/settings/mail", { method: "PUT", body: JSON.stringify(mail) }); setMail({ ...mail, password: "", password_configured: mail.password_configured || !!mail.password }); setMessage("Mailserver gespeichert."); }
    catch (x) { setError((x as Error).message); }
  }
  return <section id="settings-integrations" className="themebox integration-settings settings-card settings-wide">
    <h2>Integrationen</h2>
    <p className="muted">REST-API und E-Mail-Benachrichtigungen zentral verwalten. Die Automatisierungslogik übernimmt der angebundene Adapter.</p>
    {error && <p className="error">{error}</p>}{message && <p className="success">{message}</p>}
    <div className="integration-card">
    <div className="integration-card-head"><div><h3>E-Mail-Benachrichtigungen</h3><p className="muted">Informiert eingeladene Personen und Beteiligte automatisch über neue Anfragen und Entscheidungen.</p></div><label className="switch"><input type="checkbox" checked={mail.enabled} onChange={(e)=>setMail({...mail,enabled:e.target.checked})}/><span aria-hidden="true"/><b>{mail.enabled ? "Aktiv" : "Inaktiv"}</b></label></div>
    <div className="integration-grid">
      <label>SMTP-Server<input value={mail.host || ""} onChange={(e)=>setMail({...mail,host:e.target.value})}/></label>
      <label>Port<input type="number" value={mail.port} onChange={(e)=>setMail({...mail,port:Number(e.target.value)})}/></label>
      <label>Benutzername<input value={mail.username || ""} onChange={(e)=>setMail({...mail,username:e.target.value})}/></label>
      <label>Passwort<input type="password" value={mail.password} placeholder={mail.password_configured ? "Gespeichert – leer lassen zum Beibehalten" : ""} onChange={(e)=>setMail({...mail,password:e.target.value})}/></label>
      <label>Absender<input value={mail.from_address} onChange={(e)=>setMail({...mail,from_address:e.target.value})}/></label>
      <label>App-Adresse für Links<input type="url" value={mail.app_url} placeholder={location.origin} onChange={(e)=>setMail({...mail,app_url:e.target.value})}/></label>
      <label>Verbindungssicherheit<select value={mail.security} onChange={(e)=>setMail({...mail,security:e.target.value})}><option value="ssl">SSL/TLS (meist Port 465)</option><option value="starttls">STARTTLS (meist Port 587)</option><option value="none">Unverschlüsselt</option></select></label>
    </div>
    <div className="buttonrow"><button onClick={saveMail}>Mailserver speichern</button><button className="secondary" onClick={async()=>{try{const result=await api<{recipient:string}>("/settings/mail/test",{method:"POST"});setMessage(`Testmail an ${result.recipient} wurde in die Versandwarteschlange gelegt.`);window.setTimeout(()=>void reload(),1200)}catch(x){setError((x as Error).message)}}}>Testmail an {getSessionUser()?.email || "mich"}</button><button className="quiet" onClick={()=>{setShowOutbox(!showOutbox);void reload()}}>{showOutbox?"Warteschlange ausblenden":"Versandstatus anzeigen"}</button></div>
    {showOutbox && <div className="outbox"><header><strong>Letzte Zustellungen</strong><button className="quiet" onClick={()=>void reload()}>Aktualisieren</button></header>{outbox.length===0?<p className="muted">Noch keine Nachrichten vorhanden.</p>:outbox.map((item)=><article key={item.id}><span className={`delivery-state ${item.delivered_at?"sent":item.last_error?"failed":"waiting"}`}>{item.delivered_at?"Versendet":item.last_error?"Fehlgeschlagen":"Wartet"}</span><div><strong>{item.channel === "push" ? "Push" : "E-Mail"} · {item.event_type}</strong><small>{item.channel === "push" ? `Gerät ${item.recipient}` : `An: ${item.recipient}`} · {new Date(item.created_at).toLocaleString("de-DE")}{item.attempts?` · ${item.attempts} Versuche`:""}</small>{item.last_error&&<p className="delivery-error">{item.last_error}</p>}</div></article>)}</div>}
    </div>
    <div className="integration-card">
    <div className="integration-card-head"><div><h3>REST-API-Schlüssel</h3><p className="muted">Für ioBroker, Home Assistant und weitere lokale Integrationen. Kalenderdaten einschließlich Betreuungszeiten: <code>/api/v1/integrations/v1/calendar</code></p></div><span className="integration-badge">Nur Lesen</span></div>
    <p className="muted">API-Schlüssel werden direkt bei der jeweiligen Person angelegt und übernehmen jederzeit deren aktuelle Rechte. Basis: <code>/api/v1/integrations/v1</code></p>
    {tokens.filter((x)=>!x.revoked_at).map((x)=><div className="integration-row" key={x.id}><span><strong>{x.user_name}</strong><small>{x.last_used_at ? `Zuletzt genutzt: ${new Date(x.last_used_at).toLocaleString("de-DE")}` : "Noch nicht genutzt"}</small></span><button className="danger" onClick={async()=>{await api(`/integration-tokens/${x.id}`,{method:"DELETE"});await reload()}}>Widerrufen</button></div>)}
    </div>
  </section>;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("FamilienPlan konnte nicht dargestellt werden", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="auth">
        <section className="panel">
          <h2>Die Seite konnte nicht angezeigt werden</h2>
          <p className="error">{this.state.error.message}</p>
          <button onClick={() => location.reload()}>Erneut laden</button>
        </section>
      </main>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      {location.pathname.startsWith("/invite/") ? <InviteAccept /> : location.pathname.startsWith("/reset-password/") ? <ResetPassword /> : <App />}
    </AppErrorBoundary>
  </React.StrictMode>,
);

document.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("button");
  if (!button || button.disabled) return;
  button.classList.remove("button-clicked");
  void button.offsetWidth;
  button.classList.add("button-clicked");
  window.setTimeout(() => button.classList.remove("button-clicked"), 450);
});
