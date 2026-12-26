export interface IVerifyCheckIn {
  qrToken: string;
  eventId: string;
  checkedInById: string;
  assignmentId?: string;
}
