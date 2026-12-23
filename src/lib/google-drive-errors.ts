/** An upload HTTP error; timeouts and server errors can have ambiguous side effects. */
export class GoogleDriveUploadRejectedError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "GoogleDriveUploadRejectedError";
  }
  get definitelyRejected(): boolean {
    return [400, 401, 403, 404, 405, 409, 410, 413, 415, 422, 429].includes(this.status);
  }
}
