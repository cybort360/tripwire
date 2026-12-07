export interface Submission { signature: string; lastValidBlockHeight: string }
export type SubmissionStatus = "confirmed" | "rejected" | "pending" | "expired";
