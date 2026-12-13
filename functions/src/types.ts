export interface ThaaliSubmissionEmailData {
  itemSelections: SingleItemSelection[],
  hijriMonthName: string,
  hijriYear: string,
  // Optional: limits which allowed addresses get it (see thaali.ts).
  userEmails?: string[]
  familyDisplayName: string
}

interface SingleItemSelection {
  itemName: string,
  itemDate: string,
  thaaliChoice: string
}


