export class SyncError extends Error {
  category: string;

  constructor(message: string, category: string) {
    super(message);
    this.name = "SyncError";
    this.category = category;
  }
}
