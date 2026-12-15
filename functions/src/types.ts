export interface ThaaliSubmissionEmailData {
  itemSelections: SingleItemSelection[],
  hijriMonthName: string,
  hijriYear: string,
  userEmails: string[]
  familyDisplayName: string
}

export interface ThaaliEditEmailData extends ThaaliSubmissionEmailData {
  editedBy: string
  changes: SingleItemChange[]
}

interface SingleItemChange {
  itemName: string,
  itemDate: string,
  previousChoice: string,
  newChoice: string
}

interface SingleItemSelection {
  itemName: string,
  itemDate: string,
  thaaliChoice: string
}


