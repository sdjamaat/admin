export interface ThaaliSubmissionEmailData {
  itemSelections: SingleItemSelection[],
  hijriMonthName: string,
  hijriYear: string,
  // Optional: where to send it; defaults to the caller and family head (see thaali.ts).
  userEmails?: string[]
  familyDisplayName: string
}

interface SingleItemSelection {
  itemName: string,
  itemDate: string,
  thaaliChoice: string
}


