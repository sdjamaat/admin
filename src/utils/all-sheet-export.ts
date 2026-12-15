import moment from "moment"
import momentHijri from "moment-hijri"

// Builds rows in the layout of the F&B spreadsheet's "All" tab, so an export
// can be pasted straight in (and its pivot tabs and macros keep working).
export const ALL_SHEET_COLUMNS = [
  "Week",
  "Distribution",
  "DistributionDay",
  "Date",
  "Hijri",
  "Code",
  "Size",
  "Family",
  "Item",
  "Mohalla",
  "HalfEquiv",
  "Chef",
  "ItemComplex",
  "Miqaat_day",
  "Size-Orig",
  "RotiSize",
] as const

// Excel number formats used by the spreadsheet for the date columns
export const ALL_SHEET_DATE_FORMATS: Record<string, string> = {
  Week: 'ddd"-"mmm"-"dd',
  Distribution: "m/d/yyyy",
  DistributionDay: "ddd",
  Date: 'ddd"-"mmm"-"dd',
}

export interface AllSheetMenuItem {
  id: string
  name: string
  date: string // MM-DD-YYYY
  nothaali?: boolean
}

export interface AllSheetSubmission {
  code: string
  familyDisplayName: string
  selections: Record<string, string>
}

export type AllSheetRow = Record<(typeof ALL_SHEET_COLUMNS)[number], string | number | Date>

const HALF_EQUIV: Record<string, number> = { Grand: 3, Full: 2, Half: 1, Quarter: 0.5, None: 0 }
const SIZE_ORDER: Record<string, number> = { Grand: 0, Full: 1, Half: 2, Quarter: 3, None: 4 }

export const DEFAULT_CHEF = "Humaira Ben"
export const IN_HOUSE_CHEF = "FMB"

// Roti is made in-house; everything else defaults to the usual chef
export const defaultChefFor = (itemName: string) => (/^roti\b/i.test(itemName.trim()) ? IN_HOUSE_CHEF : DEFAULT_CHEF)

// Same mapping as the website: an item's calendar date rolls up to the Wed/Sat pickup.
export const getDistributionDate = (date: moment.Moment) => {
  const back: Record<number, number> = { 0: 1, 1: 2, 2: 3, 4: 1, 5: 2 }
  return date.clone().subtract(back[date.day()] ?? 0, "days")
}

// The spreadsheet's Week is the Saturday that starts the Sat + Wed pair.
export const getWeek = (distribution: moment.Moment) =>
  distribution.day() === 3 ? distribution.clone().subtract(4, "days") : distribution.clone()

// Same +1 day convention as DateContext.getHijriDate
export const getHijriDay = (date: moment.Moment): number =>
  // Pass a Date: moment-hijri parses strings with its Arabic locale
  (momentHijri as any)(date.toDate()).add(1, "days").iDate()

const normalizeSize = (size: string | undefined) => (!size || size === "No Thaali" ? "None" : size)

// Local-midnight Date, so Excel shows the calendar day regardless of time zone
const toDate = (m: moment.Moment) => new Date(m.year(), m.month(), m.date())

export const buildAllSheetRows = (
  items: AllSheetMenuItem[],
  submissions: AllSheetSubmission[],
  chefs: Record<string, string> = {}
): AllSheetRow[] => {
  const rows: AllSheetRow[] = []
  // The spreadsheet's Hijri column counts days from the start of the menu's month,
  // so items past its last day keep counting (31, 32, ...) instead of starting over.
  const firstItem = items.find((i) => !i.nothaali)
  const firstDate = firstItem ? moment(firstItem.date, "MM-DD-YYYY") : moment()
  const monthStart = firstDate.clone().subtract(getHijriDay(firstDate) - 1, "days")
  for (const item of items) {
    if (item.nothaali) continue
    const date = moment(item.date, "MM-DD-YYYY")
    const distribution = getDistributionDate(date)
    const week = getWeek(distribution)
    const hijri = date.diff(monthStart, "days") + 1
    const chef = (chefs[item.name] ?? defaultChefFor(item.name)).trim()
    const itemComplex = chef && chef !== IN_HOUSE_CHEF ? `${item.name} - ${chef}` : item.name

    const itemRows = submissions.map((submission) => {
      const size = normalizeSize(submission.selections?.[item.id])
      return {
        Week: toDate(week),
        Distribution: toDate(distribution),
        DistributionDay: toDate(distribution),
        Date: toDate(date),
        Hijri: hijri,
        Code: submission.code,
        Size: size,
        Family: submission.familyDisplayName,
        Item: item.name,
        Mohalla: submission.code.split("-")[0],
        HalfEquiv: HALF_EQUIV[size] ?? 0,
        Chef: chef,
        ItemComplex: itemComplex,
        Miqaat_day: "",
        // Same as Size on export; F&B overwrite Size by hand when a family changes it
        "Size-Orig": size,
        RotiSize: size === "Quarter" ? "Half" : size,
      }
    })
    itemRows.sort((a, b) => SIZE_ORDER[a.Size] - SIZE_ORDER[b.Size] || a.Code.localeCompare(b.Code))
    rows.push(...itemRows)
  }
  return rows
}
