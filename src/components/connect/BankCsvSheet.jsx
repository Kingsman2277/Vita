// Placeholder: replaced by the bank CSV import workstream.
// Contract: default export BankCsvSheet({ open, onClose, accounts, onImported })
//   accounts    rows from money_accounts (to pick which account the file is for)
//   onImported  called with { inserted } after rows are saved
import { BottomSheet } from '../ui'

export default function BankCsvSheet({ open, onClose }) {
  return <BottomSheet open={open} onClose={onClose} title="Import a bank file"><p className="text-sm text-muted">Coming in this change.</p></BottomSheet>
}
