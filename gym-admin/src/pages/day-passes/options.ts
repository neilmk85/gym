// The choices on a day pass, shared by the form that records them and the page that shows them.
export const PAYMENT_METHODS: Record<string, string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  complimentary: 'Complimentary',
}

export const PURPOSES: Record<string, string> = {
  trial: 'Trial / First visit',
  guest_of_member: 'Guest of a member',
  event: 'Event / Workshop',
  facility_use: 'Facility use only',
  other: 'Other',
}
